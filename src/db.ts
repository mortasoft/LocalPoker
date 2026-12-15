import { config } from './config';
import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

const adapter = new PrismaBetterSqlite3({
  url: config.databaseUrl,
});

export const prisma = new PrismaClient({ adapter });
