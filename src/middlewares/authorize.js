import { forbidden, unauthorized } from '../utils/errors.js';

/** Exige que req.user tenga uno de los roles indicados. */
export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) throw unauthorized('No autenticado');
    if (!roles.includes(req.user.role)) {
      throw forbidden('Tu rol no tiene permiso para acceder a este recurso');
    }
    return next();
  };
}
