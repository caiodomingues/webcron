import { Request, Response } from "express";
import { JobService } from "../services/job.service";
import { IJob } from "../models/job";
import { AppError } from "../errors/AppError";
import { JobListQuery } from "./schemas/job.schema";

export class JobController {
  constructor(private jobService: JobService) {}

  async createJob(req: Request, res: Response): Promise<void> {
    const job = await this.jobService.addJob(req.body as IJob);
    res.status(200).send({ message: "Job added successfully", job });
  }

  listJobs(req: Request, res: Response): void {
    const { status } = req.query as JobListQuery;
    res.status(200).send({ jobs: this.jobService.listJobs(status) });
  }

  getJob(req: Request<{ id: string }>, res: Response): void {
    const job = this.jobService.getJob(req.params.id);
    if (!job) throw new AppError("Job not found", 404);
    res.status(200).send({ job });
  }

  retryJob(req: Request<{ id: string }>, res: Response): void {
    const { result, job } = this.jobService.retryJob(req.params.id);
    if (result === "not_found") throw new AppError("Job not found", 404);
    if (result === "not_failed") throw new AppError("Only failed jobs can be retried", 409);
    res.status(200).send({ message: "Job rescheduled", job });
  }

  removeJob(req: Request<{ id: string }>, res: Response): void {
    if (!this.jobService.removeJob(req.params.id)) throw new AppError("Job not found", 404);
    res.status(204).send();
  }
}
