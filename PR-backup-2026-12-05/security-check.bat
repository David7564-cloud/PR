@echo off
setlocal
cd /d "%~dp0"
echo [security-check] building production bundle...
call npm run build || exit /b 1
echo [security-check] scanning source, dist and git history...
call npm run security -- --target all --record
exit /b %ERRORLEVEL%
