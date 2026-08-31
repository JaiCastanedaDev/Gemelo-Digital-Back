import { authService } from '../services/auth.service.js';
import { loginSchema, refreshSchema } from '../validators/auth.validators.js';
import { ACCESS_TOKEN_TTL_SECONDS } from '../config/constants.js';

export const authController = {
  async login(req, res) {
    const { email, password } = loginSchema.parse(req.body);
    const { accessToken, refreshToken, user } = await authService.login({ email, password, ip: req.ip });
    res.json({
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      user,
    });
  },

  async refresh(req, res) {
    const { refresh_token: rawToken } = refreshSchema.parse(req.body);
    const { accessToken, refreshToken } = await authService.refresh(rawToken);
    res.json({
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
    });
  },

  async logout(req, res) {
    const { refresh_token: rawToken } = refreshSchema.parse(req.body);
    await authService.logout(rawToken);
    req.audit = { action: 'auth.logout', entityType: 'User', entityId: req.user?.id };
    res.status(204).send();
  },
};
