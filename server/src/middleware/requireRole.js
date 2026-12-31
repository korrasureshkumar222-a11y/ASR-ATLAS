import { AppError } from "../utils/AppError.js";

export function requireRole(...allowedRoles) {
  return function authorize(request, _response, next) {
    if (!request.user || !allowedRoles.includes(request.user.role)) {
      return next(new AppError(403, "FORBIDDEN", "You do not have permission to perform this action"));
    }

    return next();
  };
}
