import { deviceRepository } from '../repositories/device.repository.js';
import { hashToken } from '../utils/hash.js';
import { unauthorized, forbidden } from '../utils/errors.js';

/**
 * Autentica el Gateway por API key (RS-B04). La clave se guarda como SHA-256,
 * lo que permite resolver el dispositivo con un único lookup indexado en vez de
 * confiar primero en el device_id que viene en el cuerpo.
 */
export async function deviceAuth(req, res, next) {
  const rawKey = req.get('x-device-key');
  if (!rawKey) return next(unauthorized('Falta el header X-Device-Key'));

  const device = await deviceRepository.findByApiKeyHash(hashToken(rawKey));
  if (!device || !device.isActive) return next(unauthorized('API key de dispositivo inválida'));

  // Sin esta comprobación, un sensor con clave válida podría publicar lecturas
  // haciéndose pasar por cualquier otro sensor del conjunto.
  const payloads = Array.isArray(req.body) ? req.body : [req.body];
  const suplantacion = payloads.some(
    (p) => p?.device_id !== undefined && p.device_id !== device.deviceId
  );
  if (suplantacion) {
    return next(forbidden('El device_id del payload no corresponde al dispositivo autenticado'));
  }

  req.device = device;
  return next();
}
