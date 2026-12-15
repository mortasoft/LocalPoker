import { Router } from 'express';
import { listUsers, resetUserPassword } from '../controllers/adminController';
import { adminMiddleware } from '../middlewares/adminMiddleware';
import { createRateLimiter } from '../middlewares/rateLimitMiddleware';

const router = Router();

const adminRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 10,
  message: 'Demasiadas solicitudes de administración. Intenta en un minuto.',
});

router.use(adminRateLimiter, adminMiddleware);
router.get('/users', listUsers);
router.post('/users/reset-password', resetUserPassword);

export default router;
