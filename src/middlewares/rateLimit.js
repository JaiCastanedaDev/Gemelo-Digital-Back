import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

// Límite por IP, complementario al bloqueo por usuario: el bloqueo por cuenta no
// detiene a alguien que rota emails desde la misma dirección.
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 1000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).json({
      error: { code: 'TOO_MANY_REQUESTS', message: 'Demasiadas peticiones, intenta más tarde' },
    }),
});
