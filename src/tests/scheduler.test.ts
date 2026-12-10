import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createHmac } from "crypto";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { Scheduler } from "../core/scheduler";
import { SqliteJobStore } from "../core/store";
import { Job } from "../models/job";
import { CallbackSink, startCallbackSink, wait, waitFor } from "./helpers";

describe("Scheduler", () => {
  let sink: CallbackSink;
  let scheduler: Scheduler;

  beforeEach(async () => {
    sink = await startCallbackSink();
    scheduler = new Scheduler(new SqliteJobStore(":memory:"), {
      tickMs: 20,
      callbackTimeoutMs: 200,
    });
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

  it("runs a cron job on its schedule until the limit", async () => {
    const job = scheduler.add(new Job({ callback: sink.url, cron: "* * * * * *", limit: 2 }));
    await waitFor(() => !scheduler.get(job.id), 4000);
    expect(sink.hits).toHaveLength(2);
  }, 6000);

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

  it("identifies callbacks and omits the signature without a secret", async () => {
    const job = scheduler.add(new Job({ callback: sink.url }));
    await waitFor(() => sink.hits.length === 1);
    expect(sink.headers[0]["webcron-id"]).toBe(job.id);
    expect(sink.headers[0]["webcron-timestamp"]).toMatch(/^\d+$/);
    expect(sink.headers[0]["webcron-signature"]).toBeUndefined();
  });

  it("signs callbacks with HMAC-SHA256 over timestamp and body", async () => {
    const signed = new Scheduler(new SqliteJobStore(":memory:"), {
      tickMs: 20,
      signingSecret: "s3cret",
    });
    signed.start();
    signed.add(new Job({ callback: sink.url, payload: { amount: 10 } }));
    await waitFor(() => sink.hits.length === 1);
    await signed.stop();

    const headers = sink.headers[0];
    const timestamp = headers["webcron-timestamp"] as string;
    const expected = createHmac("sha256", "s3cret")
      .update(`${timestamp}.${sink.hits[0]}`)
      .digest("hex");
    expect(sink.hits[0]).toBe('{"amount":10}');
    expect(headers["webcron-signature"]).toBe(`v1=${expected}`);
    expect(Math.abs(Number(timestamp) - Date.now() / 1000)).toBeLessThan(5);
  });

  it("does not follow redirects", async () => {
    sink.setStatus(302);
    const job = scheduler.add(new Job({ callback: sink.url }));
    await waitFor(() => job.status === "failed");
    expect(job.lastError).toContain("302");
    expect(sink.hits).toHaveLength(1);
  });

  it("refuses to call private addresses unless allowed", async () => {
    const guarded = new Scheduler(new SqliteJobStore(":memory:"), {
      tickMs: 20,
      allowPrivateCallbacks: false,
    });
    guarded.start();
    const job = guarded.add(new Job({ callback: sink.url }));
    await waitFor(() => job.status === "failed");
    await guarded.stop();
    expect(job.lastError).toMatch(/non-public address 127\.0\.0\.1/);
    expect(sink.hits).toHaveLength(0);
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

describe("Scheduler persistence", () => {
  let dir: string;
  let sink: CallbackSink;
  const open = () => new Scheduler(new SqliteJobStore(join(dir, "jobs.db")), { tickMs: 20 });

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "webcron-"));
    sink = await startCallbackSink();
  });

  afterEach(async () => {
    await sink.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("reloads pending jobs after a restart and keeps running them", async () => {
    const first = open();
    const job = first.add(new Job({ callback: sink.url, recurrency: 1, limit: 2, payload: "x" }));
    await first.stop();

    const second = open();
    expect(second.get(job.id)?.toJSON()).toEqual(job.toJSON());
    second.start();
    await waitFor(() => !second.get(job.id), 4000);
    await second.stop();
    expect(sink.hits).toEqual(["x", "x"]);
    const third = open();
    expect(third.size()).toBe(0);
    await third.stop();
  }, 8000);

  it("persists failures and deletions", async () => {
    sink.setStatus(503);
    const first = open();
    first.start();
    const failed = first.add(new Job({ callback: sink.url }));
    const removed = first.add(new Job({ callback: sink.url, recurrency: 60 }));
    await waitFor(() => failed.status === "failed");
    first.remove(removed.id);
    await first.stop();

    const second = open();
    expect(second.get(removed.id)).toBeUndefined();
    expect(second.get(failed.id)).toMatchObject({ status: "failed", failed: 1 });
    expect(second.get(failed.id)?.lastError).toContain("503");
    await second.stop();
  });
});
