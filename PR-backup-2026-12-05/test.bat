@echo off
setlocal
cd /d "%~dp0"
echo [test] typecheck...
call npm run typecheck || exit /b 1
echo [test] unit tests...
call npm test || exit /b 1
echo [test] e2e tests...
call npm run test:e2e || exit /b 1
echo [test] all passed.
