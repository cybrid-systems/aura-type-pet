"""前端契约与纯字母边界验证：外部资源、媒体文件、消息字段、出题目标。"""
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import e2e_common as E

ROOT = pathlib.Path(__file__).resolve().parents[1]
LETTERS = [chr(c) for c in range(ord("a"), ord("z") + 1)]
EXTERNAL = re.compile(r"https?://|//cdn|@import", re.IGNORECASE)
REMOTE_CSS = re.compile(r"url\(\s*['\"]?\s*(https?:)?//", re.IGNORECASE)
MEDIA = {".mp4", ".webm", ".gif"}


def fail(msg):
    print("FAIL " + msg)
    return 1


def check_external_resources():
    hits = []
    for path in (ROOT / "web").rglob("*"):
        if not path.is_file():
            continue
        try:
            text = path.read_text(errors="replace")
        except OSError:
            continue
        for m in EXTERNAL.finditer(text):
            hits.append(f"{path.relative_to(ROOT)}: {m.group(0)}")
        for m in REMOTE_CSS.finditer(text):
            hits.append(f"{path.relative_to(ROOT)}: {m.group(0)}")
        if re.search(r"<(audio|video|iframe)\b", text, re.IGNORECASE):
            hits.append(f"{path.relative_to(ROOT)}: 内嵌音视频/iframe")
    if hits:
        return False, "外部资源引用：" + "; ".join(hits[:5])
    return True, "web/ 无外部 URL、CDN、远程字体/音视频"


def check_media_files():
    bad = []
    for path in ROOT.rglob("*"):
        rel = path.relative_to(ROOT)
        if any(part in {".git", "tmp", "data", "out", ".aura"} for part in rel.parts):
            continue
        if path.is_file() and path.suffix.lower() in MEDIA:
            bad.append(str(rel))
    if bad:
        return False, "仓库包含视频/GIF：" + ", ".join(bad[:5])
    return True, "仓库无 mp4/webm/gif"


def check_message_contract():
    game = "\n".join(p.read_text(errors="replace") for p in (ROOT / "web/js").glob("*.js"))
    lib_text = "\n".join(p.read_text(errors="replace")
                          for p in (ROOT / "lib").rglob("*.aura"))
    required = ["round_id", "bubble_id", "expected", "pressed", "shift",
                "shown_at_ms", "pressed_at_ms"]
    missing = [k for k in required if k not in game]
    if missing:
        return False, "key_event 缺少字段：" + ", ".join(missing)
    for msg in ["round_plan", "feedback", "rule_update", "stage_unlock",
                "boss_start", "reward", "summary"]:
        if msg not in lib_text:
            return False, f"WebSocket 服务端缺少 {msg} 消息"
    if "bubbles" not in game or "has_more" not in game:
        return False, "round_plan 缺少 bubbles/has_more 字段"
    return True, "WebSocket/round_plan/key_event 字段与设计 2.1 一致"


def check_plan_targets(ctx):
    port = ctx["port"]
    plan = E.start_round(port)
    allowed = {"f", "j"}
    for b in plan.get("bubbles", []):
        expected = b.get("expected", "")
        if not (re.fullmatch(r"[a-z]", expected) or expected == "space"):
            return False, f"非法目标: {expected!r}"
        seq = b.get("sequence") or []
        for ch in seq:
            if not (re.fullmatch(r"[a-z]", ch) or ch == "space"):
                return False, f"非法连招目标: {ch!r}"
        if expected not in allowed and expected != "space":
            return False, f"阶段 1 出现未解锁目标: {expected!r}"
        if b.get("kind") not in {"letter", "upper", "double", "space"}:
            return False, f"未知泡泡形态: {b.get('kind')!r}"
    curriculum = E.get_json(port, "/api/curriculum")
    if sorted(curriculum.get("letters", [])) != LETTERS:
        return False, "课程字母不是完整 a-z"
    for st in curriculum.get("stages", []):
        for k in st.get("keys") or []:
            if not re.fullmatch(r"[a-z]", k):
                return False, f"阶段 {st.get('number')} 出现非字母键: {k!r}"
    profile = E.get_json(port, "/api/profile")
    stats = profile.get("stats") or {}
    extra = [k for k in stats.keys() if k not in LETTERS and k not in {"space", "shift"}]
    if extra:
        return False, "画像出现非字母键: " + ", ".join(extra)
    return True, f"阶段 1 计划 {len(plan.get('bubbles', []))} 个泡泡，目标只含 a-z/space"


def main():
    print("== 前端契约与纯字母边界验证 ==")
    ok = True
    for fn in (check_external_resources, check_media_files, check_message_contract):
        good, msg = fn()
        print(("PASS " if good else "FAIL ") + msg)
        ok = ok and good
    ctx = None
    try:
        ctx = E.fresh_server("contract", stage=1, batch=1)
        good, msg = check_plan_targets(ctx)
        print(("PASS " if good else "FAIL ") + msg)
        ok = ok and good
    except Exception as exc:
        print("FAIL 出题目标验证启动失败: " + str(exc))
        ok = False
    finally:
        if ctx:
            E.stop_server(ctx["proc"])
            E.cleanup_db(ctx["db"])
            try:
                ctx["log"].unlink()
            except OSError:
                pass
    if not ok:
        print("\n前端契约验证失败")
        return 1
    print("\n前端契约验证通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
