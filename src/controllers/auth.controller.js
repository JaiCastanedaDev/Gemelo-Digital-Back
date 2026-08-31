import { authService } from '../services/auth.service.js';
import { loginSchema } from '../validators/auth.validators.js';
import { ACCESS_TOKEN_TTL_SECONDS } from '../config/constants.js';

export const authController = {
  async login(req, res) {
    const { email, password } = loginSchema.parse(req.body);
    const { accessToken, user } = await authService.login({ email, password, ip: req.ip });
    res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      user,
    });
  },
};
