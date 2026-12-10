# WebCron

WebCron is a simple, HTTP-based cron job scheduler. It allows you to schedule and manage jobs via RESTful endpoints, with jobs executed by making HTTP requests to your specified callback URLs.

## Getting Started

### Prerequisites

- [Docker](https://www.docker.com/) and [Docker Compose](https://docs.docker.com/compose/)
- Or [Bun](https://bun.sh/) 1.x (if running locally)

### Running with Docker

Clone the repository and build the container:

```sh
docker compose up -d --build
```

The service will be available at [http://localhost:3333](http://localhost:3333) by default.

#### Environment Variables

Copy `.env.example` to `.env` to override defaults; Compose loads it automatically if present.

| Variable | Default | Description |
|---|---|---|
| `API_KEYS` | _(unset: API is open)_ | Comma-separated keys; job routes then require `Authorization: Bearer <key>` |
| `PORT` | `3000` (`3333` in Docker) | HTTP port |
| `SCHEDULER_TICK_MS` | `250` | How often due jobs are checked |
| `CALLBACK_TIMEOUT_MS` | `10000` | A callback slower than this counts as a failure |
| `FAILED_JOB_TTL_HOURS` | `24` | Failed jobs not retried within this window are discarded |
| `DATABASE_PATH` | `data/webcron.db` (`/app/data/webcron.db` in Docker, on the `webcron-data` volume) | SQLite file |
| `ALLOW_PRIVATE_CALLBACKS` | `false` | Allow callbacks to loopback/private/link-local addresses (needed for the local `/callback` test endpoint) |
| `CALLBACK_SIGNING_SECRET` | _(unset)_ | Signs every callback (see below) |
| `LOG_LEVEL` | `info` | Pino log level |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` | `900000` / `100` | API rate limit |

### Running Locally (Development)

Install dependencies and start the server:

```sh
bun install
bun run dev        # hot reload
bun run start      # production
bun test
bun run typecheck && bun run lint
```

## API Usage

When `API_KEYS` is set, every job route requires `Authorization: Bearer <key>` (`401` otherwise). `/health` and `/callback` stay open.

### Create a Job

POST `/` with JSON body:

```json
{
  "callback": "http://localhost:3333/callback",
  "recurrency": 1,
  "limit": 5,
  "payload": {
    "hello": "world!"
  }
}
```

> The example targets WebCron's own `/callback` test endpoint, which is a private address: run with `ALLOW_PRIVATE_CALLBACKS=true` to try it locally.

- `callback`: `http(s)` URL to POST when the job runs
- `recurrency`: Interval in seconds. Recurring jobs first run one interval after creation.
- `cron`: Cron expression instead of `recurrency`, e.g. `"0 9 * * 1"` (5 fields, or 6 with seconds first)
- `timezone`: IANA timezone for `cron` (default: server time), e.g. `"America/Sao_Paulo"`
- `limit`: Maximum number of runs for a recurring or cron job (0 = unlimited)

Without `recurrency` or `cron`, the job runs once, immediately.
- `payload`: Data sent to the callback

Responds immediately with the created job, including its `id`.

### List Jobs

GET `/` — all jobs; filter with `?status=scheduled|running|failed`.

### Get a Job

GET `/{jobId}` — status, run counters, `nextCall`, `previousCall` and `lastError`. `404` if unknown.

### Retry a Failed Job

PUT `/{jobId}` — reschedules a failed job to run now. `404` if unknown, `409` if the job hasn't failed.

### Delete a Job

DELETE `/{jobId}` — `204` on success, `404` if unknown.

### Test Callback

POST `/callback` — Accepts any JSON body, logs it and echoes it back (for testing)

### Verifying Callbacks

Every callback carries `Webcron-Id` (job id) and `Webcron-Timestamp` (unix seconds). With `CALLBACK_SIGNING_SECRET` set it also carries `Webcron-Signature: v1=<hex>`, an HMAC-SHA256 of `` `${timestamp}.${rawBody}` ``:

```ts
import { createHmac, timingSafeEqual } from "crypto";

function isFromWebcron(rawBody: string, headers: Record<string, string>, secret: string) {
  const timestamp = headers["webcron-timestamp"];
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false; // replay window
  const expected = `v1=${createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")}`;
  const received = headers["webcron-signature"] ?? "";
  return received.length === expected.length && timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}
```

## How It Works

- A single in-process scheduler checks for due jobs every `SCHEDULER_TICK_MS` and POSTs each job's payload to its callback.
- Callbacks to loopback, private, link-local (e.g. cloud metadata) and other non-public addresses are rejected at creation (`422`) and re-checked before every run, unless `ALLOW_PRIVATE_CALLBACKS=true`. Redirects are never followed.
- A callback succeeds on any `2xx`. Anything else, a network error or a timeout marks the job as failed; failed jobs wait for a manual retry and are discarded after `FAILED_JOB_TTL_HOURS`.
- Finished jobs (one-time, or recurring jobs that hit their `limit`) are removed.
- Jobs are persisted in SQLite (`DATABASE_PATH`) and resume after a restart. A job interrupted mid-callback runs again, so delivery is at-least-once; a recurring job that missed runs while down fires once, then resumes its interval.

## Contributing

1. Fork and clone the repo
2. Install dependencies
3. Add tests for new features
4. Open a pull request

## License

MIT
