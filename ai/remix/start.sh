#!/bin/sh
# Chạy Remix nền, tối đa 2 nhân và 3 GB. Tắt: systemctl --user stop remix-web
# Cần REMIX_DATA_DIR; REMIX_PYTHON là Python đã cài remix/requirements.txt
set -eu
cd "$(dirname "$0")/.."
exec systemd-run --user --collect --unit=remix-web --working-directory="$PWD" \
  -p CPUQuota=200% -p MemoryMax=3G -p MemorySwapMax=0 -p Nice=10 \
  -E REMIX_DATA_DIR="$(realpath "$REMIX_DATA_DIR")" -E REMIX_PORT="${REMIX_PORT:-8791}" \
  -E OMP_NUM_THREADS=2 -E MALLOC_ARENA_MAX=2 -E MALLOC_MMAP_THRESHOLD_=131072 \
  -E MALLOC_TRIM_THRESHOLD_=131072 -E HF_HUB_DISABLE_TELEMETRY=1 \
  "${REMIX_PYTHON:-python3}" -B -m remix.server
