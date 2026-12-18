#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# SIAP APP - Backup Harian Database PostgreSQL (VPS Production)
# Jalankan manual: bash infra/backup.sh
# Cron harian (02:00 WIB): 0 2 * * * /opt/siap-app/infra/backup.sh
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/.env.production"
BACKUP_DIR="$SCRIPT_DIR/backups"

if [ -f "$ENV_FILE" ]; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

PG_USER="${POSTGRES_USER:-siap_user}"
PG_DB="${POSTGRES_DB:-siap_db}"
DATE="$(date +"%Y%m%d_%H%M%S")"
FILENAME="siap_db_backup_${DATE}.sql.gz"

mkdir -p "$BACKUP_DIR"

echo "[SIAP Backup] Memulai backup database ${PG_DB}..."
docker exec siap-postgres pg_dump -U "$PG_USER" "$PG_DB" | gzip > "$BACKUP_DIR/$FILENAME"

echo "[SIAP Backup] Berhasil disimpan: $BACKUP_DIR/$FILENAME"

# Hapus backup lebih dari 14 hari
find "$BACKUP_DIR" -type f -name "*.sql.gz" -mtime +14 -delete
echo "[SIAP Backup] Pembersihan backup > 14 hari selesai."
