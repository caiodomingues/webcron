const int = (value: string | undefined, fallback: number) => {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const schedulerConfig = {
  tickMs: int(process.env.SCHEDULER_TICK_MS, 250),
  callbackTimeoutMs: int(process.env.CALLBACK_TIMEOUT_MS, 10_000),
  allowPrivateCallbacks: process.env.ALLOW_PRIVATE_CALLBACKS === "true",
  signingSecret: process.env.CALLBACK_SIGNING_SECRET || undefined,
  failedTtlMs: int(process.env.FAILED_JOB_TTL_HOURS, 24) * 60 * 60 * 1000,
};
