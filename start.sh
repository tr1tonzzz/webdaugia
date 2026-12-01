#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ "${1:-}" != "" && "${1:-}" != "--demo" ]]; then
  echo 'Cách dùng: ./start.sh [--demo]'; exit 1
fi
if [[ "${1:-}" == "--demo" ]]; then
  export AUCTION_ADMIN_USERNAME="${AUCTION_ADMIN_USERNAME:-admin}"
  export AUCTION_ADMIN_PASSWORD="${AUCTION_ADMIN_PASSWORD:-Demo@12345}"
fi
make -C server
if [[ ! -d frontend/node_modules ]]; then npm --prefix frontend ci; fi
./server/auction-server &
server_pid=$!
frontend_pid=''
cleanup() {
  kill "$server_pid" 2>/dev/null || true
  if [[ -n "$frontend_pid" ]]; then kill "$frontend_pid" 2>/dev/null || true; fi
  wait 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM
# Readiness uses the actual server health endpoint, not a fixed startup delay.
python3 - <<'PY'
import http.client, time
for _ in range(100):
    try:
        c=http.client.HTTPConnection('127.0.0.1',8080,timeout=1)
        c.request('GET','/api/health')
        assert c.getresponse().status==200
        c.close()
        break
    except OSError:
        time.sleep(.05)
else:
    raise SystemExit('Không kết nối được server C cổng 8080')
PY
# Ensure the launched process owns the service; never seed an existing unrelated server.
kill -0 "$server_pid"
if [[ "${1:-}" == "--demo" ]]; then python3 server/seed_demo.py; fi
node frontend/node_modules/vite/bin/vite.js --host 0.0.0.0 --port 5174 --strictPort --config frontend/vite.config.ts frontend &
frontend_pid=$!
echo 'Đấu giá: http://localhost:5174 | Ctrl+C để dừng cả hai server.'
# Return when either component exits instead of leaving an orphaned companion process.
while kill -0 "$server_pid" 2>/dev/null && kill -0 "$frontend_pid" 2>/dev/null; do sleep 1; done
exit 1
