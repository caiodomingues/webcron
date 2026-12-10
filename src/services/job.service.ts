import { Job, IJob, JobStatus } from "../models/job";
import { Scheduler, RetryResult } from "../core/scheduler";
import { assertPublicCallback, BlockedCallbackError } from "../core/callbackGuard";
import { AppError } from "../errors/AppError";

export class JobService {
  constructor(
    private scheduler: Scheduler,
    private options: { allowPrivateCallbacks: boolean }
  ) {}

  async addJob(jobData: IJob): Promise<Job> {
    if (!this.options.allowPrivateCallbacks) {
      try {
        await assertPublicCallback(jobData.callback);
      } catch (err) {
        if (err instanceof BlockedCallbackError) throw new AppError(err.message, 422);
        throw err;
      }
    }
    return this.scheduler.add(new Job(jobData));
  }

  listJobs(status?: JobStatus): Job[] {
    return this.scheduler.list(status);
  }

  getJob(jobId: string): Job | undefined {
    return this.scheduler.get(jobId);
  }

  retryJob(jobId: string): { result: RetryResult; job?: Job } {
    const result = this.scheduler.retry(jobId);
    return { result, job: this.scheduler.get(jobId) };
  }

  removeJob(jobId: string): boolean {
    return this.scheduler.remove(jobId);
  }
}
