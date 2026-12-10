import { createHmac } from "crypto";

/**
 * Headers sent with every callback. With a secret, `Webcron-Signature` is
 * `v1=` + hex HMAC-SHA256 of `${timestamp}.${body}`; receivers should recompute it and reject
 * stale timestamps to stop replays.
 */
export function callbackHeaders(
  jobId: string,
  body: string,
  secret: string | undefined,
  now = Date.now()
): Record<string, string> {
  const timestamp = Math.floor(now / 1000).toString();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Webcron-Id": jobId,
    "Webcron-Timestamp": timestamp,
  };
  if (secret) {
    const digest = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
    headers["Webcron-Signature"] = `v1=${digest}`;
  }
  return headers;
}
