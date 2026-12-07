@echo off
setlocal
cd /d "%~dp0" || exit /b 1

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 or newer, then run start-demo.cmd again.
  pause
  exit /b 1
)

if exist ".env" (
  node --env-file=.env server.js --open
) else (
  node server.js --open
)
set "demoExit=%errorlevel%"
if not "%demoExit%"=="0" pause
exit /b %demoExit%
