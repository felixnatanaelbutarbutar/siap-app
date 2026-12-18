#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# SIAP APP - One-Command VPS Production Deploy / Update
# Jalankan dari root repositori di VPS:
#   bash infra/deploy.sh
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INFRA_DIR="$ROOT_DIR/infra"
ENV_FILE="$INFRA_DIR/.env.production"

cd "$ROOT_DIR"

if [ ! -f "$ENV_FILE" ]; then
  echo "[ERROR] File infra/.env.production belum ditemukan!"
  echo "Salin template terlebih dahulu:"
  echo "  cp infra/.env.production.example infra/.env.production"
  echo "  nano infra/.env.production"
  exit 1
fi

echo "=== [1/4] Menarik pembaruan kode terbaru (jika git repo) ==="
if [ -d "$ROOT_DIR/.git" ]; then
  git pull --ff-only || echo "[INFO] Lewati git pull (ada perubahan lokal atau belum set remote)."
fi

echo "=== [2/4] Memastikan folder releases tersedia untuk file APK ==="
mkdir -p "$ROOT_DIR/releases"

echo "=== [3/4] Build & jalankan seluruh container produksi ==="
docker compose \
  --env-file "$ENV_FILE" \
  -f "$INFRA_DIR/docker-compose.prod.yml" \
  up -d --build --remove-orphans

echo "=== [4/4] Memeriksa kesehatan layanan ==="
sleep 5
docker compose \
  --env-file "$ENV_FILE" \
  -f "$INFRA_DIR/docker-compose.prod.yml" \
  ps

echo ""
if curl -fsS http://127.0.0.1/health >/dev/null 2>&1; then
  echo "[OK] SIAP Backend & Nginx aktif dan sehat!"
else
  echo "[PERINGATAN] Endpoint /health belum merespons, cek log:"
  echo "  docker logs siap-backend --tail 50"
fi
echo ""
echo "Tautan Akses:"
echo "  - Web Admin   : http://<IP_VPS_ATAU_DOMAIN>/"
echo "  - API Health  : http://<IP_VPS_ATAU_DOMAIN>/health"
echo "  - Unduh APK   : http://<IP_VPS_ATAU_DOMAIN>/download/siap.apk"
echo ""
echo "Tips seed 1 akun admin awal (cukup sekali pada VPS kosong):"
echo "  docker exec -it siap-backend node prisma/seed-prod.js"
