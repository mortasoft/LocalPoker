"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const authController_1 = require("../controllers/authController");
const authMiddleware_1 = require("../middlewares/authMiddleware");
const rateLimitMiddleware_1 = require("../middlewares/rateLimitMiddleware");
const router = (0, express_1.Router)();
const authRateLimiter = (0, rateLimitMiddleware_1.createRateLimiter)({
    windowMs: 60_000,
    max: 20,
    message: 'Demasiados intentos de autenticación. Intenta de nuevo en un minuto.',
});
router.post('/register', authRateLimiter, authController_1.register);
router.post('/login', authRateLimiter, authController_1.login);
router.post('/guest', authRateLimiter, authController_1.guestLogin);
router.get('/me', authMiddleware_1.authMiddleware, authController_1.getMe);
exports.default = router;
