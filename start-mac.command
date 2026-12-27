#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  printf '请先从 https://nodejs.org/ 安装 Node.js 24 LTS，再打开本文件。\n'
  printf '按回车退出。'
  read -r line
  exit 1
fi
exec node server/start.mjs --lan
