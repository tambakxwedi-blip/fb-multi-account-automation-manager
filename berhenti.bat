@echo off
chcp 65001 >nul
title Berhenti - FB Multi Account Automation Manager
cd /d "%~dp0"

echo Menghentikan FB Multi Account Automation Manager...
echo Data database tetap tersimpan ^(volume Docker tidak dihapus^).
echo.
docker compose down
if errorlevel 1 (
    echo.
    echo [ERROR] Gagal menghentikan. Pastikan Docker Desktop berjalan.
) else (
    echo.
    echo Aplikasi sudah berhenti.
    echo Untuk menjalankan lagi, klik dua kali mulai.bat
)
echo.
pause
