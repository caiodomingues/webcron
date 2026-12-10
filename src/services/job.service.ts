import { Job, IJob, JobStatus } from "../models/job";
import { Scheduler, RetryResult } from "../core/scheduler";

export class JobService {
  constructor(private scheduler: Scheduler) {}

  addJob(jobData: IJob): Job {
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
