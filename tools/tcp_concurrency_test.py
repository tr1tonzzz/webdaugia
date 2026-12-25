#!/usr/bin/env python3
"""Measure simultaneous framed TCP clients against an isolated C server."""
import argparse
import asyncio
import collections
import http.client
import json
import os
from pathlib import Path
import platform
import socket
import statistics
import struct
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def stats(values):
    if not values:
        return {"samples": 0}
    ordered = sorted(values)
    return {"samples": len(values), "mean_ms": round(statistics.mean(values), 3),
            "p95_ms": round(ordered[(95 * len(values) + 99) // 100 - 1], 3),
            "max_ms": round(ordered[-1], 3)}


async def run_level(port, count, rounds, timeout):
    frame = json.dumps({"action": "rooms"}).encode()
    packet = struct.pack("!I", len(frame)) + frame
    peers = {}
    failures = collections.Counter()
    failed_clients = set()
    samples = []

    def fail(index, stage, exc):
        failed_clients.add(index)
        failures[f"{stage}:{type(exc).__name__}"] += 1

    async def connect(index):
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection("127.0.0.1", port), timeout)
            peers[index] = reader, writer
        except (OSError, TimeoutError) as exc:
            fail(index, "connect", exc)

    async def request(index, reader, writer):
        try:
            start = time.perf_counter()
            writer.write(packet)
            await asyncio.wait_for(writer.drain(), timeout)
            header = await asyncio.wait_for(reader.readexactly(4), timeout)
            size = struct.unpack("!I", header)[0]
            if not 0 < size <= 1024 * 1024:
                raise ValueError("invalid frame size")
            body = await asyncio.wait_for(reader.readexactly(size), timeout)
            if not json.loads(body).get("ok"):
                raise ValueError("server rejected rooms")
            samples.append((time.perf_counter() - start) * 1000)
            return True
        except (OSError, EOFError, asyncio.IncompleteReadError, TimeoutError, ValueError) as exc:
            fail(index, "request", exc)
            return False

    try:
        # Keep every successful connection open throughout all rounds.
        await asyncio.gather(*(connect(i) for i in range(count)))
        connected = len(peers)
        for _ in range(rounds):
            indices = [i for i in peers if i not in failed_clients]
            await asyncio.gather(*(request(i, *peers[i]) for i in indices))
        return {"clients_requested": count, "tcp_handshakes": connected,
                "clients_succeeded_all_rounds": count - len(failed_clients),
                "failed_clients": len(failed_clients), "errors": dict(failures),
                "latency": stats(samples), "pass_no_errors": not failed_clients}
    finally:
        for _, writer in peers.values():
            writer.close()
        await asyncio.gather(*(writer.wait_closed() for _, writer in peers.values()),
                             return_exceptions=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--clients", type=int, nargs="+", default=[30, 100, 200, 256, 257, 300])
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--timeout", type=float, default=5)
    parser.add_argument("--output", type=Path, default=ROOT / "docs/tcp-concurrency-results.json")
    args = parser.parse_args()
    if min(args.clients) < 1 or max(args.clients) > 1024 or args.rounds < 1 or args.timeout <= 0:
        parser.error("clients must be 1..1024, rounds >=1, timeout >0")
    subprocess.run(["make", "-C", str(ROOT / "server")], check=True)
    http_port, tcp_port = free_port(), free_port()
    while tcp_port == http_port:
        tcp_port = free_port()
    report = {"timestamp_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
              "environment": platform.platform(), "transport": "framed TCP over loopback",
              "workload": {"action": "rooms", "rounds": args.rounds,
                           "timeout_seconds": args.timeout,
                           "method": "Open all sockets, retain them, send one request per client concurrently per round"},
              "results": []}
    with tempfile.TemporaryDirectory(prefix="auction-tcp-load-") as tmp:
        with open(Path(tmp) / "server.log", "w+") as log:
            process = subprocess.Popen([str(ROOT / "server/auction-server"), str(http_port),
                str(tcp_port), str(Path(tmp) / "test.db")], stdout=log, stderr=log,
                env={**os.environ, "AUCTION_BIND": "127.0.0.1",
                     "AUCTION_ADMIN_USERNAME": "load_admin", "AUCTION_ADMIN_PASSWORD": "LoadTest12345"})
            try:
                for _ in range(200):
                    if process.poll() is not None:
                        log.seek(0)
                        raise RuntimeError(log.read())
                    conn = http.client.HTTPConnection("127.0.0.1", http_port, timeout=1)
                    try:
                        conn.request("GET", "/api/health")
                        if conn.getresponse().status == 200:
                            break
                    except OSError:
                        time.sleep(.03)
                    finally:
                        conn.close()
                else:
                    raise RuntimeError("Server startup timed out")
                for count in args.clients:
                    result = asyncio.run(run_level(tcp_port, count, args.rounds, args.timeout))
                    report["results"].append(result)
                    print(json.dumps(result), flush=True)
                    time.sleep(.3)
            finally:
                process.terminate()
                process.wait(timeout=5)
    report["highest_passing_tested_clients"] = max(
        (r["clients_requested"] for r in report["results"] if r["pass_no_errors"]), default=0)
    report["scope"] = "Short localhost read-only burst test; excludes authentication, writes, SSE, proxy and Internet. TCP handshake alone does not establish application capacity."
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(f"Saved {args.output}")


if __name__ == "__main__":
    main()
