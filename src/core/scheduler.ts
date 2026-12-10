import { Job } from "../models/job";
import { schedulerConfig } from "../config/scheduler";
import logger from "../utils/log";

export interface SchedulerOptions {
  tickMs?: number;
  callbackTimeoutMs?: number;
  failedTtlMs?: number;
}

export type RetryResult = "retried" | "not_found" | "not_failed";

export class Scheduler {
  private readonly jobs = new Map<string, Job>();
  private readonly inFlight = new Set<Promise<void>>();
  private timer: NodeJS.Timeout | null = null;
  private readonly tickMs: number;
  private readonly callbackTimeoutMs: number;
  private readonly failedTtlMs: number;

  constructor(options: SchedulerOptions = {}) {
    this.tickMs = options.tickMs ?? schedulerConfig.tickMs;
    this.callbackTimeoutMs = options.callbackTimeoutMs ?? schedulerConfig.callbackTimeoutMs;
    this.failedTtlMs = options.failedTtlMs ?? schedulerConfig.failedTtlMs;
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
  }

  add(job: Job): Job {
    this.jobs.set(job.id, job);
    logger.info({ jobId: job.id, nextCall: job.nextCall }, "Job scheduled");
    if (this.timer) this.tick();
    return job;
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  remove(id: string): boolean {
    return this.jobs.delete(id);
  }

  retry(id: string): RetryResult {
    const job = this.jobs.get(id);
    if (!job) return "not_found";
    if (job.status !== "failed") return "not_failed";
    job.reschedule(Date.now());
    if (this.timer) this.tick();
    return "retried";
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
        this.jobs.delete(job.id);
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
      const response = await fetch(job.callback, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: job.payload ?? "{}",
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
      logger.warn({ jobId: job.id, err: message }, "Job failed, awaiting manual retry");
      return;
    }

    const runsAgain = job.recordSuccess(Date.now());
    if (!runsAgain && this.jobs.get(job.id) === job) {
      this.jobs.delete(job.id);
      logger.info({ jobId: job.id, runs: job.scheduled }, "Job finished");
    }
  }
}
