@echo off
title Faith Foundation Hospital - Uninstall Always-On Server Service
echo.
echo Removing Windows Server Service (Administrator required)...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows-server-service.ps1" -Uninstall
echo.
pause
