#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/seed-public-demo.py --init
docker compose --env-file .local/public-demo/deploy.env -p auction-public-demo up --build -d --wait
python3 scripts/seed-public-demo.py
python3 scripts/seed-catalog.py --url http://127.0.0.1:15175 \
  --env-file .local/public-demo/deploy.env --state .local/public-demo/catalog.json --history --start-live
python3 scripts/seed-item-images.py --url http://127.0.0.1:15175 --env-file .local/public-demo/deploy.env
echo 'Cloudflare sẽ in URL HTTPS tạm thời. Ctrl+C để đóng đường dẫn công khai.'
cloudflared tunnel --no-autoupdate --protocol http2 --url http://127.0.0.1:15175
