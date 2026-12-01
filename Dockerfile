FROM debian:bookworm-slim AS backend
RUN apt-get update && apt-get install -y --no-install-recommends build-essential libsqlite3-dev libssl-dev && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY server/ .
RUN make
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libsqlite3-0 libssl3 ca-certificates && rm -rf /var/lib/apt/lists/* && useradd -m auction && mkdir /data && chown auction:auction /data
COPY --from=backend /build/auction-server /usr/local/bin/auction-server
ENV AUCTION_BIND=0.0.0.0
USER auction
WORKDIR /data
EXPOSE 8080 9090
CMD ["auction-server","8080","9090","/data/auction.db"]
