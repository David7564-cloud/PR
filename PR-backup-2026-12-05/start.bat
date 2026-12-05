@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules call "%~dp0setup.bat" || exit /b 1
call npm run dev -- --open
