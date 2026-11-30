import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { StatusCodes } from 'http-status-codes';

const uploadDir = path.resolve(
  process.env.RAG_UPLOAD_DIR || path.join(process.cwd(), 'uploads', 'rag'),
);

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const userFolder = path.join(uploadDir, String(req.user?.id || 'common'));
    if (!fs.existsSync(userFolder)) {
      fs.mkdirSync(userFolder, { recursive: true });
    }
    cb(null, userFolder);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname).toLowerCase() || '.pdf';
    cb(null, `${uniqueSuffix}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  const isPdf =
    file.mimetype === 'application/pdf' ||
    path.extname(file.originalname).toLowerCase() === '.pdf';
  if (isPdf) {
    cb(null, true);
  } else {
    const err = new Error('Only PDF files are allowed.');
    err.code = 'INVALID_FILE_TYPE';
    cb(err, false);
  }
};

const maxMb = parseInt(process.env.RAG_MAX_UPLOAD_MB, 10) || 10;
const limits = {
  fileSize: maxMb * 1024 * 1024,
};

export const ragUpload = multer({
  storage,
  fileFilter,
  limits,
});

/**
 * Custom Multer error handler middleware.
 */
export const createDocumentMulterErrorHandler = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(StatusCodes.BAD_REQUEST).json({
        success: false,
        message: `File size exceeds the limit of ${maxMb}MB.`,
      });
    }
    return res.status(StatusCodes.BAD_REQUEST).json({
      success: false,
      message: `Upload error: ${err.message}`,
    });
  }

  if (err && err.code === 'INVALID_FILE_TYPE') {
    return res.status(StatusCodes.BAD_REQUEST).json({
      success: false,
      message: err.message,
    });
  }

  if (err) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      success: false,
      message: err.message || 'File upload failed.',
    });
  }

  next();
};
