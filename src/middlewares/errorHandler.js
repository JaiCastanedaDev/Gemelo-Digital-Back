import { ZodError } from 'zod';
import multer from 'multer';
import { AppError } from '../utils/errors.js';
import logger from '../utils/logger.js';

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `Ruta no encontrada: ${req.method} ${req.path}`));
}

const MULTER_ERROR_MESSAGES = {
  LIMIT_FILE_SIZE: 'El archivo supera el tamaño máximo permitido (5MB)',
  LIMIT_FILE_COUNT: 'Solo se permite adjuntar un archivo',
  LIMIT_UNEXPECTED_FILE: 'Campo de archivo inesperado',
};

// eslint-disable-next-line no-unused-vars -- Express identifica el handler de error por su aridad de 4.
export function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    return res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Payload inválido',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
  }

  if (err instanceof multer.MulterError) {
    return res.status(413).json({
      error: {
        code: `UPLOAD_${err.code}`,
        message: MULTER_ERROR_MESSAGES[err.code] ?? 'Error al procesar el archivo adjunto',
        details: null,
      },
    });
  }

  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  }

  logger.error({ err }, 'Error no controlado');
  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor' },
  });
}
