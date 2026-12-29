#!/bin/bash
set -Eeuo pipefail

DATA_DIR="${AUCTION_DATA_DIR:-/data}"
PORT="${PORT:-8080}"
mkdir -p "$DATA_DIR"

# The migration file is copied into the persistent volume before a restart.
if [[ -f "$DATA_DIR/auction.db.import" ]]; then
    if [[ -f "$DATA_DIR/auction.db" ]]; then
        mv "$DATA_DIR/auction.db" "$DATA_DIR/auction.db.pre-import.$(date +%s)"
    fi
    mv "$DATA_DIR/auction.db.import" "$DATA_DIR/auction.db"
fi

chown -R auction:auction "$DATA_DIR"
export PORT
envsubst '${PORT}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf
nginx -t

runuser -u auction -- env AUCTION_BIND=127.0.0.1 /usr/local/bin/auction-server 8081 9090 "$DATA_DIR/auction.db" &
backend_pid=$!
runuser -u auction -- env AUCTION_TCP_HOST=127.0.0.1 AUCTION_TCP_PORT=9090 AUCTION_BRIDGE_PORT=8082 node /usr/local/lib/auction/tcp-ws-bridge.js &
bridge_pid=$!
nginx -g 'daemon off;' &
nginx_pid=$!

shutdown() {
    kill -TERM "$nginx_pid" "$bridge_pid" "$backend_pid" 2>/dev/null || true
    wait "$nginx_pid" "$bridge_pid" "$backend_pid" 2>/dev/null || true
}
trap shutdown SIGTERM SIGINT

set +e
wait -n "$backend_pid" "$bridge_pid" "$nginx_pid"
status=$?
set -e
shutdown
exit "$status"
