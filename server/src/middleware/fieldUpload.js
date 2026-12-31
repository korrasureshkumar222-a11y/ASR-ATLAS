import multer from "multer";
import { FIELD_CONFIG } from "../config/fieldConfig.js";
import { AppError } from "../utils/AppError.js";

const parser = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: FIELD_CONFIG.maxFileBytes,
    files: FIELD_CONFIG.maxFilesPerReport,
    fields: 1,
    fieldSize: 1024 * 1024,
    parts: FIELD_CONFIG.maxFilesPerReport + 1,
  },
  fileFilter(_request, file, callback) {
    if (!["image/jpeg", "image/png"].includes(file.mimetype)) {
      callback(new AppError(400, "VALIDATION_ERROR", "Each field photo must be JPEG or PNG"));
      return;
    }
    callback(null, true);
  },
});

export function uploadFieldReport(request, response, next) {
  parser.array("photos", FIELD_CONFIG.maxFilesPerReport)(request, response, (error) => {
    if (error instanceof multer.MulterError) {
      const message = error.code === "LIMIT_FILE_SIZE"
        ? `Each field photo must be no larger than ${FIELD_CONFIG.maxFileBytes / (1024 * 1024)} MB`
        : `Field reports allow up to ${FIELD_CONFIG.maxFilesPerReport} photos and one report field`;
      next(new AppError(400, "VALIDATION_ERROR", message));
      return;
    }
    next(error);
  });
}
