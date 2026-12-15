"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
const config_1 = require("./config");
const client_1 = require("@prisma/client");
const adapter_better_sqlite3_1 = require("@prisma/adapter-better-sqlite3");
const adapter = new adapter_better_sqlite3_1.PrismaBetterSqlite3({
    url: config_1.config.databaseUrl,
});
exports.prisma = new client_1.PrismaClient({ adapter });
