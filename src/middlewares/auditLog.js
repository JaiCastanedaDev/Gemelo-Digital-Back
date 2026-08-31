import { auditRepository } from '../repositories/audit.repository.js';
import logger from '../utils/logger.js';

const MUTATING = new Set(['POST', 'PUT', 'PATCH']);

/**
 * Registra en audit_logs toda petición mutante que termine con éxito (2xx).
 * Se engancha al evento 'finish' de la respuesta para conocer el status final
 * y para no añadir latencia a la respuesta del cliente.
 */
export function auditLog(req, res, next) {
  if (!MUTATING.has(req.method)) return next();

  res.on('finish', () => {
    if (res.statusCode < 200 || res.statusCode >= 300) return;

    const entry = {
      actorType: req.user ? 'USER' : req.device ? 'DEVICE' : 'SYSTEM',
      actorId: req.user?.id ?? req.device?.deviceId ?? null,
      action: req.audit?.action ?? `${req.method} ${req.baseUrl}${req.path}`,
      entityType: req.audit?.entityType ?? null,
      entityId: req.audit?.entityId ?? null,
      context: req.audit?.context ?? null,
      ip: req.ip ?? null,
    };

    // La auditoría nunca debe tumbar una respuesta que ya salió bien.
    auditRepository.record(entry).catch((err) => logger.error({ err }, 'Fallo al auditar'));
  });

  return next();
}
