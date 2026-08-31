import { verifyAccessToken } from '../utils/jwt.js';
import { unauthorized } from '../utils/errors.js';

// Rutas que NO exigen JWT. Cualquier ruta nueva queda protegida por omisión (RS-B03).
const PUBLIC_PATHS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/refresh',
  '/api/v1/ingest',
]);

export function authenticate(req, res, next) {
  // originalUrl y no req.path: este middleware se monta sobre '/api/v1', y dentro
  // de un montaje req.path viene recortado ('/auth/login'), así que comparar
  // contra rutas absolutas nunca casaría y todo quedaría bloqueado.
  const ruta = req.originalUrl.split('?')[0].replace(/\/+$/, '');
  if (PUBLIC_PATHS.has(ruta)) return next();

  const header = req.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized('Falta el token de acceso');

  const payload = verifyAccessToken(token);
  req.user = { id: payload.sub, role: payload.role, buildingId: payload.buildingId };
  return next();
}
