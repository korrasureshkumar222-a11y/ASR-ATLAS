import multer from "multer";
import { AppError } from "../utils/AppError.js";

const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 10, fieldSize: 4096 },
  fileFilter(_request, file, callback) {
    if (!allowedTypes.has(file.mimetype)) {
      callback(new AppError(400, "VALIDATION_ERROR", "File must be a PDF, JPEG, or PNG"));
      return;
    }
    callback(null, true);
  },
});

export const uploadHandoverDocument = parser.single("document");
export const uploadActionProof = parser.single("proof");
