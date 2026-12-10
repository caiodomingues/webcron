import { RequestHandler, Router } from "express";
import { JobController } from "../../controllers/job.controller";
import { validateBody, validateQuery } from "../../middlewares/validate";
import { jobListQuerySchema, jobSchema } from "../../controllers/schemas/job.schema";

/**
 * `auth` is attached per route rather than with router.use(): this router is mounted at "/",
 * so router-level middleware would also guard every route registered after it.
 */
export function createJobRoutes(controller: JobController, auth: RequestHandler): Router {
  const router = Router();
  router.get("/", auth, validateQuery(jobListQuerySchema), controller.listJobs.bind(controller));
  router.post("/", auth, validateBody(jobSchema), controller.createJob.bind(controller));
  router.get("/:id", auth, controller.getJob.bind(controller));
  router.put("/:id", auth, controller.retryJob.bind(controller));
  router.delete("/:id", auth, controller.removeJob.bind(controller));
  return router;
}
