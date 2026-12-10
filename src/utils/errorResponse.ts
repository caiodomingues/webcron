import { AppError } from "../errors/AppError";

export interface ErrorBody {
  message: string;
  status: number;
  type: string;
  details?: unknown;
}

/** Maps app errors and http-errors (e.g. body-parser's malformed JSON) to a JSON body. */
export function errorResponse(err: unknown): ErrorBody {
  if (err instanceof AppError) {
    return { message: err.message, details: err.details, status: err.status, type: err.name };
  }
  if (err instanceof Error) {
    const status = (err as { status?: unknown }).status;
    const exposed = (err as { expose?: unknown }).expose === true;
    if (typeof status === "number" && status >= 400 && status < 500 && exposed) {
      return { message: err.message, status, type: err.name };
    }
  }
  return { message: "Internal server error", status: 500, type: "InternalError" };
}
