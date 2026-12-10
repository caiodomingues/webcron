import { describe, expect, it } from "bun:test";
import supertest from "supertest";
import { app } from "../bin/app";

const api = supertest.agent(app).set("Authorization", "Bearer test-key");
const callback = "http://127.0.0.1:1/never-called";

describe("Job API", () => {
  it("creates a job", async () => {
    const res = await api.post("/").send({ callback });
    expect(res.status).toBe(200);
    expect(res.body.job).toMatchObject({ callback, status: "scheduled", recurrency: 0, limit: 0 });
  });

  it("normalizes an object payload to a JSON string", async () => {
    const payload = { foo: "bar" };
    const res = await api.post("/").send({ callback, payload });
    expect(res.status).toBe(200);
    expect(res.body.job.payload).toBe(JSON.stringify(payload));
  });

  it("accepts recurrency and limit", async () => {
    const res = await api.post("/").send({ callback, recurrency: 10, limit: 5 });
    expect(res.status).toBe(200);
    expect(res.body.job).toMatchObject({ recurrency: 10, limit: 5 });
  });

  it("schedules a cron job at its next match in the given timezone", async () => {
    const res = await api
      .post("/")
      .send({ callback, cron: "0 9 * * *", timezone: "America/Sao_Paulo" });
    expect(res.status).toBe(200);
    const next = new Date(res.body.job.nextCall);
    expect(next.getUTCHours()).toBe(12);
    expect(next.getTime()).toBeGreaterThan(Date.now());
    expect(next.getTime() - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  });

  it.each([
    ["an invalid callback url", { callback: "notavalidurl" }],
    ["a negative recurrency", { callback, recurrency: -1 }],
    ["no body", undefined],
    ["a non-http callback", { callback: "ftp://example.com/x" }],
    ["both cron and recurrency", { callback, cron: "* * * * *", recurrency: 5 }],
    ["an invalid cron expression", { callback, cron: "not a cron" }],
    ["an unknown timezone", { callback, cron: "0 9 * * *", timezone: "Mars/Olympus" }],
    ["a timezone without cron", { callback, timezone: "UTC" }],
    ["a cron with no future run", { callback, cron: "0 0 1 1 * 2020" }],
  ])("returns 422 for %s", async (_label, body) => {
    const res = await api.post("/").send(body);
    expect(res.status).toBe(422);
    expect(res.body).toHaveProperty("message", "Invalid request body");
  });

  it("returns a JSON 400 for malformed JSON", async () => {
    const res = await api.post("/").set("Content-Type", "application/json").send("{bad");
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ status: 400 });
  });

  it("deletes an existing job, then 404s on the second delete", async () => {
    const { body } = await api.post("/").send({ callback, recurrency: 60 });
    expect((await api.delete(`/${body.job.id}`)).status).toBe(204);
    expect((await api.delete(`/${body.job.id}`)).status).toBe(404);
  });

  it("returns 404 when retrying or removing an unknown job", async () => {
    expect((await api.put("/unknown")).status).toBe(404);
    expect((await api.delete("/unknown")).status).toBe(404);
  });

  it("returns 409 when retrying a job that has not failed", async () => {
    const { body } = await api.post("/").send({ callback, recurrency: 60 });
    const res = await api.put(`/${body.job.id}`);
    expect(res.status).toBe(409);
  });

  it("gets a job by id, and 404s for an unknown one", async () => {
    const { body } = await api.post("/").send({ callback, recurrency: 60 });
    const res = await api.get(`/${body.job.id}`);
    expect(res.status).toBe(200);
    expect(res.body.job).toEqual(body.job);
    expect((await api.get("/unknown")).status).toBe(404);
  });

  it("lists jobs, optionally filtered by status", async () => {
    const { body } = await api.post("/").send({ callback, recurrency: 60 });
    const all = await api.get("/");
    expect(all.status).toBe(200);
    expect(all.body.jobs.map((j: { id: string }) => j.id)).toContain(body.job.id);
    const failed = await api.get("/?status=failed");
    expect(failed.body.jobs).toEqual([]);
    expect((await api.get("/?status=bogus")).status).toBe(422);
  });

  it("returns a JSON 404 for unknown routes", async () => {
    const res = await api.get("/does/not/exist");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Resource not found", status: 404, type: "AppError" });
  });

  it.each([
    ["no header", undefined],
    ["a wrong key", "Bearer nope"],
    ["a non-bearer scheme", "Basic test-key"],
  ])("rejects job routes with %s", async (_label, header) => {
    const req = supertest(app).get("/");
    const res = await (header ? req.set("Authorization", header) : req);
    expect(res.status).toBe(401);
    expect(res.body.type).toBe("AppError");
  });

  it("accepts any configured key and leaves health and test callback open", async () => {
    const res = await supertest(app).get("/").set("Authorization", "Bearer second-key");
    expect(res.status).toBe(200);
    expect((await supertest(app).get("/health")).status).toBe(200);
    const echo = await supertest(app).post("/callback").send({ hello: "world!" });
    expect(echo.status).toBe(200);
    expect(echo.body.body).toEqual({ hello: "world!" });
  });
});
