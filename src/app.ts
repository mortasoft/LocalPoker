import { config } from './config';
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/authRoutes';
import lobbyRoutes from './routes/lobbyRoutes';

const app = express();

app.use(cors({
  origin: config.corsOrigin, // En producción configurar CORS_ORIGIN
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

// REST Routes
app.use('/api/auth', authRoutes);
app.use('/api/lobbies', lobbyRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

export default app;
