#!/bin/zsh
set -e
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! command -v node >/dev/null || ! node --no-warnings -e "require('node:sqlite')" 2>/dev/null; then
  print -u2 '本项目需要 Node.js 22.13 或更新版本。'
  exit 1
fi

print '喻山一碗正在启动。保持本窗口开启，按 Control+C 可结束。'
exec node server/local.mjs --open
