@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules\typescript\bin\tsc (
  echo Run npm ci --ignore-scripts in this folder first.
  pause
  exit /b 1
)
if not exist dist\studio.js (
  call npm.cmd run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node scripts\start-windows.mjs "%~1"
if errorlevel 1 pause
