import { Router } from 'express';
import { register, login, guestLogin, getMe } from '../controllers/authController';
import { authMiddleware } from '../middlewares/authMiddleware';
import { createRateLimiter } from '../middlewares/rateLimitMiddleware';

const router = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  message: 'Demasiados intentos de autenticación. Intenta de nuevo en un minuto.',
});

router.post('/register', authRateLimiter, register);
router.post('/login', authRateLimiter, login);
router.post('/guest', authRateLimiter, guestLogin);
router.get('/me', authMiddleware as any, getMe);

export default router;
