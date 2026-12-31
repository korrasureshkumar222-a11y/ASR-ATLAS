import multer from "multer";
import { AppError } from "../utils/AppError.js";

const allowed = new Set(["audio/mpeg", "audio/mp4", "audio/wav", "audio/webm", "audio/ogg"]);
const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 10, fieldSize: 4096 },
  fileFilter(_request, file, callback) {
    if (!allowed.has(file.mimetype)) {
      callback(new AppError(400, "VALIDATION_ERROR", "Audio must be MPEG, MP4, WAV, WebM, or OGG"));
      return;
    }
    callback(null, true);
  },
});

export const uploadVoiceAudio = parser.single("audio");
