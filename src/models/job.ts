import { randomUUID } from "crypto";

export interface IJob {
  callback: string;
  payload?: string | object;
  recurrency?: number;
  limit?: number;
}

export type JobStatus = "scheduled" | "running" | "failed";

export interface JobRecord {
  id: string;
  callback: string;
  payload?: string;
  recurrency: number;
  limit: number;
  status: JobStatus;
  scheduled: number;
  failed: number;
  previousCall: string | null;
  nextCall: string;
  lastError: string | null;
}

export class Job {
  public readonly id: string;
  public readonly callback: string;
  public readonly payload?: string;
  public readonly recurrency: number;
  public readonly limit: number;

  public status: JobStatus = "scheduled";
  public scheduled = 0;
  public failed = 0;
  public previousCall: Date | null = null;
  public nextCall: Date;
  public lastError: string | null = null;

  constructor({ callback, payload, recurrency = 0, limit = 0 }: IJob, now = Date.now()) {
    this.id = randomUUID();
    this.callback = callback;
    this.recurrency = recurrency;
    this.limit = limit;
    this.nextCall = new Date(now + 1000 * recurrency);
    if (payload !== undefined) {
      this.payload = typeof payload === "string" ? payload : JSON.stringify(payload);
    }
  }

  static fromRecord(record: JobRecord): Job {
    const job = Object.create(Job.prototype) as Job;
    Object.assign(job, record, {
      previousCall: record.previousCall ? new Date(record.previousCall) : null,
      nextCall: new Date(record.nextCall),
    });
    return job;
  }

  toJSON(): JobRecord {
    return {
      id: this.id,
      callback: this.callback,
      payload: this.payload,
      recurrency: this.recurrency,
      limit: this.limit,
      status: this.status,
      scheduled: this.scheduled,
      failed: this.failed,
      previousCall: this.previousCall?.toISOString() ?? null,
      nextCall: this.nextCall.toISOString(),
      lastError: this.lastError,
    };
  }

  isDue(now: number): boolean {
    return this.status === "scheduled" && this.nextCall.getTime() <= now;
  }

  /** Returns true when the job should run again. */
  recordSuccess(now: number): boolean {
    this.scheduled += 1;
    this.previousCall = new Date(now);
    this.lastError = null;
    const limitReached = this.limit > 0 && this.scheduled >= this.limit;
    if (this.recurrency > 0 && !limitReached) {
      this.status = "scheduled";
      this.nextCall = new Date(now + 1000 * this.recurrency);
      return true;
    }
    return false;
  }

  recordFailure(now: number, error: string): void {
    this.scheduled += 1;
    this.failed += 1;
    this.previousCall = new Date(now);
    this.lastError = error;
    this.status = "failed";
  }

  reschedule(now: number): void {
    this.status = "scheduled";
    this.nextCall = new Date(now);
  }
}
