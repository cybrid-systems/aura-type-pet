"""e2e 公共设施：临时端口/数据库、Aura 服务启停、HTTP 游戏命令。"""
import json
import os
import pathlib
import socket
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
TMP = ROOT / "tmp"
AURA_BIN = os.environ.get("AURA_BIN", "aura")


def free_port():
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    if port == 8080:
        return free_port()
    return port


def env_for(port, db):
    env = dict(os.environ)
    env["TYPE_PET_HOST"] = "127.0.0.1"
    env["TYPE_PET_PORT"] = str(port)
    env["TYPE_PET_DB"] = str(db)
    env["AURA_GC_INCREMENTAL"] = "0"
    env.pop("TYPE_PET_DB_ENGINE", None)
    return env


def http_json(port, path, method="GET", body=None, timeout=6):
    data = None
    headers = {}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data,
                                 headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            text = res.read().decode()
            return res.status, (json.loads(text) if text else None)
    except urllib.error.HTTPError as e:
        text = e.read().decode()
        try:
            payload = json.loads(text)
        except json.JSONDecodeError:
            payload = {
                "error": text[:300] or f"HTTP {e.code}",
                "raw": text[:800],
            }
        return e.code, payload


def wait_health(port, timeout=20.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        try:
            status, data = http_json(port, "/api/health", timeout=1)
            if status == 200 and data and data.get("ok"):
                return True
        except (urllib.error.URLError, ConnectionError, TimeoutError, OSError):
            pass
        time.sleep(0.15)
    return False


def start_server(port, db, log_path, attempts=3):
    TMP.mkdir(parents=True, exist_ok=True)
    for i in range(attempts):
        log = open(log_path, "ab")
        proc = subprocess.Popen(
            [AURA_BIN, "run", "main.aura", "--preset", "dev", "--grant", "network,ffi"],
            cwd=str(ROOT), env=env_for(port, db), stdout=log, stderr=subprocess.STDOUT)
        log.close()
        if wait_health(port):
            return proc
        try:
            proc.terminate()
            proc.wait(timeout=4)
        except Exception:
            proc.kill()
        time.sleep(0.4)
    raise RuntimeError(f"服务没有启动（port={port}, db={db}）")


def stop_server(proc):
    if proc is None:
        return
    try:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=6)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def cleanup_db(db):
    for suffix in ("", "-wal", "-shm"):
        try:
            pathlib.Path(str(db) + suffix).unlink()
        except FileNotFoundError:
            pass


def seed_stage(db, stage, batch, max_speed=0.78):
    conn = sqlite3.connect(str(db))
    try:
        settings = json.dumps({"max_speed": max_speed, "focus_keys": []}, ensure_ascii=False)
        conn.execute("UPDATE profiles SET stage=?, batch=?, settings_json=? WHERE id=1",
                     (stage, batch, settings))
        conn.commit()
    finally:
        conn.close()


def fresh_server(name, stage=3, batch=5):
    """先起一次服务建表，写入阶段，再起第二次返回可用服务。"""
    TMP.mkdir(parents=True, exist_ok=True)
    db = TMP / f"e2e-{name}-{os.getpid()}.sqlite"
    cleanup_db(db)
    port = free_port()
    log = TMP / f"e2e-{name}-{os.getpid()}.log"
    if log.exists():
        log.unlink()
    proc = start_server(port, db, log)
    stop_server(proc)
    seed_stage(db, stage, batch)
    proc = start_server(port, db, log)
    return {"proc": proc, "port": port, "db": db, "log": log}


def command(port, obj):
    status, data = http_json(port, "/api/game/command", "POST", obj)
    if status != 200 or not data or not isinstance(data.get("messages"), list):
        raise RuntimeError(f"游戏命令失败 {obj.get('type')}: {status} {data}")
    return data["messages"]


def start_round(port):
    msgs = command(port, {"type": "round_start"})
    for m in msgs:
        if m.get("type") == "round_plan":
            return m
    raise RuntimeError(f"round_start 没有返回 round_plan: {msgs}")


def send_key(port, rid, bubble_id, expected, pressed, shift=False):
    return command(port, {
        "type": "key_event", "round_id": rid, "bubble_id": bubble_id,
        "expected": expected, "pressed": pressed, "shift": bool(shift),
        "shown_at_ms": 1, "pressed_at_ms": 900,
    })


def wave_end(port, rid):
    return command(port, {"type": "wave_end", "round_id": rid})


def end_round(port, rid):
    return command(port, {"type": "round_end", "round_id": rid})


def boss_timeout(port, rid):
    return command(port, {"type": "boss_event", "round_id": rid, "action": "timeout"})


def get_rules(port):
    status, data = http_json(port, "/api/rules")
    if status != 200:
        raise RuntimeError(f"/api/rules 失败: {status} {data}")
    return data


def get_json(port, path):
    status, data = http_json(port, path)
    if status != 200:
        raise RuntimeError(f"{path} 失败: {status} {data}")
    return data


def wait_for(fn, timeout=5.0, interval=0.15):
    end = time.monotonic() + timeout
    last = None
    while time.monotonic() < end:
        try:
            last = fn()
            if last:
                return last
        except Exception:
            last = None
        time.sleep(interval)
    return last
