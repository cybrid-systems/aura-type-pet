"""自进化轨迹自动化回归：7 个模拟孩子场景，全部通过才退出 0。"""
import contextlib
import pathlib
import sys
import time
import traceback

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import e2e_common as E
from ws_client import WSClient

RESULTS = []


@contextlib.contextmanager
def server(name, stage=3, batch=5):
    ctx = E.fresh_server(name, stage, batch)
    ok = True
    try:
        yield ctx
    except Exception:
        ok = False
        print(f"\n  --- {name} 服务日志（末尾）---")
        try:
            lines = ctx["log"].read_text(errors="replace").splitlines()[-25:]
            print("\n".join("  " + line for line in lines))
        except OSError:
            pass
        raise
    finally:
        E.stop_server(ctx["proc"])
        E.cleanup_db(ctx["db"])
        if ok:
            try:
                ctx["log"].unlink()
            except OSError:
                pass


def feedback_of(msgs):
    for m in msgs:
        if m.get("type") == "feedback":
            return m
    return {}


def next_plan(msgs, old):
    for m in msgs:
        if m.get("type") == "round_plan":
            return m
    return old


def wait_rules(port, cond, timeout=8):
    r = E.wait_for(lambda: (lambda d: d if cond(d) else None)(E.get_rules(port)), timeout=timeout)
    assert r, f"规则没有在 {timeout}s 内达到预期: {E.get_rules(port)}"
    return r


def log_texts(port, limit=60):
    data = E.get_json(port, f"/api/parent/evo-log?limit={limit}")
    return [x.get("plain_text", "") for x in data.get("log", [])]


def scenario_weak_g():
    with server("weak") as ctx:
        port = ctx["port"]
        before = E.get_rules(port)
        plan = E.start_round(port)
        rid = plan["round_id"]
        for _ in range(3):
            for i in range(15):
                E.send_key(port, rid, plan["bubbles"][i % len(plan["bubbles"])]["id"], "g", "h")
            plan = next_plan(E.wave_end(port, rid), plan)
        after = wait_rules(port, lambda r: r["weak_key_boost"] > before["weak_key_boost"]
                           and r["weak_key_size"] > before["weak_key_size"]
                           and r["rules"]["speed"]["base"] < before["rules"]["speed"]["base"])
        profile = E.get_json(port, "/api/profile")
        weak = profile.get("weak_keys") or []
        assert "g" in weak, f"G 没有进入弱键: {weak}"
        assert after["weak_key_boost"] > before["weak_key_boost"], \
            f"weak-key-boost 没上升: {before['weak_key_boost']} -> {after['weak_key_boost']}"
        assert after["weak_key_size"] > before["weak_key_size"], \
            f"弱键泡泡没变大: {before['weak_key_size']} -> {after['weak_key_size']}"
        assert after["spawn_weights"]["g"] > before["spawn_weights"]["g"], \
            f"G 出现权重没上升: {before['spawn_weights']['g']} -> {after['spawn_weights']['g']}"
        assert after["rules"]["speed"]["base"] < before["rules"]["speed"]["base"], \
            "命中率 0% 时速度没有下降"
        assert any("G" in t for t in log_texts(port)), "进化日志没有提到 G"
        return (f"G 权重 {before['spawn_weights']['g']}→{after['spawn_weights']['g']}，"
                f"速度 {before['rules']['speed']['base']}→{after['rules']['speed']['base']}，"
                f"大小 {before['weak_key_size']}→{after['weak_key_size']}")


def scenario_confusion():
    with server("confusion") as ctx:
        port = ctx["port"]
        before = E.get_rules(port)
        plan = E.start_round(port)
        rid = plan["round_id"]
        for i in range(18):
            expected, pressed = ("e", "r") if i % 2 == 0 else ("r", "e")
            E.send_key(port, rid, plan["bubbles"][i % len(plan["bubbles"])]["id"],
                       expected, pressed)
        E.wave_end(port, rid)
        data = E.get_json(port, "/api/parent/confusions")
        pairs = data.get("confusions") or []
        pair = next((p for p in pairs if {p["a"], p["b"]} == {"e", "r"}), None)
        assert pair is not None, f"没有识别 E/R 混淆: {pairs}"
        assert pair["count"] >= 3, f"E/R 混淆次数太少: {pair}"
        assert pair["trained"], f"E/R 没有进入特训: {pair}"
        after = wait_rules(port, lambda r: r["rules"]["spawn-policy"]["confusion-pair-boost"] > before["rules"]["spawn-policy"]["confusion-pair-boost"])
        assert (after["rules"]["spawn-policy"]["confusion-pair-boost"] >
                before["rules"]["spawn-policy"]["confusion-pair-boost"]), \
            "confusion-pair-boost 没有上升"
        assert any("按混" in t for t in log_texts(port)), "日志没有混淆键说明"
        return f"E/R 按混 {pair['count']} 次，已进入慢速特训，权重 {before['rules']['spawn-policy']['confusion-pair-boost']}→{after['rules']['spawn-policy']['confusion-pair-boost']}"


def scenario_too_easy():
    with server("easy") as ctx:
        port = ctx["port"]
        before = E.get_rules(port)
        plan = E.start_round(port)
        rid = plan["round_id"]
        for _ in range(3):
            for i in range(18):
                E.send_key(port, rid, plan["bubbles"][i % len(plan["bubbles"])]["id"], "f", "f")
            plan = next_plan(E.wave_end(port, rid), plan)
        after = wait_rules(port, lambda r: r["rules"]["speed"]["base"] > before["rules"]["speed"]["base"])
        base0 = before["rules"]["speed"]["base"]
        base1 = after["rules"]["speed"]["base"]
        assert after["version"] > before["version"], "太轻松时规则版本没有前进"
        assert base1 > base0, f"太轻松时速度没有上升: {base0} -> {base1}"
        assert base1 <= 0.68 + 1e-9, f"速度超过阶段 3 上限: {base1}"
        return f"命中率 100%，速度 {base0}→{base1}（阶段上限 0.68）"


def scenario_too_hard_shield():
    with server("hard") as ctx:
        port = ctx["port"]
        before = E.get_rules(port)
        plan = E.start_round(port)
        rid = plan["round_id"]
        b = plan["bubbles"][0]["id"]
        E.send_key(port, rid, b, "g", "h")
        time.sleep(0.25)
        msgs = E.send_key(port, rid, b, "g", "h")
        fb = feedback_of(msgs)
        assert fb.get("shield") is True, f"连续按错 2 次没有护盾星: {fb}"
        after = wait_rules(port, lambda r: r["rules"]["speed"]["base"] < before["rules"]["speed"]["base"])
        assert after["rules"]["speed"]["base"] < before["rules"]["speed"]["base"], \
            "连续按错后没有降速"
        assert any("护盾" in t for t in log_texts(port)), "日志没有护盾星说明"
        return f"连续按错 2 次：护盾星=true，速度 {before['rules']['speed']['base']}→{after['rules']['speed']['base']}"


def scenario_invalid_rules():
    with server("invalid") as ctx:
        port = ctx["port"]
        rules = E.get_rules(port)
        v0 = rules["version"]
        src = rules["sexpr"]
        cases = {
            "未知参数": src.replace("(review-share 0.20)", "(evil 1)"),
            "越界数值": src.replace("(weak-key-boost 1.6)", "(weak-key-boost 9.0)"),
            "lambda": src.replace("(base 0.35)", "(base (lambda (x) x))"),
            "超深嵌套": "(rules " + "(x " * 20 + ")" * 20 + ")",
        }
        for name, text in cases.items():
            status, data = E.http_json(port, "/api/rules/validate", "POST", {"sexpr": text})
            assert status == 200 and data.get("ok") is False, f"白名单没有拒绝 {name}: {data}"
            status, data = E.http_json(port, "/api/rules/apply", "POST", {"sexpr": text})
            assert status == 400, f"非法规则 apply 没有被拒绝 {name}: {status} {data}"
            assert E.get_rules(port)["version"] == v0, f"{name} 改变了规则版本"
        return f"{len(cases)} 种非法规则全部被拒绝，版本保持 v{v0}"


def scenario_rollback():
    with server("rollback") as ctx:
        port = ctx["port"]
        plan = E.start_round(port)
        rid = plan["round_id"]
        b = plan["bubbles"][0]["id"]
        for _ in range(24):
            E.send_key(port, rid, b, "f", "f")
        E.wait_for(lambda: E.get_json(port, "/api/evo/status").get("queue", 0) == 0, timeout=10)
        v0 = E.get_rules(port)["version"]
        rules = E.get_rules(port)
        bad = rules["sexpr"].replace("base 0.35", "base 0.70")
        status, data = E.http_json(port, "/api/rules/apply", "POST",
                                   {"sexpr": bad, "reason": "e2e-bad-speed"})
        assert status == 200 and data.get("ok"), f"强制坏规则失败: {status} {data}"
        forced = E.get_rules(port)["version"]
        assert forced > v0, "强制坏规则没有产生新版本"
        for _ in range(16):
            E.send_key(port, rid, b, "g", "h")
        final = E.wait_for(
            lambda: (lambda r: r if r["version"] == v0 and r["decision"] == "ROLLBACK" else None)(E.get_rules(port)),
            timeout=20)
        assert final, f"没有自动回滚到 v{v0}: {E.get_rules(port)}"
        assert any("退回" in t or "回滚" in t for t in log_texts(port)), "没有 ROLLBACK 日志"
        return f"坏规则 v{forced} 在观察窗口后自动回滚到 v{v0}，记录 ROLLBACK"


def scenario_no_restart_ws():
    with server("pidws") as ctx:
        port = ctx["port"]
        proc = ctx["proc"]
        ws = WSClient(port)
        try:
            ready = ws.recv_until({"ready"}, 5)
            assert ready and ready.get("type") == "ready", f"WS 没有 ready: {ready}"
            ws.send({"type": "hello"})
            hello = ws.recv_until({"hello_ok"}, 5)
            assert hello and hello.get("type") == "hello_ok", f"WS hello 失败: {hello}"
            pid = proc.pid
            rules = E.get_rules(port)
            slow = rules["sexpr"].replace("base 0.35", "base 0.30")
            status, data = E.http_json(port, "/api/rules/apply", "POST",
                                       {"sexpr": slow, "reason": "e2e-hot-swap"})
            assert status == 200 and data.get("ok"), f"热更新失败: {status} {data}"
            time.sleep(0.6)
            assert proc.poll() is None, "热更新后进程退出了"
            assert proc.pid == pid, "热更新后 PID 变了"
            ws.send({"type": "ping"})
            pong = ws.recv_until({"pong"}, 6)
            assert pong and pong.get("type") == "pong", f"热更新后 WS 没有 pong: {pong}"
            status, _ = E.http_json(port, "/api/health")
            assert status == 200, "/api/health 热更新后失败"
            return f"PID {pid} 不变，WS 收到 pong，/api/health 200，规则 v{rules['version']}→{data.get('version')}"
        finally:
            ws.close()


SCENARIOS = [
    ("弱键孩子：G 经常按错且反应慢", scenario_weak_g),
    ("混淆键孩子：E/R 互相按错", scenario_confusion),
    ("太轻松：命中率长期 100%", scenario_too_easy),
    ("太难 + 连续按错：降速与护盾星", scenario_too_hard_shield),
    ("非法规则：未知/越界/lambda/超深", scenario_invalid_rules),
    ("变差回滚：坏规则观察窗口后自动 ROLLBACK", scenario_rollback),
    ("热更新不重启：PID 与 WS 连接保持", scenario_no_restart_ws),
]


def main():
    print("== 自进化轨迹自动化回归 ==")
    failures = 0
    for i, (title, fn) in enumerate(SCENARIOS, 1):
        print(f"[{i}/{len(SCENARIOS)}] {title} ... ", end="", flush=True)
        try:
            detail = fn()
            print("PASS")
            print(f"    {detail}")
            RESULTS.append((title, True, detail))
        except Exception as exc:
            failures += 1
            print("FAIL")
            print(f"    {exc}")
            traceback.print_exc()
            RESULTS.append((title, False, str(exc)))
    print("\n== 结果 ==")
    for title, ok, detail in RESULTS:
        print(("PASS " if ok else "FAIL ") + title + " — " + detail)
    if failures:
        print(f"\n{failures} 个场景失败")
        return 1
    print(f"\n全部 {len(SCENARIOS)} 个自进化场景通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
