import { createHash, timingSafeEqual } from "crypto";
import { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** With no keys configured the API stays open; callers decide whether that is acceptable. */
export function requireApiKey(apiKeys: string[]) {
  const accepted = apiKeys.map(digest);
  return (req: Request, _res: Response, next: NextFunction) => {
    if (accepted.length === 0) return next();
    const [scheme, token] = (req.headers.authorization ?? "").split(" ");
    const presented = scheme === "Bearer" && token ? digest(token) : null;
    // Comparing fixed-length digests keeps timingSafeEqual from leaking key length.
    if (presented && accepted.some((key) => timingSafeEqual(key, presented))) return next();
    next(new AppError("Missing or invalid API key", 401));
  };
}
