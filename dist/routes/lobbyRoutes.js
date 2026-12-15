"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const lobbyController_1 = require("../controllers/lobbyController");
const authMiddleware_1 = require("../middlewares/authMiddleware");
const rateLimitMiddleware_1 = require("../middlewares/rateLimitMiddleware");
const router = (0, express_1.Router)();
const createLobbyLimiter = (0, rateLimitMiddleware_1.createRateLimiter)({
    windowMs: 60_000,
    max: 15,
    message: 'Demasiadas salas creadas en poco tiempo. Espera un momento.',
});
router.get('/', authMiddleware_1.authMiddleware, lobbyController_1.listLobbies);
router.post('/', authMiddleware_1.authMiddleware, createLobbyLimiter, lobbyController_1.createLobby);
exports.default = router;
