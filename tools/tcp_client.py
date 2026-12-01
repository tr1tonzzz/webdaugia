#!/usr/bin/env python3
"""Interactive client for C server's 4-byte length-prefixed TCP protocol.
The CLI is a demo/test client, NOT the backend. All auction logic runs in C.
"""
import argparse
import json
import socket
import struct


def recv_exact(sock, length):
    data = bytearray()
    while len(data) < length:
        chunk = sock.recv(length - len(data))
        if not chunk:
            raise ConnectionError('Server đóng kết nối trước khi nhận đủ bản tin')
        data.extend(chunk)
    return bytes(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=9090)
    args = parser.parse_args()
    token = ''
    print('Đấu giá framed TCP client. Gõ JSON, quit để thoát.')
    print('Ví dụ: {"action":"rooms"}')
    print('Login trả token; client tự gắn token vào các lệnh tiếp theo.')
    with socket.create_connection((args.host, args.port), timeout=10) as sock:
        while True:
            try:
                line = input('tcp> ').strip()
                if line in ('quit', 'exit'): break
                if not line: continue
                request = json.loads(line)
                request.setdefault('token', token)
                payload = json.dumps(request, ensure_ascii=False).encode('utf-8')
                if len(payload) > 65536: raise ValueError('JSON vượt 64 KiB')
                sock.sendall(struct.pack('!I', len(payload)) + payload)
                size = struct.unpack('!I', recv_exact(sock, 4))[0]
                response = json.loads(recv_exact(sock, size))
                if response.get('ok') and request.get('action') == 'login':
                    token = response['data']['token']
                if response.get('ok') and request.get('action') == 'logout':
                    token = ''
                print(json.dumps(response, ensure_ascii=False, indent=2))
            except (EOFError, KeyboardInterrupt):
                print(); break
            except (ValueError, KeyError, AttributeError) as e:
                print('Dữ liệu không hợp lệ:', e)


if __name__ == '__main__':
    main()
