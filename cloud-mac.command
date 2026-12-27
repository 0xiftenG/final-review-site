#!/bin/sh
set -eu
cd "$(dirname "$0")/cloud"
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1 ||
  ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||a===22&&b>=19?0:1)'
then
  printf '请先从 https://nodejs.org/ 安装 Node.js 24 LTS，再打开本文件。\n按回车退出。'
  read -r line
  exit 1
fi
if ! node -e 'process.exit(require("./node_modules/wrangler/package.json").version===require("./package.json").devDependencies.wrangler?0:1)' 2>/dev/null; then
  printf '正在安装 Cloudflare 部署工具…\n'
  npm ci --include=dev --ignore-scripts --no-audit --no-fund
fi
node manage.mjs
printf '按回车退出。'
read -r line || :
