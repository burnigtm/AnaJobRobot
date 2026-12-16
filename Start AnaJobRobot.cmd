@echo off
setlocal
cd /d "%~dp0"
if exist node.exe (
  node.exe launcher.cjs
) else (
  if not exist node_modules\fastify (
    echo Run npm ci first. Execute npm ci primeiro.
    pause
    exit /b 1
  )
  if not exist dist\server.cjs call npm run build
  node launcher.cjs
)
if errorlevel 1 pause
