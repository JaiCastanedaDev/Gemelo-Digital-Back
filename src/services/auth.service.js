import bcrypt from 'bcryptjs';
import { userRepository } from '../repositories/user.repository.js';
import { signAccessToken } from '../utils/jwt.js';
import { unauthorized, tooManyRequests } from '../utils/errors.js';
import { LOGIN_MAX_ATTEMPTS, LOGIN_LOCK_MS } from '../config/constants.js';

const CREDENCIALES_INVALIDAS = 'Credenciales inválidas';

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
      user: { id: user.id, email: user.email, role: user.role, building_id: user.buildingId },
    };
  },
};
