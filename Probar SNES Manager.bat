@echo off
setlocal
cd /d "%~dp0"
node --test Pruebas/
exit /b %errorlevel%
