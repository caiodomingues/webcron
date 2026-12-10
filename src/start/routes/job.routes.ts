import { Router } from "express";
import { JobController } from "../../controllers/job.controller";
import { validateBody, validateQuery } from "../../middlewares/validate";
import { jobListQuerySchema, jobSchema } from "../../controllers/schemas/job.schema";

export function createJobRoutes(controller: JobController): Router {
  const router = Router();
  router.get("/", validateQuery(jobListQuerySchema), controller.listJobs.bind(controller));
  router.post("/", validateBody(jobSchema), controller.createJob.bind(controller));
  router.get("/:id", controller.getJob.bind(controller));
  router.put("/:id", controller.retryJob.bind(controller));
  router.delete("/:id", controller.removeJob.bind(controller));
  return router;
}
