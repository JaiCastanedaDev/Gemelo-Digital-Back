import { Router } from 'express';
import { authController } from '../controllers/auth.controller.js';
import { loginRateLimiter } from '../middlewares/rateLimit.js';

const router = Router();

router.post('/login', loginRateLimiter, authController.login);
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);

export default router;
