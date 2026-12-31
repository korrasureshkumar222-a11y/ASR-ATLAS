import { AppError } from "../utils/AppError.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function csrfProtection(request, _response, next) {
  if (SAFE_METHODS.has(request.method)) {
    return next();
  }

  if (request.get("X-Requested-With") !== "asr-atlas") {
    return next(new AppError(403, "FORBIDDEN", "CSRF header is required"));
  }

  return next();
}
