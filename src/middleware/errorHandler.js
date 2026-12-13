import { isHttpError } from 'http-errors';
import { MulterError } from 'multer';

export const errorHandler = (err, req, res, next) => {
  console.error(err);

  if (isHttpError(err)) {
    return res.status(err.status).json({
      message: err.message,
    });
  }

  if (err instanceof MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ message: err.message });
  }

  const isProd = process.env.NODE_ENV === 'production';

  res.status(500).json({
    message: isProd
      ? 'Something went wrong. Please try again later.'
      : err.message,
  });
};
