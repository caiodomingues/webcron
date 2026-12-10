import dotenv from "dotenv";
dotenv.config({ quiet: true });

import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import cors from "cors";
import rateLimit from "express-rate-limit";

import logger from "../utils/log";
import { errorResponse } from "../utils/errorResponse";
import { AppError } from "../errors/AppError";

import { container } from "../container";
import { appConfig } from "../config/app";
import { appTestConfig } from "../config/test";
import { rateLimitConfig } from "../config/rateLimit";

import { registerRoutes } from "../start/routes";

import { Scheduler } from "../core/scheduler";
import { SqliteJobStore } from "../core/store";
import { databaseConfig } from "../config/database";
import { schedulerConfig } from "../config/scheduler";
import { JobService } from "../services/job.service";
import { HealthService } from "../services/health.service";
import { CallbackService } from "../services/callback.service";

import { JobController } from "../controllers/job.controller";
import { HealthController } from "../controllers/health.controller";
import { CallbackController } from "../controllers/callback.controller";

container.factory("scheduler", () => new Scheduler(new SqliteJobStore(databaseConfig.path)));
container.factory(
  "jobService",
  () =>
    new JobService(container.resolve("scheduler"), {
      allowPrivateCallbacks: schedulerConfig.allowPrivateCallbacks,
    })
);
container.factory("healthService", () => new HealthService());
container.factory("callbackService", () => new CallbackService());
container.factory("jobController", () => new JobController(container.resolve("jobService")));
container.factory(
  "healthController",
  () => new HealthController(container.resolve("healthService"))
);
container.factory(
  "callbackController",
  () => new CallbackController(container.resolve("callbackService"))
);

const app = express();
const isTest = process.env.NODE_ENV === "test";
const config = isTest ? appTestConfig : appConfig;

app.use(express.json());
app.use(helmet(config.helmet));
app.use(cors(config.cors));
if (!isTest) {
  app.use(morgan("dev"));
  app.use(rateLimit(rateLimitConfig));
}

registerRoutes(app);

app.use(() => {
  throw new AppError("Resource not found", 404);
});

app.use(
  (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const body = errorResponse(err);
    if (body.status >= 500) logger.error({ err }, "Unhandled error");
    res.status(body.status).json(body);
  }
);

export { app };
