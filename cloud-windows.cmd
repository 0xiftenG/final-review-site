@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0cloud" || exit /b 1
where node.exe >nul 2>&1 || goto installnode
where npm.cmd >nul 2>&1 || goto installnode
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||a===22&&b>=19?0:1)"
if errorlevel 1 goto installnode
node -e "process.exit(require('./node_modules/wrangler/package.json').version===require('./package.json').devDependencies.wrangler?0:1)" 2>nul
if errorlevel 1 (
  echo Installing Cloudflare tools...
  call npm.cmd ci --include=dev --ignore-scripts --no-audit --no-fund
  if errorlevel 1 goto failed
)
node manage.mjs
if errorlevel 1 goto failed
pause
popd
exit /b 0

:installnode
echo Please install Node.js 24 LTS from https://nodejs.org/ and reopen this file.
:failed
pause
popd
exit /b 1
