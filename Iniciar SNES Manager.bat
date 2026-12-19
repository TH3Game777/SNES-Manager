@echo off
setlocal
cd /d "%~dp0"
node App\server.js
if errorlevel 1 (
  echo El servidor no pudo iniciarse. No se detuvo otra instancia.
  pause
  exit /b 1
)
