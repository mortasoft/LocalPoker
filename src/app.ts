import { config } from './config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/authRoutes';
import lobbyRoutes from './routes/lobbyRoutes';
import adminRoutes from './routes/adminRoutes';

const app = express();

if (config.trustProxy) {
  app.set('trust proxy', 1);
}

app.use(cors({
  origin: config.corsOrigin, // En producción configurar CORS_ORIGIN
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// REST Routes
app.use('/api/auth', authRoutes);
app.use('/api/lobbies', lobbyRoutes);
app.use('/api/admin', adminRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve built React + Phaser client in production when client/dist exists
const clientDistDir = path.resolve(__dirname, '../client/dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.use((req, res, next) => {
    if (
      req.method === 'GET' &&
      !req.path.startsWith('/api') &&
      !req.path.startsWith('/socket.io') &&
      req.path !== '/health'
    ) {
      res.sendFile(path.join(clientDistDir, 'index.html'));
      return;
    }
    next();
  });
}

export default app;
