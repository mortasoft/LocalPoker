# Stage 1: Build the application (backend + React/Phaser client)
FROM node:22-slim AS builder
WORKDIR /usr/src/app

# Instalar dependencias necesarias para compilar módulos nativos de C++
RUN apt-get update && apt-get install -y \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci

COPY client/package*.json ./client/
RUN npm --prefix client ci

# Copiar configuración y código fuente
COPY tsconfig.json ./
COPY prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src
COPY client ./client

# Generar cliente Prisma, compilar backend + client/dist y limpiar devDependencies
RUN npx prisma generate
RUN npm run build
RUN npm prune --omit=dev
RUN ./node_modules/.bin/prisma generate

# Stage 2: Production runner
FROM node:22-slim
WORKDIR /usr/src/app

# Instalar openssl para evitar warnings y fallos de Prisma Engine en tiempo de ejecución
RUN apt-get update && apt-get install -y \
    openssl \
    && rm -rf /var/lib/apt/lists/*

# Copiar artefactos construidos y dependencias de producción desde el constructor
COPY --from=builder /usr/src/app/package*.json ./
COPY --from=builder /usr/src/app/node_modules ./node_modules
COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/client/dist ./client/dist
COPY --from=builder /usr/src/app/prisma ./prisma
COPY --from=builder /usr/src/app/prisma.config.ts ./

EXPOSE 5090

ENV NODE_ENV=production
ENV PORT=5090
ENV DATABASE_URL="file:/usr/src/app/data/poker.db"

# Crear directorio de datos con permisos para usuario no-root
RUN mkdir -p /usr/src/app/data && chown -R node:node /usr/src/app

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5090/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Ejecutar las migraciones pendientes en el arranque y levantar el servidor
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/server.js"]
