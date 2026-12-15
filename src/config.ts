import 'dotenv/config';

export function parseCorsOrigin(raw?: string): string | string[] {
  if (!raw || raw.trim() === '' || raw.trim() === '*') {
    return '*';
  }
  const origins = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    return '*';
  }
  return origins.length === 1 ? origins[0] : origins;
}

const nodeEnv = process.env.NODE_ENV || 'development';
let jwtSecret = process.env.JWT_SECRET?.trim() || '';

if (!jwtSecret) {
  if (nodeEnv === 'production') {
    throw new Error('JWT_SECRET debe estar definido en producción.');
  }
  jwtSecret = 'dev-only-mortapoker-secret';
  if (nodeEnv !== 'test') {
    console.warn(
      '⚠️ JWT_SECRET no está definido; usando secreto de desarrollo temporal.'
    );
  }
}

export const config = {
  port: Number(process.env.PORT) || 5090,
  nodeEnv,
  jwtSecret,
  corsOrigin: parseCorsOrigin(process.env.CORS_ORIGIN),
  databaseUrl: process.env.DATABASE_URL || 'file:./dev.db',
  trustProxy: process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1',
  adminPassword: process.env.ADMIN_PASSWORD?.trim() || '',
};
