import { Request, Response, NextFunction } from "express";
import { ZodType } from "zod";

export function validateBody(schema: ZodType) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(422).json({
        message: "Invalid request body",
        errors: result.error.issues,
      });
    }
    req.body = result.data;
    next();
  };
}

/** Express 5 exposes req.query as a read-only getter, so this validates without replacing it. */
export function validateQuery(schema: ZodType) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return res.status(422).json({
        message: "Invalid query parameters",
        errors: result.error.issues,
      });
    }
    next();
  };
}
