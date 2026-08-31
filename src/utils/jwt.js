import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ACCESS_TOKEN_TTL } from '../config/constants.js';
import { unauthorized } from './errors.js';

export function signAccessToken({ sub, role, buildingId }) {
  // role y buildingId viajan en el claim para no consultar la base en cada request.
  return jwt.sign({ role, buildingId }, env.JWT_SECRET, {
    subject: sub,
    expiresIn: ACCESS_TOKEN_TTL,
  });
}

export function verifyAccessToken(token) {
  try {
    return jwt.verify(token, env.JWT_SECRET);
  } catch {
    throw unauthorized('Token inválido o expirado');
  }
}
