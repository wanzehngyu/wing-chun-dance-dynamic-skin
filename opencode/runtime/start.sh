#!/bin/bash
# 启动 OpenCode 专用的音频宿主；由 OpenCode 插件通过 Process 能力调用。
set -u
DIR="$(cd "$(dirname "$0")" && pwd)"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
NODE=""
for cand in /opt/homebrew/bin/node /usr/local/bin/node "$(command -v node 2>/dev/null || true)"; do
  if [ -n "$cand" ] && [ -x "$cand" ]; then NODE="$cand"; break; fi
done
if [ -z "$NODE" ]; then
  echo "[wcds-start] node not found" >&2
  exit 1
fi
LOG_DIR="${WCDS_DANCE_DIR:-$HOME/.config/opencode/wcds-dance}"
mkdir -p "$LOG_DIR"
exec "$NODE" "$DIR/runner.mjs" >> "$LOG_DIR/host.log" 2>&1