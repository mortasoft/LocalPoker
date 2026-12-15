"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("./config");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const authRoutes_1 = __importDefault(require("./routes/authRoutes"));
const lobbyRoutes_1 = __importDefault(require("./routes/lobbyRoutes"));
const adminRoutes_1 = __importDefault(require("./routes/adminRoutes"));
const app = (0, express_1.default)();
if (config_1.config.trustProxy) {
    app.set('trust proxy', 1);
}
app.use((0, cors_1.default)({
    origin: config_1.config.corsOrigin, // En producción configurar CORS_ORIGIN
}));
app.use(express_1.default.json());
app.use(express_1.default.urlencoded({ extended: true }));
// REST Routes
app.use('/api/auth', authRoutes_1.default);
app.use('/api/lobbies', lobbyRoutes_1.default);
app.use('/api/admin', adminRoutes_1.default);
// Health check endpoint
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});
// Serve built React + Phaser client in production when client/dist exists
const clientDistDir = node_path_1.default.resolve(__dirname, '../client/dist');
if (node_fs_1.default.existsSync(clientDistDir)) {
    app.use(express_1.default.static(clientDistDir));
    app.use((req, res, next) => {
        if (req.method === 'GET' &&
            !req.path.startsWith('/api') &&
            !req.path.startsWith('/socket.io') &&
            req.path !== '/health') {
            res.sendFile(node_path_1.default.join(clientDistDir, 'index.html'));
            return;
        }
        next();
    });
}
exports.default = app;
