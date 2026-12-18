#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# SIAP APP - Initial Ubuntu 22.04 / 24.04 VPS Setup Script
# Jalankan sekali saat VPS baru dibeli (sebagai root / sudo):
#   sudo bash infra/setup-vps.sh
# ==============================================================================

echo "=== [1/5] Update paket & set zona waktu Asia/Jakarta ==="
apt-get update -y
apt-get install -y ca-certificates curl gnupg git ufw htop
timedatectl set-timezone Asia/Jakarta || true

echo "=== [2/5] Pasang Swap 2GB (jika belum ada) ==="
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "[OK] Swap 2GB aktif."
else
  echo "[SKIP] Swap sudah tersedia."
fi

echo "=== [3/5] Instalasi Docker Engine & Docker Compose Plugin ==="
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
    tee /etc/apt/sources.list.d/docker.list > /dev/null
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
  echo "[OK] Docker terpasang."
else
  echo "[SKIP] Docker sudah terpasang: $(docker --version)"
fi

echo "=== [4/5] Konfigurasi Firewall UFW (SSH 22, HTTP 80, HTTPS 443) ==="
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
ufw status

echo "=== [5/5] Selesai! ==="
echo "Langkah berikutnya:"
echo "  1. Siapkan env : cp infra/.env.production.example infra/.env.production && nano infra/.env.production"
echo "  2. Deploy SIAP : bash infra/deploy.sh"
