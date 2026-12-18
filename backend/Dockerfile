# SIAP Backend Dockerfile (Production)
FROM node:20-alpine AS builder

WORKDIR /app

# OpenSSL diperlukan oleh Prisma di Alpine Linux
RUN apk add --no-cache openssl tzdata

# Copy package files
COPY package*.json ./
RUN npm ci

# Copy source
COPY . .

# Generate Prisma client & build TypeScript
RUN npx prisma generate && npm run build

# ─── Production stage ──────────────────────────────────────────────────────────
FROM node:20-alpine AS production

WORKDIR /app

RUN apk add --no-cache openssl tzdata

# Install only production dependencies
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy built files & Prisma client
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma

# Copy prisma schema & migrations
COPY prisma ./prisma

# Create logs and releases directories
RUN mkdir -p /app/logs /app/releases && chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1

# Run migrations then start server
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
