#!/usr/bin/env python3
"""Reproducible localhost load test. Always uses a temporary DB and fresh server ports."""
import argparse
import concurrent.futures
import http.client
import json
import os
from pathlib import Path
import platform
import socket
import statistics
import subprocess
import sys
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


def api(port, action, token='', **params):
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
    try:
        conn.request('POST', '/api/action', json.dumps(dict(action=action, token=token, **params)))
        response = conn.getresponse()
        result = json.loads(response.read())
        if response.status != 200 or not result['ok']:
            raise RuntimeError(result)
        return result['data']
    finally:
        conn.close()


def summary(values):
    ordered = sorted(values)
    return dict(samples=len(values), mean_ms=round(statistics.mean(values), 3),
                p95_ms=round(ordered[max(0, (95*len(values)+99)//100-1)], 3),
                max_ms=round(max(values), 3)) if values else dict(samples=0)


def sse(port, token):
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
    conn.request('GET', '/api/events?token='+token)
    response = conn.getresponse()
    if response.status != 200:
        conn.close()
        raise RuntimeError('SSE rejected: '+str(response.status))
    while response.readline().strip():
        pass
    # HTTPResponse owns the socket after getresponse; set its timeout for readers.
    response.fp.raw._sock.settimeout(.2)
    return conn, response


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--users', nargs='+', type=int, default=[10,30,60,100,120,128,129])
    parser.add_argument('--rounds', type=int, default=30)
    parser.add_argument('--rate', type=float, default=3, help='snapshot requests per user per second')
    parser.add_argument('--output', type=Path, default=ROOT/'docs/load-test-results.json')
    args = parser.parse_args()
    if min(args.users) < 1 or max(args.users) > 255 or args.rounds < 3 or args.rate <= 0:
        parser.error('users: 1..255; rounds >=3; rate >0')
    subprocess.run(['make','-C',str(ROOT/'server')],check=True)
    http_port, tcp_port = free_port(), free_port()
    report = dict(timestamp=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),
                  environment=dict(os=platform.platform(), cpu=platform.processor(), cpus=os.cpu_count(),
                                   python=sys.version.split()[0],
                                   host='127.0.0.1; load generator and C server on same machine',
                                   compiler=subprocess.check_output(['cc','--version'],text=True).splitlines()[0]),
                  workload=dict(rounds=args.rounds, requests_per_user_second=args.rate,
                                actions=['rooms','me','room'], fixture_users=max(args.users)+1, fixture_rooms=1, fixture_items=1, persistent_sse_per_user=1,
                                transient_http_per_user=1, startup_auth_excluded=True,
                                auth_note='Accounts and tokens prepared through real API before timed phase; login throughput is not measured.',
                                latency='perf_counter from HTTP request send to full JSON response; SSE latency from bid send to complete refresh event, before UI debounce/refetch',
                                capacity_probe='Each user holds one SSE plus one incomplete HTTP request for 0.25s before completion; verifies all 2*N sockets remain usable.'),
                  results=[])
    with tempfile.TemporaryDirectory(prefix='auction-load-') as tmp:
        with open(Path(tmp)/'server.log','w+') as log:
            proc = subprocess.Popen([str(ROOT/'server/auction-server'),str(http_port),str(tcp_port),str(Path(tmp)/'load.db')],
                 stdout=log,stderr=log,env={**os.environ,'AUCTION_ADMIN_USERNAME':'load_admin','AUCTION_ADMIN_PASSWORD':'Load@123456'})
            try:
                for _ in range(100):
                    if proc.poll() is not None:
                        log.seek(0);raise RuntimeError(log.read())
                    try:
                        admin = api(http_port,'login',username='load_admin',password='Load@123456')['token']
                        break
                    except OSError:
                        time.sleep(.03)
                else: raise RuntimeError('Server startup timed out')
                health=http.client.HTTPConnection('127.0.0.1',http_port,timeout=5)
                health.request('GET','/api/health')
                report['environment']['server_sqlite']=json.loads(health.getresponse().read())['sqlite_version']
                health.close()
                if sys.platform=='darwin':
                    report['environment']['cpu_model']=subprocess.check_output(['sysctl','-n','machdep.cpu.brand_string'],text=True).strip()
                    report['environment']['memory_bytes']=int(subprocess.check_output(['sysctl','-n','hw.memsize'],text=True))
                room = api(http_port,'create_room',admin,name='Load test')['id']
                item = api(http_port,'create_item',admin,room_id=room,name='Load item',start_price=10000,
                           buy_now=1000000000000,duration=86400)['id']
                api(http_port,'start_room',admin,room_id=room)
                tokens = []
                for i in range(max(args.users)):
                    api(http_port,'register',username=f'load_{i}',password='Load@123456',display_name=f'User {i}',spending_limit=1000000000000)
                    token=api(http_port,'login',username=f'load_{i}',password='Load@123456')['token']
                    api(http_port,'join',token,room_id=room)
                    tokens.append(token)
                price = 10000
                for users in args.users:
                    streams=[]; probes=[]; probe_errors=0
                    try:
                        for token in tokens[:users]:
                            streams.append(sse(http_port,token))
                        # Hold all HTTP sockets open concurrently, rather than assuming N users = N sockets.
                        for token in tokens[:users]:
                            sock=socket.create_connection(('127.0.0.1',http_port),timeout=2)
                            body=json.dumps(dict(action='me',token=token)).encode()
                            header=f'POST /api/action HTTP/1.1\r\nHost: localhost\r\nContent-Length: {len(body)}\r\n\r\n'.encode()
                            sock.sendall(header+body[:1])
                            probes.append((sock,body[1:]))
                        time.sleep(.25)
                        for sock, tail in probes:
                            try:
                                sock.sendall(tail)
                                raw=b''
                                while True:
                                    data=sock.recv(65536)
                                    if not data: break
                                    raw+=data
                                if not json.loads(raw.split(b'\r\n\r\n',1)[1])['ok']: probe_errors+=1
                            except (OSError,ValueError,IndexError):
                                probe_errors+=1
                            finally:
                                sock.close()
                        probes=[]
                        samples=[];errors=[]
                        start=time.perf_counter()+.1
                        def worker(index):
                            times=[];failed=[]
                            for turn in range(args.rounds):
                                delay=start+turn/args.rate-time.perf_counter()
                                if delay>0: time.sleep(delay)
                                before=time.perf_counter()
                                try:
                                    action=('rooms','me','room')[turn%3]
                                    api(http_port,action,tokens[index],**({'room_id':room} if action=='room' else {}))
                                    times.append((time.perf_counter()-before)*1000)
                                except Exception as exc:
                                    failed.append(type(exc).__name__)
                            return times,failed
                        with concurrent.futures.ThreadPoolExecutor(max_workers=users) as pool:
                            for times,failed in pool.map(worker,range(users)):
                                samples.extend(times);errors.extend(failed)
                        elapsed=time.perf_counter()-start
                        # Isolate SSE event delivery from snapshot refetch latency. No UI involved.
                        refresh_times=[]; reader_errors=[]
                        before=time.perf_counter()
                        def read_event(index):
                            try:
                                response=streams[index][1]
                                response.fp.raw._sock.settimeout(3)
                                event=False
                                while True:
                                    line=response.readline()
                                    if not line: raise EOFError('SSE closed')
                                    if line.startswith(b'event: refresh'): event=True
                                    if event and line in (b'\n',b'\r\n'):
                                        return (time.perf_counter()-before)*1000
                            except Exception as exc:
                                return type(exc).__name__
                        # Start readers before the bid and exclude thread setup from timing.
                        gate=threading.Barrier(users+1)
                        def listen(index):
                            gate.wait();return read_event(index)
                        with concurrent.futures.ThreadPoolExecutor(max_workers=users) as pool:
                            futures=[pool.submit(listen,i) for i in range(users)]
                            before=time.perf_counter()
                            gate.wait()
                            price+=10000
                            api(http_port,'bid',tokens[0],item_id=item,amount=price)
                            for future in futures:
                                value=future.result()
                                if isinstance(value,float): refresh_times.append(value)
                                else: reader_errors.append(value)
                        result=dict(users=users, peak_socket_demand=users*2,
                                    capacity_probe_errors=probe_errors, request_errors=len(errors),
                                    requests=summary(samples), actual_requests_per_second=round((len(samples)+len(errors))/elapsed,2),
                                    sse_refresh=summary(refresh_times), sse_errors=len(reader_errors),
                                    pass_no_errors=not (probe_errors or errors or reader_errors))
                        report['results'].append(result)
                        print(json.dumps(result,ensure_ascii=False),flush=True)
                    finally:
                        for sock,_ in probes: sock.close()
                        for conn,response in streams: response.close();conn.close()
                        # Let server observe the closed SSE before the next stage.
                        time.sleep(.1)
                passed=[r['users'] for r in report['results'] if r['pass_no_errors']]
                report['highest_passing_users']=max(passed,default=0)
                report['scope']='Highest passing tested level for this workload only; not an absolute capacity or production SLA. 256 sockets is a server configuration limit. SSE triggers additional GUI requests; login KDF, large histories, proxy, network and longer runs can lower capacity.'
            finally:
                proc.terminate();proc.wait(timeout=5)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print('Saved '+str(args.output),flush=True)


if __name__=='__main__':
    main()
