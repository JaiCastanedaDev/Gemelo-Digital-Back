import crypto from 'node:crypto';

/**
 * SHA-256 en hexadecimal. Se usa para refresh tokens y API keys de dispositivo:
 * ambos son valores aleatorios de alta entropía, así que no necesitan el coste
 * deliberado de bcrypt, y un hash rápido permite búsquedas indexadas directas.
 */
export const hashToken = (raw) => crypto.createHash('sha256').update(raw).digest('hex');

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
