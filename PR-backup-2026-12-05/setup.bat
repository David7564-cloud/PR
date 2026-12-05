@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo [setup] Node.js 20+ is required. & exit /b 1)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)" || (echo [setup] Node.js 20+ is required. & exit /b 1)
if exist package-lock.json (call npm ci) else (call npm install)
if errorlevel 1 exit /b 1
call npx playwright install chromium || exit /b 1
if not exist "%USERPROFILE%\.david-portfolio\denylist.txt" echo [setup] WARNING: denylist not found. See security\README.md
echo [setup] done.
