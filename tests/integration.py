#!/usr/bin/env python3
"""End-to-end tests against the actual C sockets and an isolated SQLite database."""
import concurrent.futures
import http.client
import json
import os
from pathlib import Path
import socket
import sqlite3
import struct
import subprocess
import tempfile
import time
import unittest

ROOT = Path(__file__).resolve().parents[1]
SERVER = Path(os.environ.get('AUCTION_SERVER_BINARY', str(ROOT / 'server/auction-server')))


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def exact(s, n):
    out = b''
    while len(out) < n:
        data = s.recv(n - len(out))
        if not data:
            raise EOFError('connection closed mid-frame')
        out += data
    return out


def frame(payload):
    body = json.dumps(payload, ensure_ascii=False).encode()
    return struct.pack('!I', len(body)) + body


def receive(s):
    return json.loads(exact(s, struct.unpack('!I', exact(s, 4))[0]))


class Integration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run(['make', '-C', str(ROOT / 'server')], check=True)
        cls.temp = tempfile.TemporaryDirectory(prefix='auction-tests-')
        cls.db = str(Path(cls.temp.name) / 'test.db')
        cls.http, cls.tcp = free_port(), free_port()
        cls.log = open(Path(cls.temp.name) / 'server.log', 'w+')
        cls.start()

    @classmethod
    def start(cls):
        cls.proc = subprocess.Popen([str(SERVER), str(cls.http), str(cls.tcp), cls.db], stdout=cls.log, stderr=cls.log,
            env={**os.environ, 'AUCTION_ADMIN_USERNAME': 'test_admin', 'AUCTION_ADMIN_PASSWORD': 'Admin@12345'})
        for _ in range(400):
            if cls.proc.poll() is not None:
                cls.log.seek(0)
                raise RuntimeError(cls.log.read())
            try:
                conn = http.client.HTTPConnection('127.0.0.1', cls.http, timeout=1)
                conn.request('GET', '/api/health')
                assert conn.getresponse().status == 200
                conn.close()
                return
            except OSError:
                time.sleep(.03)
        cls.proc.terminate()
        cls.proc.wait(timeout=5)
        cls.log.seek(0)
        raise RuntimeError('server did not start: '+cls.log.read())

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait(timeout=5)
        cls.log.close()
        cls.temp.cleanup()

    def call(self, action, token='', ok=True, **params):
        conn = http.client.HTTPConnection('127.0.0.1', self.http, timeout=10)
        body = json.dumps(dict(action=action, token=token, **params), ensure_ascii=False).encode()
        conn.request('POST', '/api/action', body, {'Content-Type': 'application/json'})
        response = conn.getresponse()
        self.assertEqual(response.status, 200)
        result = json.loads(response.read())
        conn.close()
        self.assertEqual(result['ok'], ok, result)
        return result.get('data') if ok else result['error']

    def user(self, suffix):
        name = 'user_' + suffix
        self.call('register', username=name, display_name='Người dùng ' + suffix, password='Test@123456', spending_limit=20000000)
        data = self.call('login', username=name, password='Test@123456')
        return data['token'], data['user'][0]['id']

    def setup_room(self, suffix, private=False):
        data = self.call('login', username='test_admin', password='Admin@12345')
        token, uid = data['token'], data['user'][0]['id']
        self.call('leave', token)
        room = self.call('create_room', token, name='Phòng ' + suffix, description='Mô tả tiếng Việt', password='secret' if private else '')['id']
        self.call('join', token, room_id=room)
        return token, uid, room

    def item(self, token, room, **kw):
        args = dict(room_id=room, name='Máy ảnh X100', description='Tiếng Việt: đẹp, mới & nguyên hộp', category='Máy ảnh', start_price=100000, buy_now=500000, duration=120)
        args.update(kw)
        return self.call('create_item', token, **args)['id']

    def test_01_auth_and_permissions(self):
        self.call('register', ok=False, username='ab', display_name='X', password='12345678')
        self.call('register', ok=False, username='valid', display_name='X', password='short')
        a, uid, room = self.setup_room('acl', private=True)
        b, _ = self.user('outsider')
        self.call('register', ok=False, username='USER_OUTSIDER', display_name='Duplicate', password='12345678', spending_limit=1000000)
        self.call('login', ok=False, username='user_outsider', password='incorrect')
        self.call('room', b, ok=False, room_id=room)
        self.call('join', b, ok=False, room_id=room, password='wrong')
        self.call('join', b, room_id=room, password='secret')
        room2 = self.call('create_room', a, name='Other')['id']
        self.call('join', b, ok=False, room_id=room2)
        self.call('start_room', b, ok=False, room_id=room)
        self.call('leave', b)
        self.call('join', b, room_id=room2)
        self.call('create_item', 'badtoken', ok=False, room_id=room)
        self.call('create_item', a, ok=False, room_id=0)
        self.call('profile', a, display_name='Tên mới 🌿')
        self.assertEqual(self.call('me', a)[0]['display_name'], 'Tên mới 🌿')
        self.call('logout', a)
        self.call('me', a, ok=False)
        self.call('room', '', ok=False, room_id=room)

    def test_02_bid_buy_and_fifo(self):
        seller, _, room = self.setup_room('seller')
        buyer, uid = self.user('buyer')
        outsider, _ = self.user('unjoined')
        self.call('join', buyer, room_id=room)
        first = self.item(seller, room, duration=120)
        second = self.item(seller, room)
        third = self.item(seller, room)
        self.call('delete_item', buyer, ok=False, item_id=third)
        self.call('delete_item', seller, item_id=third)
        self.call('bid', buyer, ok=False, item_id=first, amount=110000)
        self.call('start_room', seller, room_id=room)
        self.call('delete_item', seller, ok=False, item_id=first)
        self.call('bid', seller, ok=False, item_id=first, amount=110000)
        self.call('bid', outsider, ok=False, item_id=first, amount=110000)
        self.call('bid', buyer, ok=False, item_id=first, amount=109999)
        self.call('bid', buyer, ok=False, item_id=first, amount=500000)
        # Last 30 seconds: real server validates and extends, not the frontend.
        with sqlite3.connect(self.db) as conn:
            conn.execute('UPDATE items SET ends_at=?,warned=0 WHERE id=?', (int(time.time())+5, first))
        time.sleep(1.1)
        events = self.call('room', buyer, room_id=room)['events']
        self.assertTrue(any(e['action']=='ENDING_SOON' for e in events))
        self.call('bid', buyer, item_id=first, amount=110000)
        data = self.call('room', buyer, room_id=room)
        live = next(i for i in data['items'] if i['id']==first)
        self.assertGreaterEqual(live['ends_at']-int(time.time()), 29)
        self.assertEqual(live['winner_id'], uid)
        self.call('buy_now', buyer, item_id=first)
        self.call('buy_now', buyer, ok=False, item_id=first)
        data = self.call('room', buyer, room_id=room)
        self.assertEqual([(i['id'],i['status']) for i in data['items']], [(first,'sold'),(second,'live')])
        self.assertEqual(data['items'][0]['current_price'],500000)
        self.assertEqual(next(i for i in self.call('history', buyer) if i['id'] == first)['winner_id'],uid)
        self.call('pause_room', seller, room_id=room)
        fourth = self.item(seller, room)
        self.call('buy_now', buyer, item_id=second)
        data = self.call('room', buyer, room_id=room)
        self.assertEqual(next(i['status'] for i in data['items'] if i['id']==fourth),'queued')

    def test_03_concurrent_bid_atomicity(self):
        seller, _, room = self.setup_room('concurrent')
        a, _ = self.user('racer_a')
        b, _ = self.user('racer_b')
        for t in (a,b): self.call('join', t, room_id=room)
        item = self.item(seller, room)
        self.call('start_room', seller, room_id=room)
        def bid(t):
            conn = http.client.HTTPConnection('127.0.0.1', self.http, timeout=10)
            conn.request('POST','/api/action',json.dumps(dict(action='bid',token=t,item_id=item,amount=110000)))
            result = json.loads(conn.getresponse().read()); conn.close(); return result['ok']
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            results = list(pool.map(bid,(a,b)))
        self.assertEqual(sorted(results),[False,True])
        self.assertEqual(len(self.call('room',seller,room_id=room)['bids']),1)

    def test_04_stream_fragmentation_and_coalescing(self):
        with socket.create_connection(('127.0.0.1',self.tcp),timeout=5) as s:
            packet=frame(dict(action='rooms'))
            for byte in packet: s.sendall(bytes([byte]))
            self.assertTrue(receive(s)['ok'])
            s.sendall(frame(dict(action='rooms'))+frame(dict(action='search',query='Máy ảnh'))+frame(dict(action='unknown')))
            self.assertTrue(receive(s)['ok'])
            result=receive(s); self.assertTrue(result['ok']); self.assertTrue(result['data'])
            self.assertFalse(receive(s)['ok'])
            # The connection stays usable after invalid JSON.
            s.sendall(struct.pack('!I',1)+b'{')
            self.assertFalse(receive(s)['ok'])
            s.sendall(frame(dict(action='rooms')))
            self.assertTrue(receive(s)['ok'])
        with socket.create_connection(('127.0.0.1',self.tcp),timeout=5) as s:
            s.sendall(struct.pack('!I',65537))
            self.assertEqual(s.recv(1),b'')
        # HTTP headers and body may be fragmented at arbitrary byte boundaries.
        with socket.create_connection(('127.0.0.1',self.http),timeout=5) as s:
            body=json.dumps(dict(action='search',query='ảnh'),ensure_ascii=False).encode()
            packet=f'POST /api/action HTTP/1.1\r\nHost: localhost\r\nContent-Length: {len(body)}\r\n\r\n'.encode()+body
            for byte in packet: s.sendall(bytes([byte]))
            raw=b''
            while True:
                chunk=s.recv(4096)
                if not chunk: break
                raw+=chunk
            self.assertTrue(json.loads(raw.split(b'\r\n\r\n',1)[1])['ok'])

    def test_05_sse_and_search_privacy(self):
        seller, _, room = self.setup_room('private',private=True)
        item=self.item(seller,room,name='Bí mật riêng tư')
        self.assertEqual(self.call('search',query='Bí mật'),[])
        self.assertEqual(len(self.call('search',seller,query='Bí mật')),1)
        conn=http.client.HTTPConnection('127.0.0.1',self.http,timeout=5)
        conn.request('GET',f'/api/events?token={seller}')
        response=conn.getresponse();self.assertEqual(response.status,200)
        self.assertEqual(response.readline().strip(),b'event: connected')
        response.readline();response.readline()
        self.call('profile',seller,display_name='SSE User')
        self.assertEqual(response.readline().strip(),b'event: refresh')
        self.assertIn(b'server_time',response.readline())
        conn.close()
        conn=http.client.HTTPConnection('127.0.0.1',self.http,timeout=5)
        conn.request('GET','/api/events?token=invalid');self.assertEqual(conn.getresponse().status,401);conn.close()

    def test_06_expiry_schedule_and_restart(self):
        seller, _, room = self.setup_room('timer')
        first=self.item(seller,room,duration=1)
        second=self.item(seller,room,duration=1,scheduled_at=int(time.time())+3)
        self.call('start_room',seller,room_id=room)
        time.sleep(1.5)
        items=self.call('room',seller,room_id=room)['items']
        self.assertEqual(items[0]['status'],'unsold')
        self.assertEqual(items[1]['status'],'queued')
        time.sleep(3)
        self.assertEqual(self.call('room',seller,room_id=room)['items'][1]['status'],'unsold')
        # Persisted session, membership, item and log survive a real process restart.
        self.proc.terminate();self.proc.wait(timeout=5);type(self).start()
        self.assertEqual(self.call('me',seller)[0]['room_id'],room)
        self.assertEqual(len(self.call('room',seller,room_id=room)['items']),2)
        self.assertTrue(self.call('logs',seller))
        with sqlite3.connect(self.db) as conn:
            conn.execute('UPDATE sessions SET expires_at=0 WHERE token=?',(seller,))
        self.call('me',seller,ok=False)

    def test_07_resource_and_parser_limits(self):
        for value in ('{', '[]', 'null', '"hello"'):
            conn=http.client.HTTPConnection('127.0.0.1',self.http,timeout=5)
            conn.request('POST','/api/action',value)
            self.assertFalse(json.loads(conn.getresponse().read())['ok']);conn.close()
        for headers in (b'Content-Length: -1\r\n',b'Content-Length: 2\r\nContent-Length: 2\r\n',b'Transfer-Encoding: chunked\r\n'):
            with socket.create_connection(('127.0.0.1',self.http),timeout=5) as s:
                s.sendall(b'POST /api/action HTTP/1.1\r\nHost: localhost\r\n'+headers+b'\r\n{}')
                self.assertNotIn(b'200 OK',s.recv(4096))
        # An incomplete peer must not block unrelated requests.
        with socket.create_connection(('127.0.0.1',self.tcp),timeout=5) as slow:
            slow.sendall(struct.pack('!I',1024)+b'{')
            before=time.monotonic();self.call('rooms');self.assertLess(time.monotonic()-before,1)

    def test_08_roles_budget_and_membership(self):
        admin, _, room = self.setup_room('budget')
        buyer, uid = self.user('budget')
        rival, _ = self.user('budget_rival')
        for token in (buyer, rival):
            self.call('join', token, room_id=room)
        self.assertEqual(self.call('me', buyer)[0]['role'], 'participant')
        self.assertEqual(self.call('me', admin)[0]['role'], 'admin')
        first = self.item(admin, room)
        second = self.item(admin, room)
        for action, args in [('create_room', {'name':'Forbidden'}),
                             ('create_item', {'room_id':room,'name':'Forbidden'}),
                             ('start_room', {'room_id':room}), ('pause_room', {'room_id':room}),
                             ('delete_item', {'item_id':first})]:
            self.call(action, buyer, ok=False, **args)
        self.call('register', ok=False, username='rogue_admin', password='Test@123456',
                  display_name='Rogue', role='admin', spending_limit=500000)
        with sqlite3.connect(self.db) as conn:
            self.assertEqual(conn.execute("SELECT count(*) FROM users WHERE role='admin'").fetchone()[0], 1)
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute("UPDATE users SET role='admin' WHERE id=?", (uid,))
        self.call('set_limit', buyer, spending_limit=110000)
        self.call('start_room', admin, room_id=room)
        self.call('bid', buyer, item_id=first, amount=110000)  # Exact boundary accepted.
        me = self.call('me', buyer)[0]
        self.assertEqual((me['spent'], me['remaining_limit'], me['leading']), (0,110000,1))
        self.call('set_limit', buyer, ok=False, spending_limit=109999)
        self.call('leave', buyer, ok=False)
        self.call('buy_now', buyer, ok=False, item_id=first)
        self.assertEqual(self.call('me', buyer)[0]['spent'], 0)
        # Logout, a fresh token and a second TCP connection share the same account constraint.
        self.call('logout', buyer)
        buyer = self.call('login', username='user_budget', password='Test@123456')['token']
        with socket.create_connection(('127.0.0.1',self.tcp),timeout=5) as sock:
            sock.sendall(frame(dict(action='leave',token=buyer)))
            response = receive(sock)
            self.assertEqual((response['ok'], response['code']), (False,'LEADING_BID'))
            sock.sendall(frame(dict(action='create_room',token=buyer,name='Denied')))
            self.assertEqual(receive(sock)['code'], 'FORBIDDEN')
        self.call('bid', rival, item_id=first, amount=120000)
        self.call('leave', buyer)  # Outbid releases the room constraint, without changing spent.
        other = self.call('create_room', admin, name='Another budget room')['id']
        self.call('join', buyer, room_id=other)
        self.call('leave', buyer)
        self.call('join', buyer, room_id=room)
        self.call('set_limit', buyer, spending_limit=500000)
        self.call('buy_now', buyer, item_id=first)
        self.assertEqual((self.call('me', buyer)[0]['spent'], self.call('me', buyer)[0]['remaining_limit']), (500000,0))
        self.call('buy_now', buyer, ok=False, item_id=first)
        self.call('bid', buyer, ok=False, item_id=second, amount=110000)
        self.call('set_limit', buyer, ok=False, spending_limit=499999)
        self.call('set_limit', buyer, spending_limit=610000)
        self.call('bid', buyer, item_id=second, amount=110000)
        self.assertEqual(self.call('me', buyer)[0]['remaining_limit'],110000)
        self.call('pause_room', admin, room_id=room)
        with sqlite3.connect(self.db) as conn:
            conn.execute('UPDATE items SET ends_at=0 WHERE id=?',(second,))
        time.sleep(1.2)
        self.assertEqual((self.call('me', buyer)[0]['spent'],self.call('me', buyer)[0]['remaining_limit']), (610000,0))
        self.call('leave', buyer)
        self.call('set_limit', buyer, spending_limit=800000)
        self.proc.terminate(); self.proc.wait(timeout=5); type(self).start()
        self.assertEqual(self.call('me', buyer)[0]['remaining_limit'],190000)
        self.assertEqual(self.call('me', buyer)[0]['spent'],610000)  # Restart cannot debit twice.
        # Admin manages items from any room, and cannot bid even with a sufficient limit.
        self.call('leave', admin)
        self.item(admin, other)
        self.call('join', admin, room_id=room)
        self.call('set_limit', admin, spending_limit=1000000)
        self.call('bid', admin, ok=False, item_id=second, amount=120000)

    def test_09_settlement_recheck_and_concurrent_purchase(self):
        admin, _, room = self.setup_room('settlement')
        buyer, uid = self.user('settlement')
        self.call('join', buyer, room_id=room)
        item = self.item(admin,room)
        self.call('start_room',admin,room_id=room)
        self.call('set_limit',buyer,spending_limit=500000)
        def purchase(_):
            conn=http.client.HTTPConnection('127.0.0.1',self.http,timeout=5)
            conn.request('POST','/api/action',json.dumps(dict(action='buy_now',token=buyer,item_id=item)))
            result=json.loads(conn.getresponse().read());conn.close();return result['ok']
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(purchase,range(2))),[False,True])
        self.assertEqual(self.call('me',buyer)[0]['spent'],500000)
        next_item=self.item(admin,room)
        self.call('set_limit',buyer,spending_limit=700000)
        self.call('start_room',admin,room_id=room)
        self.call('bid',buyer,item_id=next_item,amount=110000)
        # Deliberately corrupt only the test DB to verify the final server-side recheck.
        with sqlite3.connect(self.db) as conn:
            conn.execute('UPDATE users SET spending_limit=500000 WHERE id=?',(uid,))
            conn.execute('UPDATE items SET ends_at=0 WHERE id=?',(next_item,))
        time.sleep(1.2)
        result=next(i for i in self.call('room',admin,room_id=room)['items'] if i['id']==next_item)
        self.assertEqual((result['status'],result['winner_id'],result['reason']),('unsold',None,'limit_exceeded'))
        self.assertEqual(self.call('me',buyer)[0]['spent'],500000)
        self.call('leave',buyer)

    def test_10_strict_types_and_zero_limit(self):
        buyer, _ = self.user('types')
        for value in (None, True, '500000', 1.5, -1, 1000000000001, 10**100):
            self.call('set_limit',buyer,ok=False,spending_limit=value)
        self.call('set_limit',buyer,ok=False)
        self.call('set_limit',buyer,spending_limit=0)
        self.assertEqual(self.call('me',buyer)[0]['remaining_limit'],0)
        self.call('register',ok=False,username='missing_limit',display_name='Missing',password='Test@123456')
        self.call('profile',buyer,ok=False,display_name='Name\x00Hidden')
        with socket.create_connection(('127.0.0.1',self.tcp),timeout=5) as sock:
            body=b'{"action":"rooms","action":"register"}'
            sock.sendall(struct.pack('!I',len(body))+body)
            self.assertEqual(receive(sock)['code'],'INVALID_ARGUMENT')

    def test_12_search_bounds_audit_and_profile_persistence(self):
        admin, _, room = self.setup_room('audit')
        buyer, _ = self.user('audit')
        self.call('join', buyer, room_id=room)
        item = self.item(admin, room)
        self.call('start_room', admin, room_id=room)
        self.call('bid', buyer, item_id=item, amount=110000)
        entries = self.call('logs', buyer)
        bid = next(e for e in entries if e['action'] == 'bid')
        self.assertIn(f'#{item}', bid['detail'])
        self.assertIn('110000', bid['detail'])
        self.call('buy_now', buyer, item_id=item)
        purchase = next(e for e in self.call('logs', buyer) if e['action'] == 'buy_now')
        self.assertIn(f'#{item}', purchase['detail'])
        self.assertIn('500000', purchase['detail'])
        for bounds in ({'from': -1}, {'to': -1}, {'from': 200, 'to': 100}):
            self.call('search', ok=False, **bounds)
        with socket.create_connection(('127.0.0.1', self.tcp), timeout=5) as sock:
            sock.sendall(frame(dict(action='search', **{'from': 200, 'to': 100})))
            self.assertEqual(receive(sock)['code'], 'INVALID_ARGUMENT')
        self.call('profile', admin, display_name='Quản trị kiểm thử')
        self.proc.terminate(); self.proc.wait(timeout=5); type(self).start()
        self.assertEqual(self.call('me', admin)[0]['display_name'], 'Quản trị kiểm thử')

    def test_13_fifo_waits_and_half_close(self):
        admin, _, room = self.setup_room('fifo_scheduled')
        first = self.item(admin, room, scheduled_at=int(time.time()) + 3600)
        second = self.item(admin, room)
        self.call('start_room', admin, room_id=room)
        items = self.call('room', admin, room_id=room)['items']
        self.assertEqual([i['status'] for i in items], ['queued', 'queued'])
        self.call('delete_item', admin, item_id=first)
        # Removing the scheduled head must let the next item start on the next tick.
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline:
            items = self.call('room', admin, room_id=room)['items']
            if items[0]['status'] == 'live': break
            time.sleep(.05)
        self.assertEqual((items[0]['id'], items[0]['status']), (second, 'live'))
        with socket.create_connection(('127.0.0.1', self.tcp), timeout=5) as sock:
            sock.sendall(frame(dict(action='rooms')) + frame(dict(action='me', token=admin)))
            sock.shutdown(socket.SHUT_WR)
            self.assertTrue(receive(sock)['ok'])
            self.assertTrue(receive(sock)['ok'])
            self.assertEqual(sock.recv(1), b'')

    def test_11_legacy_database_migration(self):
        # Reconstruct the original users schema in an isolated snapshot; never touch demo DB.
        legacy_db=str(Path(self.temp.name)/'legacy.db')
        with sqlite3.connect(self.db) as source, sqlite3.connect(legacy_db) as target:
            source.backup(target)
        with sqlite3.connect(legacy_db) as conn:
            conn.execute('DROP INDEX one_admin')
            conn.execute('ALTER TABLE users DROP COLUMN role')
            conn.execute('ALTER TABLE users DROP COLUMN spending_limit')
            conn.execute("UPDATE rooms SET owner_id=(SELECT id FROM users WHERE username='user_types')")
        http_port,tcp_port=free_port(),free_port()
        log=open(Path(self.temp.name)/'migration.log','w+')
        proc=subprocess.Popen([str(SERVER),str(http_port),str(tcp_port),legacy_db],
            stdout=log,stderr=log,env={**os.environ,'AUCTION_ADMIN_USERNAME':'test_admin'})
        try:
            for _ in range(100):
                if proc.poll() is not None:
                    log.seek(0);self.fail(log.read())
                try:
                    with socket.create_connection(('127.0.0.1',tcp_port),timeout=.1) as sock:
                        sock.sendall(frame(dict(action='login',username='user_budget',password='Test@123456')))
                        user=receive(sock)['data']['user'][0]
                        self.assertEqual(user['spent'],610000)
                        self.assertGreaterEqual(user['spending_limit'],user['spent'])
                    break
                except OSError:
                    time.sleep(.03)
            else: self.fail('Migration server did not start')
            with sqlite3.connect(legacy_db) as conn:
                self.assertEqual(conn.execute("SELECT count(*) FROM users WHERE role='admin'").fetchone()[0],1)
                self.assertEqual(conn.execute("SELECT count(*) FROM rooms r JOIN users u ON r.owner_id=u.id WHERE u.role!='admin'").fetchone()[0],0)
        finally:
            proc.terminate();proc.wait(timeout=5);log.close()

    def test_14_c_socket_client(self):
        subprocess.run(['make', '-C', str(ROOT / 'client')], check=True)
        commands = '\n'.join(json.dumps(command) for command in (
            dict(action='login', username='test_admin', password='Admin@12345'),
            dict(action='me'), dict(action='rooms'), dict(action='logout'), dict(action='me'),
        )) + '\n'
        result = subprocess.run([str(ROOT / 'client/auction-client'), '127.0.0.1', str(self.tcp)],
                                input=commands, text=True, capture_output=True, timeout=15, check=True)
        replies = [json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual(len(replies), 5)
        self.assertTrue(all(reply['ok'] for reply in replies[:4]))
        self.assertEqual(replies[1]['data'][0]['role'], 'admin')
        self.assertEqual(replies[4]['code'], 'UNAUTHORIZED')

    def test_15_public_preview_does_not_join_or_reveal_private_rooms(self):
        admin = self.call('login', username='test_admin', password='Admin@12345')['token']
        public = self.call('create_room', admin, name='Public preview')['id']
        private = self.call('create_room', admin, name='Private preview', password='secret')['id']
        other = self.call('create_room', admin, name='Joined room')['id']
        item = self.item(admin, public)
        self.call('start_room', admin, room_id=public)
        buyer, _ = self.user('preview')
        self.call('join', buyer, room_id=other)
        guest_view = self.call('room', room_id=public)
        self.assertEqual(guest_view['items'][0]['id'], item)
        self.assertEqual(guest_view['members'], [])
        self.call('room', ok=False, room_id=private)
        self.call('room', buyer, ok=False, room_id=private)
        self.assertEqual(self.call('room', buyer, room_id=public)['items'][0]['status'], 'live')
        self.assertEqual(self.call('me', buyer)[0]['room_id'], other)
        self.call('bid', buyer, ok=False, item_id=item, amount=110000)

    def test_17_item_images(self):
        admin, _, room = self.setup_room('images')
        buyer, _ = self.user('image_buyer')
        item = self.item(admin, room, image_key='nikon-fm2')
        self.assertEqual(self.call('room', admin, room_id=room)['items'][0]['image_key'], 'nikon-fm2')
        self.call('set_item_image', buyer, ok=False, item_id=item, image_key='camera')
        self.call('set_item_image', admin, ok=False, item_id=item, image_key='../private')
        self.call('set_item_image', admin, item_id=item, image_key='canon-fd')
        self.assertEqual(self.call('room', admin, room_id=room)['items'][0]['image_key'], 'canon-fd')
        self.item(admin, room)
        self.assertEqual(self.call('room', admin, room_id=room)['items'][1]['image_key'], 'camera')

    def test_16_participation_history_without_bids(self):
        admin, _, room = self.setup_room('participation')
        early, _ = self.user('early_participant')
        late, _ = self.user('late_participant')
        first = self.item(admin, room)
        second = self.item(admin, room)
        self.call('join', early, room_id=room)
        self.assertEqual(self.call('history', early), [])
        self.call('start_room', admin, room_id=room)
        self.call('join', late, room_id=room)
        for token in (early, late):
            history = self.call('history', token)
            self.assertEqual([(i['id'], i['my_bid']) for i in history], [(first, None)])
        self.call('leave', early)
        self.call('buy_now', late, item_id=first)
        self.assertEqual([i['id'] for i in self.call('history', early)], [first])
        history = self.call('history', late)
        self.assertEqual([i['id'] for i in history], [second, first])
        self.assertIsNone(history[0]['my_bid'])
        self.assertEqual(history[1]['my_bid'], 500000)

if __name__=='__main__':
    unittest.main(verbosity=2)
