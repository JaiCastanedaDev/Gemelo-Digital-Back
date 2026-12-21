import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { userRepository } from '../repositories/user.repository.js';
import { refreshTokenRepository } from '../repositories/refreshToken.repository.js';
import { signAccessToken } from '../utils/jwt.js';
import { hashToken, randomToken } from '../utils/hash.js';
import { unauthorized, tooManyRequests } from '../utils/errors.js';
import {
  LOGIN_MAX_ATTEMPTS, LOGIN_LOCK_MS, REFRESH_TOKEN_TTL_DAYS, REFRESH_REUSE_GRACE_MS,
} from '../config/constants.js';
import { env } from '../config/env.js';

const CREDENCIALES_INVALIDAS = 'Credenciales inválidas';

async function issueRefreshToken(userId, familyId = crypto.randomUUID()) {
  const raw = randomToken();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  await refreshTokenRepository.create({ userId, tokenHash: hashToken(raw), familyId, expiresAt });
  return raw;
}

// Hash señuelo: con un email inexistente también se paga un bcrypt.compare, para que
// el tiempo de respuesta no delate si la cuenta existe (RS-B06).
const HASH_SENUELO = bcrypt.hashSync(randomToken(16), env.BCRYPT_ROUNDS);

// Historial que se reproduce para simular el bloqueo de un email sin cuenta activa.
const HISTORIAL_BLOQUEO = 500;

function cuentaBloqueada(lockedUntil) {
  return tooManyRequests('Cuenta bloqueada temporalmente por intentos fallidos', {
    retry_after: Math.ceil((lockedUntil.getTime() - Date.now()) / 1000),
  });
}

/**
 * Reproduce sobre el historial de login_attempts la misma máquina de estados que se
 * guarda en `users` (contador, bloqueo de LOGIN_LOCK_MS al llegar a LOGIN_MAX_ATTEMPTS,
 * intentos durante el bloqueo que no cuentan, reinicio al vencer o con un éxito).
 * Devuelve hasta cuándo estaría bloqueado ese email, o null.
 */
export function bloqueoSimulado(intentos) {
  let fallos = 0;
  let hasta = null;
  for (const { timestamp, success } of intentos) {
    const t = timestamp.getTime();
    if (hasta !== null && t < hasta) continue;
    if (hasta !== null) { fallos = 0; hasta = null; }
    if (success) { fallos = 0; continue; }
    fallos += 1;
    if (fallos >= LOGIN_MAX_ATTEMPTS) hasta = t + LOGIN_LOCK_MS;
  }
  return hasta !== null && hasta > Date.now() ? new Date(hasta) : null;
}

/**
 * Un token revocado se acepta solo si lo revocó una ROTACIÓN hace menos de
 * REFRESH_REUSE_GRACE_MS: entonces su familia conserva un sucesor vigente. Un logout
 * revoca el último token sin sucesor y revokeFamily no deja ninguno, así que esos
 * casos nunca entran en gracia y la detección de robo se mantiene.
 */
async function enGracia(stored) {
  if (Date.now() - stored.revokedAt.getTime() > REFRESH_REUSE_GRACE_MS) return false;
  return refreshTokenRepository.hasActiveInFamily(stored.familyId);
}

export const authService = {
  async login({ email, password, ip }) {
    const user = await userRepository.findByEmail(email);

    // Sin cuenta activa la respuesta debe ser indistinguible de la de una cuenta real
    // (RS-B06): mismo mensaje, mismo coste de bcrypt y el mismo 429 tras 5 fallos.
    if (!user || !user.isActive) {
      const bloqueo = bloqueoSimulado(await userRepository.recentLoginAttempts(email, HISTORIAL_BLOQUEO));
      await bcrypt.compare(password, HASH_SENUELO);
      await userRepository.registerLoginAttempt({ email, ip, success: false });
      if (bloqueo) throw cuentaBloqueada(bloqueo);
      throw unauthorized(CREDENCIALES_INVALIDAS);
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await userRepository.registerLoginAttempt({ email, ip, success: false });
      throw cuentaBloqueada(user.lockedUntil);
    }

    // Bloqueo vencido: se empieza de cero. Sin esto el contador seguía en 5 y el
    // primer fallo tras el bloqueo volvía a bloquear la cuenta otros 15 minutos.
    if (user.lockedUntil) await userRepository.resetFailedAttempts(user.id);

    const passwordOk = await bcrypt.compare(password, user.passwordHash);

    if (!passwordOk) {
      await userRepository.registerLoginAttempt({ email, ip, success: false });
      const updated = await userRepository.incrementFailedAttempts(user.id);
      if (updated.failedLoginAttempts >= LOGIN_MAX_ATTEMPTS) {
        await userRepository.lockUntil(user.id, new Date(Date.now() + LOGIN_LOCK_MS));
      }
      throw unauthorized(CREDENCIALES_INVALIDAS);
    }

    await userRepository.registerLoginAttempt({ email, ip, success: true });
    await userRepository.resetFailedAttempts(user.id);

    return {
      accessToken: signAccessToken({ sub: user.id, role: user.role, buildingId: user.buildingId }),
      refreshToken: await issueRefreshToken(user.id),
      user: { id: user.id, email: user.email, role: user.role, building_id: user.buildingId },
    };
  },

  async refresh(rawToken) {
    const stored = await refreshTokenRepository.findByHash(hashToken(rawToken));
    if (!stored) throw unauthorized('Refresh token inválido');

    // Reutilización de un token ya revocado: señal clásica de robo. Se corta
    // toda la familia, no solo este token. Excepción: una carrera legítima (dos
    // pestañas con el mismo token, o un cliente que no recibió la respuesta y
    // reintenta) llega poco después de la rotación y con su sucesor aún vigente.
    if (stored.revokedAt && !(await enGracia(stored))) {
      await refreshTokenRepository.revokeFamily(stored.familyId);
      throw unauthorized('Refresh token reutilizado; sesión revocada');
    }

    if (stored.expiresAt < new Date()) throw unauthorized('Refresh token expirado');

    const user = await userRepository.findById(stored.userId);
    if (!user || !user.isActive) throw unauthorized('Usuario inactivo');

    // Revocación condicional: si otra petición con este mismo token ganó la carrera
    // entre findByHash y aquí, es el mismo caso de gracia y se emite igualmente un par
    // nuevo en la misma familia.
    if (!stored.revokedAt) await refreshTokenRepository.revokeIfActive(stored.id);

    return {
      accessToken: signAccessToken({ sub: user.id, role: user.role, buildingId: user.buildingId }),
      refreshToken: await issueRefreshToken(user.id, stored.familyId),
    };
  },

  async logout(rawToken) {
    const stored = await refreshTokenRepository.findByHash(hashToken(rawToken));
    if (stored && !stored.revokedAt) await refreshTokenRepository.revoke(stored.id);
  },
};
