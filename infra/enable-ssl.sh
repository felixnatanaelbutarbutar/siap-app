#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# SIAP APP - Aktifkan HTTPS SSL (Let's Encrypt) untuk puterapersadajaya.co.id
# Jalankan setelah DNS A record puterapersadajaya.co.id -> 43.133.136.49 aktif:
#   sudo bash infra/enable-ssl.sh puterapersadajaya.co.id admin@puterapersadajaya.co.id
# ==============================================================================

DOMAIN="${1:-puterapersadajaya.co.id}"
EMAIL="${2:-admin@puterapersadajaya.co.id}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONF_FILE="$ROOT_DIR/infra/nginx/conf.d/default.conf"

echo "=== [1/4] Memastikan certbot terpasang ==="
if ! command -v certbot >/dev/null 2>&1; then
  apt-get update -y && apt-get install -y certbot
fi

echo "=== [2/4] Menerbitkan sertifikat SSL untuk ${DOMAIN} ==="
mkdir -p /var/lib/docker/volumes/infra_certbot_webroot/_data
certbot certonly --webroot \
  -w /var/lib/docker/volumes/infra_certbot_webroot/_data \
  -d "$DOMAIN" \
  --email "$EMAIL" \
  --agree-tos --non-interactive

echo "=== [3/4] Mengaktifkan konfigurasi HTTPS pada Nginx ==="
cat > "$CONF_FILE" <<EOF
server {
    listen 80;
    server_name ${DOMAIN} www.${DOMAIN} _;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location = /health {
        proxy_pass http://backend:3000/health;
        proxy_set_header Host \$host;
    }

    location / {
        return 301 https://${DOMAIN}\$request_uri;
    }
}

server {
    listen 443 ssl http2;
    server_name ${DOMAIN} www.${DOMAIN};

    ssl_certificate /etc/letsencrypt/live/${DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${DOMAIN}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location = /health {
        proxy_pass http://backend:3000/health;
        proxy_set_header Host \$host;
    }

    location = /download/siap.apk {
        alias /usr/share/nginx/releases/SIAP_Aplikasi_Mobile.apk;
        default_type application/vnd.android.package-archive;
        add_header Content-Disposition 'attachment; filename="SIAP_Aplikasi_Mobile.apk"';
        add_header Cache-Control "no-cache";
    }

    location /api/ {
        proxy_pass http://backend:3000/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
        proxy_read_timeout 60s;
    }

    location /socket.io/ {
        proxy_pass http://backend:3000/socket.io/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }

    location /storage/ {
        proxy_pass http://minio:9000/;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_buffering off;
    }

    location / {
        root /usr/share/nginx/html;
        index index.html index.htm;
        try_files \$uri \$uri/ /index.html;
    }
}
EOF

echo "=== [4/4] Reload Nginx & pasang auto-renew cron ==="
docker exec siap-nginx nginx -t
docker exec siap-nginx nginx -s reload
(crontab -l 2>/dev/null | grep -v "certbot renew"; echo "0 3 * * * certbot renew --quiet && docker exec siap-nginx nginx -s reload") | crontab -

echo "[OK] HTTPS aktif di https://${DOMAIN} !"
