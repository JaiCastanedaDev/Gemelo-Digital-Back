import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { userRepository } from '../repositories/user.repository.js';
import { refreshTokenRepository } from '../repositories/refreshToken.repository.js';
import { signAccessToken } from '../utils/jwt.js';
import { hashToken, randomToken } from '../utils/hash.js';
import { unauthorized, tooManyRequests } from '../utils/errors.js';
import { LOGIN_MAX_ATTEMPTS, LOGIN_LOCK_MS, REFRESH_TOKEN_TTL_DAYS } from '../config/constants.js';

const CREDENCIALES_INVALIDAS = 'Credenciales inválidas';

async function issueRefreshToken(userId, familyId = crypto.randomUUID()) {
  const raw = randomToken();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  await refreshTokenRepository.create({ userId, tokenHash: hashToken(raw), familyId, expiresAt });
  return raw;
}

export const authService = {
  async login({ email, password, ip }) {
    const user = await userRepository.findByEmail(email);

    // Mensaje idéntico exista o no el usuario: evita enumerar cuentas (RS-B06).
    if (!user || !user.isActive) {
      await userRepository.registerLoginAttempt({ email, ip, success: false });
      throw unauthorized(CREDENCIALES_INVALIDAS);
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await userRepository.registerLoginAttempt({ email, ip, success: false });
      const retryAfter = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000);
      throw tooManyRequests('Cuenta bloqueada temporalmente por intentos fallidos', {
        retry_after: retryAfter,
      });
    }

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
    // toda la familia, no solo este token.
    if (stored.revokedAt) {
      await refreshTokenRepository.revokeFamily(stored.familyId);
      throw unauthorized('Refresh token reutilizado; sesión revocada');
    }

    if (stored.expiresAt < new Date()) throw unauthorized('Refresh token expirado');

    const user = await userRepository.findById(stored.userId);
    if (!user || !user.isActive) throw unauthorized('Usuario inactivo');

    await refreshTokenRepository.revoke(stored.id);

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
