# SIAP Web Admin + Nginx Reverse Proxy (Production)
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Gunakan proxy same-origin Nginx (/api dan /socket.io) secara default di produksi
ARG VITE_API_URL=/api
ARG VITE_SOCKET_URL=
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_SOCKET_URL=$VITE_SOCKET_URL

RUN npm run build

# ─── Production Nginx stage ────────────────────────────────────────────────────
FROM nginx:alpine AS production

COPY --from=builder /app/dist /usr/share/nginx/html
RUN mkdir -p /usr/share/nginx/releases

EXPOSE 80 443

CMD ["nginx", "-g", "daemon off;"]
