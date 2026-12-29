FROM debian:bookworm-slim AS backend-build
RUN apt-get update && apt-get install -y --no-install-recommends build-essential libsqlite3-dev libssl-dev && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY server/ .
RUN make

FROM node:22-alpine AS frontend-build
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends nginx gettext-base util-linux nodejs ca-certificates libsqlite3-0 libssl3 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --create-home --home-dir /home/auction auction \
    && mkdir -p /data /etc/nginx/templates \
    && rm -f /etc/nginx/sites-enabled/default
COPY --from=backend-build /build/auction-server /usr/local/bin/auction-server
COPY server/tcp-ws-bridge.js /usr/local/lib/auction/tcp-ws-bridge.js
COPY --from=frontend-build /app/dist/ /usr/share/nginx/html/
COPY deploy/railway/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY scripts/railway-entrypoint.sh /usr/local/bin/railway-entrypoint
RUN chmod 0755 /usr/local/bin/railway-entrypoint && chown -R auction:auction /data
ENV AUCTION_DATA_DIR=/data PORT=8080
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/railway-entrypoint"]
