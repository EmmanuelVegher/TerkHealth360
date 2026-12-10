@echo off
title Faith Foundation Hospital - Install Always-On Server Service
echo.
echo Launching Windows Server Service Installer (Administrator required)...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows-server-service.ps1"
echo.
pause
