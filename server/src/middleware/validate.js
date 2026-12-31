import { AppError } from "../utils/AppError.js";

export function validateRequest(schemas) {
  return function validate(request, _response, next) {
    for (const key of ["body", "query", "params"]) {
      if (!schemas[key]) {
        continue;
      }

      const result = schemas[key].safeParse(request[key]);
      if (!result.success) {
        const details = result.error.issues.map((issue) => ({
          field: [key, ...issue.path].join("."),
          issue: issue.message,
        }));
        return next(new AppError(400, "VALIDATION_ERROR", "Request validation failed", details));
      }

      request.validated = {
        ...request.validated,
        [key]: result.data,
      };
    }

    return next();
  };
}
