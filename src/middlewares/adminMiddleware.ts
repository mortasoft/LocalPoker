import { createHash, timingSafeEqual } from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { config } from '../config';

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function adminMiddleware(req: Request, res: Response, next: NextFunction): void {
  const configured = process.env.ADMIN_PASSWORD?.trim() || config.adminPassword;
  if (!configured) {
    res.status(503).json({
      error: 'Endpoints de administración deshabilitados: configura ADMIN_PASSWORD en el entorno.',
    });
    return;
  }

  let provided = '';
  const headerSecret = req.headers['x-admin-password'];
  if (typeof headerSecret === 'string') {
    provided = headerSecret.trim();
  } else {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      provided = authHeader.slice(7).trim();
    }
  }

  if (!provided || !timingSafeEqual(sha256(provided), sha256(configured))) {
    res.status(401).json({ error: 'No autorizado.' });
    return;
  }

  next();
}
