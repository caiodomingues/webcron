import http from "http";
import { AddressInfo } from "net";

export interface CallbackSink {
  url: string;
  hits: string[];
  headers: http.IncomingHttpHeaders[];
  setStatus(status: number): void;
  setDelayMs(ms: number): void;
  close(): Promise<void>;
}

export function startCallbackSink(): Promise<CallbackSink> {
  const hits: string[] = [];
  const headers: http.IncomingHttpHeaders[] = [];
  let status = 200;
  let delayMs = 0;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      hits.push(body);
      headers.push(req.headers);
      setTimeout(() => res.writeHead(status).end(), delayMs);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}/hook`,
        hits,
        headers,
        setStatus: (s) => (status = s),
        setDelayMs: (ms) => (delayMs = ms),
        close: () =>
          new Promise((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await wait(10);
  }
}
