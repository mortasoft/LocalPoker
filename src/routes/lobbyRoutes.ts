import { Router } from 'express';
import { listLobbies, createLobby } from '../controllers/lobbyController';
import { authMiddleware } from '../middlewares/authMiddleware';
import { createRateLimiter } from '../middlewares/rateLimitMiddleware';

const router = Router();

const createLobbyLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 15,
  message: 'Demasiadas salas creadas en poco tiempo. Espera un momento.',
});

router.get('/', authMiddleware as any, listLobbies);
router.post('/', authMiddleware as any, createLobbyLimiter, createLobby);

export default router;
