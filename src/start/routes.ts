import { Express } from "express";
import { container } from "../container";
import { createJobRoutes } from "./routes/job.routes";
import { createCallbackRoutes } from "./routes/callback.routes";
import { createHealthRoutes } from "./routes/health.routes";
import { requireApiKey } from "../middlewares/auth";
import { authConfig } from "../config/auth";

export function registerRoutes(app: Express) {
  app.use("/", createHealthRoutes(container.resolve("healthController")));
  app.use(
    "/",
    createJobRoutes(container.resolve("jobController"), requireApiKey(authConfig.apiKeys))
  );
  app.use("/", createCallbackRoutes(container.resolve("callbackController")));
}
