import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { Scheduler } from "../core/scheduler";
import { Job } from "../models/job";
import { CallbackSink, startCallbackSink, wait, waitFor } from "./helpers";

describe("Scheduler", () => {
  let sink: CallbackSink;
  let scheduler: Scheduler;

  beforeEach(async () => {
    sink = await startCallbackSink();
    scheduler = new Scheduler({ tickMs: 20, callbackTimeoutMs: 200 });
    scheduler.start();
  });

  afterEach(async () => {
    await scheduler.stop();
    await sink.close();
  });

  it("runs a one-time job once with its payload, then forgets it", async () => {
    const job = scheduler.add(new Job({ callback: sink.url, payload: { hello: "world" } }));
    await waitFor(() => sink.hits.length === 1);
    await waitFor(() => !scheduler.get(job.id));
    await wait(100);
    expect(sink.hits).toEqual(['{"hello":"world"}']);
  });

  it("runs a recurring job exactly `limit` times, one interval apart", async () => {
    const started = Date.now();
    const job = scheduler.add(new Job({ callback: sink.url, recurrency: 1, limit: 3 }));
    await waitFor(() => !scheduler.get(job.id), 5000);
    expect(sink.hits).toHaveLength(3);
    expect(Date.now() - started).toBeGreaterThanOrEqual(3000);
    await wait(1200);
    expect(sink.hits).toHaveLength(3);
  }, 10000);

  it("stops calling back once a job is removed", async () => {
    const job = scheduler.add(new Job({ callback: sink.url, recurrency: 1 }));
    await waitFor(() => sink.hits.length === 1, 2000);
    expect(scheduler.remove(job.id)).toBe(true);
    await wait(1300);
    expect(sink.hits).toHaveLength(1);
  }, 5000);

  it("parks a failing job until it is retried", async () => {
    sink.setStatus(500);
    const job = scheduler.add(new Job({ callback: sink.url }));
    await waitFor(() => job.status === "failed");
    await wait(100);
    expect(sink.hits).toHaveLength(1);
    expect(job.lastError).toContain("500");

    sink.setStatus(200);
    expect(scheduler.retry(job.id)).toBe("retried");
    await waitFor(() => !scheduler.get(job.id));
    expect(sink.hits).toHaveLength(2);
  });

  it("fails a job whose callback exceeds the timeout", async () => {
    sink.setDelayMs(1000);
    const job = scheduler.add(new Job({ callback: sink.url }));
    await waitFor(() => job.status === "failed");
    expect(job.lastError).toBe("Callback timed out after 200ms");
  });

  it("only retries failed jobs", () => {
    const job = scheduler.add(new Job({ callback: sink.url, recurrency: 60 }));
    expect(scheduler.retry(job.id)).toBe("not_failed");
    expect(scheduler.retry("missing")).toBe("not_found");
  });

  it("discards failed jobs that were never retried after the TTL", async () => {
    const job = scheduler.add(new Job({ callback: "http://127.0.0.1:1/unreachable" }));
    await waitFor(() => job.status === "failed");
    scheduler.tick(Date.now() + 25 * 60 * 60 * 1000);
    expect(scheduler.get(job.id)).toBeUndefined();
  });
});
