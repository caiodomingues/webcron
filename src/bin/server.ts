import { app } from "./app";

import logger from "../utils/log";
import { appConfig } from "../config/app";
import { container } from "../container";
import { Scheduler } from "../core/scheduler";

const scheduler = container.resolve<Scheduler>("scheduler");
scheduler.start();

const server = app.listen(Number(appConfig.port), () => {
  logger.info(`Server running on ${appConfig.host}:${appConfig.port}`);
});

const shutdown = async () => {
  logger.info("Shutting down...");
  server.close();
  await scheduler.stop();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
