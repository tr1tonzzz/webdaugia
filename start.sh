#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if (( $# > 0 )); then
  echo 'Cách dùng: ./start.sh'
  exit 1
fi
make -C server
if [[ ! -d frontend/node_modules ]]; then npm --prefix frontend ci; fi
./server/auction-server &
server_pid=$!
bridge_pid=''
frontend_pid=''
cleanup() {
  kill "$server_pid" 2>/dev/null || true
  if [[ -n "$bridge_pid" ]]; then kill "$bridge_pid" 2>/dev/null || true; fi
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
kill -0 "$server_pid"
AUCTION_TCP_HOST=127.0.0.1 AUCTION_TCP_PORT=9090 AUCTION_BRIDGE_PORT=8082 \
  node server/tcp-ws-bridge.js &
bridge_pid=$!
python3 - <<'PY'
import http.client, time
for _ in range(100):
    try:
        c=http.client.HTTPConnection('127.0.0.1',8082,timeout=1)
        c.request('GET','/')
        status=c.getresponse().status
        c.close()
        if status == 404:
            break
    except OSError:
        time.sleep(.05)
else:
    raise SystemExit('Không kết nối được WebSocket bridge cổng 8082')
PY
kill -0 "$bridge_pid"
node frontend/node_modules/vite/bin/vite.js --host 0.0.0.0 --port 5174 --strictPort --config frontend/vite.config.ts frontend &
frontend_pid=$!
echo 'Đấu giá: http://localhost:5174 | TCP: 127.0.0.1:9090 | WebSocket bridge: 127.0.0.1:8082 | Ctrl+C để dừng.'
# Return when either component exits instead of leaving an orphaned companion process.
while kill -0 "$server_pid" 2>/dev/null && kill -0 "$bridge_pid" 2>/dev/null && kill -0 "$frontend_pid" 2>/dev/null; do sleep 1; done
exit 1
