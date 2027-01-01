@echo off
chcp 65001 >nul
title Log - FB Multi Account Automation Manager
cd /d "%~dp0"

echo Menampilkan log aplikasi dan worker. Tekan Ctrl+C untuk keluar.
echo.
docker compose logs -f app worker
pause
