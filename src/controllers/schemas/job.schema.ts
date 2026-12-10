import { z } from "zod";
import { Cron } from "croner";

const isValidSchedule = (cron: string, timezone?: string) => {
  try {
    return new Cron(cron, { paused: true, timezone }).nextRun() !== null;
  } catch {
    return false;
  }
};

export const jobListQuerySchema = z.object({
  status: z.enum(["scheduled", "running", "failed"]).optional(),
});

export type JobListQuery = z.infer<typeof jobListQuerySchema>;

export const jobSchema = z
  .object({
    callback: z.url({ protocol: /^https?$/ }),
    payload: z.union([z.string(), z.object({}).passthrough()]).optional(),
    recurrency: z.number().int().min(0).optional(),
    cron: z.string().trim().min(1).optional(),
    timezone: z.string().min(1).optional(),
    limit: z.number().int().min(0).optional(),
  })
  .refine((job) => !(job.cron && job.recurrency), {
    message: "Use either cron or recurrency, not both",
    path: ["cron"],
  })
  .refine((job) => !job.timezone || job.cron, {
    message: "timezone requires cron",
    path: ["timezone"],
  })
  .refine((job) => !job.cron || isValidSchedule(job.cron, job.timezone), {
    message: "Invalid cron expression or timezone",
    path: ["cron"],
  });
