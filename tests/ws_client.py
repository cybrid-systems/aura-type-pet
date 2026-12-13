"""最小 WebSocket 客户端（RFC 6455），供 e2e 测试使用。"""
import base64
import json
import os
import socket
import struct
import time


class WSClient:
    def __init__(self, port, path="/ws", timeout=5.0):
        self.sock = socket.create_connection(("127.0.0.1", port), timeout=timeout)
        self.sock.settimeout(timeout)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (
            f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
            f"Upgrade: websocket\r\nConnection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.sock.recv(4096)
        head, self.buf = buf.split(b"\r\n\r\n", 1)
        if b"101" not in head.split(b"\r\n")[0]:
            raise RuntimeError("websocket upgrade failed: " + head.decode("latin1"))

    def send(self, obj):
        data = json.dumps(obj, ensure_ascii=False).encode()
        mask = os.urandom(4)
        n = len(data)
        if n < 126:
            hdr = bytes([0x81, 0x80 | n])
        elif n < 65536:
            hdr = bytes([0x81, 0xFE]) + struct.pack(">H", n)
        else:
            hdr = bytes([0x81, 0xFF]) + struct.pack(">Q", n)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        self.sock.sendall(hdr + mask + masked)

    def _recv_n(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise EOFError("websocket closed")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def recv(self, timeout=None):
        if timeout is not None:
            self.sock.settimeout(timeout)
        h = self._recv_n(2)
        op = h[0] & 0x0F
        n = h[1] & 0x7F
        if n == 126:
            n = struct.unpack(">H", self._recv_n(2))[0]
        elif n == 127:
            n = struct.unpack(">Q", self._recv_n(8))[0]
        data = self._recv_n(n) if n else b""
        if op == 1:
            return json.loads(data.decode())
        if op == 8:
            raise EOFError("websocket closed")
        if op == 9:
            self.sock.sendall(bytes([0x8A, 0x80]) + b"\0\0\0\0" + data)
            return self.recv(timeout)
        return self.recv(timeout)

    def recv_until(self, types, timeout=5.0):
        end = time.monotonic() + timeout
        last = None
        while True:
            remaining = end - time.monotonic()
            if remaining <= 0:
                return last
            try:
                msg = self.recv(remaining)
            except socket.timeout:
                return last
            last = msg
            if msg and msg.get("type") in types:
                return msg

    def close(self):
        try:
            self.sock.close()
        except OSError:
            pass
