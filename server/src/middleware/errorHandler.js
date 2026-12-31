import { AppError } from "../utils/AppError.js";

export function errorHandler(error, request, response, _next) {
  if (response.headersSent) {
    return;
  }

  if (typeof error?.code === "string" && error.code.startsWith("LIMIT_")) {
    const message = error.code === "LIMIT_FILE_SIZE"
      ? "Uploaded file exceeds the 20 MB limit"
      : "Unexpected or too many multipart fields or files";
    error = new AppError(400, "VALIDATION_ERROR", message);
  } else if (error?.code === 11000) {
    error = new AppError(409, "CONFLICT", "A record with the same unique key already exists");
  }

  const status = error instanceof AppError ? error.status : 500;
  const code = error instanceof AppError ? error.code : "SERVER_ERROR";
  const message = error instanceof AppError ? error.message : "An unexpected server error occurred";
  const body = { error: { code, message } };

  if (error instanceof AppError && error.details) {
    body.error.details = error.details;
  }

  if (status >= 500) {
    request.app.locals.logger.error({
      code,
      errorType: error?.name ?? "Error",
      method: request.method,
      path: request.path,
    });
  }

  return response.status(status).json(body);
}
