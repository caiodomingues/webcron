import { Job, JobStatus } from "../models/job";
import { JobStore } from "./store";
import { assertPublicCallback } from "./callbackGuard";
import { callbackHeaders } from "./signature";
import { schedulerConfig } from "../config/scheduler";
import logger from "../utils/log";

export interface SchedulerOptions {
  tickMs?: number;
  callbackTimeoutMs?: number;
  failedTtlMs?: number;
  allowPrivateCallbacks?: boolean;
  signingSecret?: string;
}

export type RetryResult = "retried" | "not_found" | "not_failed";

export class Scheduler {
  private readonly jobs = new Map<string, Job>();
  private readonly inFlight = new Set<Promise<void>>();
  private timer: NodeJS.Timeout | null = null;
  private readonly tickMs: number;
  private readonly callbackTimeoutMs: number;
  private readonly failedTtlMs: number;
  private readonly allowPrivateCallbacks: boolean;
  private readonly signingSecret?: string;

  constructor(
    private readonly store: JobStore,
    options: SchedulerOptions = {}
  ) {
    this.tickMs = options.tickMs ?? schedulerConfig.tickMs;
    this.callbackTimeoutMs = options.callbackTimeoutMs ?? schedulerConfig.callbackTimeoutMs;
    this.failedTtlMs = options.failedTtlMs ?? schedulerConfig.failedTtlMs;
    this.allowPrivateCallbacks =
      options.allowPrivateCallbacks ?? schedulerConfig.allowPrivateCallbacks;
    this.signingSecret = options.signingSecret ?? schedulerConfig.signingSecret;
    // "running" is never persisted, so a job interrupted mid-callback reloads as scheduled
    // and runs again: delivery is at-least-once.
    for (const job of store.load()) this.jobs.set(job.id, job);
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), this.tickMs);
    logger.info({ tickMs: this.tickMs }, "Scheduler started");
  }

  /** Stops scheduling new runs and waits for in-flight callbacks to settle. */
  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await Promise.allSettled(this.inFlight);
    this.store.close();
  }

  add(job: Job): Job {
    this.jobs.set(job.id, job);
    this.store.save(job);
    logger.info({ jobId: job.id, nextCall: job.nextCall }, "Job scheduled");
    if (this.timer) this.tick();
    return job;
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  remove(id: string): boolean {
    this.store.delete(id);
    return this.jobs.delete(id);
  }

  retry(id: string): RetryResult {
    const job = this.jobs.get(id);
    if (!job) return "not_found";
    if (job.status !== "failed") return "not_failed";
    job.reschedule(Date.now());
    this.store.save(job);
    if (this.timer) this.tick();
    return "retried";
  }

  list(status?: JobStatus): Job[] {
    const jobs = [...this.jobs.values()];
    return status ? jobs.filter((job) => job.status === status) : jobs;
  }

  size(): number {
    return this.jobs.size;
  }

  tick(now = Date.now()): void {
    for (const job of this.jobs.values()) {
      if (job.isDue(now)) {
        this.track(this.execute(job));
      } else if (
        job.status === "failed" &&
        job.previousCall &&
        now - job.previousCall.getTime() > this.failedTtlMs
      ) {
        this.remove(job.id);
        logger.info({ jobId: job.id }, "Failed job expired without retry, discarded");
      }
    }
  }

  private track(run: Promise<void>): void {
    this.inFlight.add(run);
    run.finally(() => this.inFlight.delete(run));
  }

  private async execute(job: Job): Promise<void> {
    job.status = "running";
    try {
      if (!this.allowPrivateCallbacks) await assertPublicCallback(job.callback);
      const body = job.payload ?? "{}";
      const response = await fetch(job.callback, {
        method: "POST",
        headers: callbackHeaders(job.id, body, this.signingSecret),
        body,
        // A followed redirect could land on an address the guard never checked.
        redirect: "manual",
        signal: AbortSignal.timeout(this.callbackTimeoutMs),
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`Callback responded with HTTP ${response.status}`);
    } catch (err) {
      const message =
        err instanceof Error && err.name === "TimeoutError"
          ? `Callback timed out after ${this.callbackTimeoutMs}ms`
          : err instanceof Error
            ? err.message
            : String(err);
      job.recordFailure(Date.now(), message);
      this.persistIfTracked(job);
      logger.warn({ jobId: job.id, err: message }, "Job failed, awaiting manual retry");
      return;
    }

    if (job.recordSuccess(Date.now())) {
      this.persistIfTracked(job);
    } else if (this.jobs.get(job.id) === job) {
      this.remove(job.id);
      logger.info({ jobId: job.id, runs: job.scheduled }, "Job finished");
    }
  }

  /** A job deleted while its callback was in flight must not be written back. */
  private persistIfTracked(job: Job): void {
    if (this.jobs.get(job.id) === job) this.store.save(job);
  }
}
