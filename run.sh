#!/usr/bin/env bash
# 《泡泡宠物打字大冒险》一键启动脚本。
#
#   ./run.sh          启动单进程服务（默认自动选空闲端口，不用 8080）
#   ./run.sh smoke    启动 → 健康检查 → 退出
#   ./run.sh test     跑全部单元测试、自进化 e2e 与前端契约验证
#
# 可用 AURA_BIN 指定 aura 可执行文件；AURA_GC_INCREMENTAL=0 是本项目
# 在 nightly 上稳定运行所需的 GC 设置（monolithic，适合单机小游戏）。

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

export AURA_GC_INCREMENTAL="${AURA_GC_INCREMENTAL:-0}"
AURA_BIN="${AURA_BIN:-aura}"
HOST="${TYPE_PET_HOST:-127.0.0.1}"
DATA_DIR="${TYPE_PET_DATA_DIR:-data}"
mkdir -p "$DATA_DIR" tmp

need_aura() {
  if ! command -v "$AURA_BIN" >/dev/null 2>&1 && [ ! -x "$AURA_BIN" ]; then
    echo "找不到 aura 可执行文件：$AURA_BIN" >&2
    echo "请先安装 aura，或用 AURA_BIN=/path/to/aura ./run.sh" >&2
    exit 1
  fi
}

free_port() {
  python3 - <<'PY'
import socket
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.bind(("127.0.0.1", 0))
p = s.getsockname()[1]
s.close()
print(p)
PY
}

port_ok() {
  local port="$1"
  if [ "$port" = "8080" ]; then
    echo "本项目不使用 8080 端口，请换一个 TYPE_PET_PORT。" >&2
    exit 1
  fi
}

start_server() {
  local port="$1" db="$2" log="$3"
  TYPE_PET_HOST="$HOST" TYPE_PET_PORT="$port" TYPE_PET_DB="$db" \
    "$AURA_BIN" run --preset dev --grant network,ffi >"$log" 2>&1 &
  SERVER_PID=$!
}

wait_health() {
  local port="$1" pid="$2" log="$3"
  local i
  for i in $(seq 1 150); do
    if curl -fsS -m 1 "http://$HOST:$port/api/health" >/dev/null 2>&1; then
      return 0
    fi
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "服务启动失败，日志：" >&2
      tail -30 "$log" >&2 || true
      return 1
    fi
    sleep 0.1
  done
  echo "等待服务健康检查超时，日志：" >&2
  tail -30 "$log" >&2 || true
  return 1
}

cmd_run() {
  need_aura
  local port="${TYPE_PET_PORT:-$(free_port)}"
  port_ok "$port"
  local db="${TYPE_PET_DB:-$DATA_DIR/type-pet.sqlite}"
  mkdir -p "$(dirname "$db")"
  local log="tmp/run.log"
  start_server "$port" "$db" "$log"
  cleanup_run() {
    if [ -n "${SERVER_PID:-}" ]; then
      kill "$SERVER_PID" 2>/dev/null || true
      wait "$SERVER_PID" 2>/dev/null || true
      SERVER_PID=""
    fi
  }
  trap cleanup_run INT TERM EXIT
  wait_health "$port" "$SERVER_PID" "$log"
  echo "泡泡宠物打字大冒险已启动：http://$HOST:$port/"
  echo "存档：$db"
  echo "按 Ctrl+C 结束。"
  wait "$SERVER_PID" || true
  SERVER_PID=""
  trap - INT TERM EXIT
}

cmd_smoke() {
  need_aura
  local port
  port="$(free_port)"
  port_ok "$port"
  local db="tmp/smoke-$$.sqlite"
  local log="tmp/smoke-$$.log"
  rm -f "$db" "$db"-wal "$db"-shm
  start_server "$port" "$db" "$log"
  local pid="$SERVER_PID"
  cleanup() {
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
    rm -f "$db" "$db"-wal "$db"-shm
  }
  trap cleanup EXIT INT TERM
  wait_health "$port" "$pid" "$log"
  echo "健康检查："
  curl -fsS "http://$HOST:$port/api/health"
  echo
  echo "SMOKE OK: http://$HOST:$port/"
  cleanup
  trap - EXIT INT TERM
}

cmd_test() {
  need_aura
  local fail=0
  echo "== 单元测试 =="
  local f
  for f in tests/*_test.aura; do
    echo "-- $f"
    "$AURA_BIN" run "$f" --preset dev --grant network,ffi || fail=1
  done
  echo
  echo "== 自进化轨迹 e2e =="
  python3 tests/e2e.py || fail=1
  echo
  echo "== 前端契约验证 =="
  python3 tests/contract.py || fail=1
  echo
  if [ "$fail" -ne 0 ]; then
    echo "测试失败：请看上面的 FAIL / 错误输出。"
    exit 1
  fi
  rm -f tmp/*_test.sqlite tmp/*_test.sqlite-wal tmp/*_test.sqlite-shm 2>/dev/null || true
  rm -f tmp/*_test.json 2>/dev/null || true
  echo "全部测试通过。"
}

case "${1:-run}" in
  run) cmd_run ;;
  smoke) cmd_smoke ;;
  test) cmd_test ;;
  *)
    echo "用法：$0 [run|smoke|test]" >&2
    exit 2
    ;;
esac
