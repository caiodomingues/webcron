import { Request, Response } from "express";
import { JobService } from "../services/job.service";
import { IJob } from "../models/job";
import { AppError } from "../errors/AppError";

export class JobController {
  constructor(private jobService: JobService) {}

  createJob(req: Request, res: Response): void {
    const job = this.jobService.addJob(req.body as IJob);
    res.status(200).send({ message: "Job added successfully", job });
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
