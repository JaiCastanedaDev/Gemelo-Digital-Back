export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new AppError(400, 'BAD_REQUEST', message, details);
export const unauthorized = (message = 'No autenticado') => new AppError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'Acceso denegado') => new AppError(403, 'FORBIDDEN', message);
export const notFound = (message = 'Recurso no encontrado') => new AppError(404, 'NOT_FOUND', message);
export const unprocessable = (message, details) => new AppError(422, 'VALIDATION_ERROR', message, details);
export const tooManyRequests = (message, details) => new AppError(429, 'TOO_MANY_REQUESTS', message, details);
