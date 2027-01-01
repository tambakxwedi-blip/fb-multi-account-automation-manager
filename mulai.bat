@echo off
chcp 65001 >nul
title FB Multi Account Automation Manager
cd /d "%~dp0"

echo ============================================
echo  FB Multi Account Automation Manager
echo ============================================
echo.

REM --- Cek Docker terpasang ---
where docker >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Docker belum terpasang di komputer ini.
    echo.
    echo Install Docker Desktop dulu dari:
    echo   https://www.docker.com/products/docker-desktop/
    echo Setelah terpasang dan Docker Desktop berjalan, klik dua kali file ini lagi.
    echo.
    pause
    exit /b 1
)

REM --- Cek Docker sedang berjalan ---
docker info >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Docker Desktop belum berjalan.
    echo.
    echo Buka aplikasi Docker Desktop, tunggu sampai statusnya "Running",
    echo lalu klik dua kali file ini lagi.
    echo.
    pause
    exit /b 1
)

REM --- Buat .env dari .env.example jika belum ada ---
if not exist ".env" (
    echo File .env belum ada, membuat dari .env.example...
    copy /y ".env.example" ".env" >nul
    echo.
    echo PENTING: isi dulu file .env yang baru dibuat:
    echo   - TOKEN_ENCRYPTION_KEY  ^(kunci acak 32 byte base64^)
    echo   - META_APP_ID           ^(dari developers.facebook.com^)
    echo   - META_APP_SECRET       ^(dari developers.facebook.com^)
    echo   - APP_URL=http://localhost:3000
    echo.
    echo Membuka file .env untuk diedit...
    notepad ".env"
    echo.
    echo Setelah .env diisi dan disimpan, tekan tombol apa saja untuk melanjutkan.
    pause >nul
)

REM --- Pastikan TOKEN_ENCRYPTION_KEY valid (32 byte base64), buat otomatis jika belum ---
powershell -NoProfile -Command "$envFile='.env'; $lines=Get-Content $envFile; $ok=$false; foreach($l in $lines){ if($l -match '^TOKEN_ENCRYPTION_KEY=.([A-Za-z0-9+/=]+).$'){ try{ $b=[Convert]::FromBase64String($Matches[1]); if($b.Length -eq 32){$ok=$true} }catch{} } }; if(-not $ok){ $bytes=New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes); $key=[Convert]::ToBase64String($bytes); $lines=$lines -replace '^TOKEN_ENCRYPTION_KEY=.*', ('TOKEN_ENCRYPTION_KEY='+[char]34+$key+[char]34); Set-Content -Path $envFile -Value $lines -Encoding UTF8; Write-Host 'TOKEN_ENCRYPTION_KEY dibuat otomatis dan disimpan di .env' }"

echo.
echo Menjalankan aplikasi ^(app + worker + PostgreSQL + Redis^)...
echo Proses pertama kali bisa beberapa menit karena build dan unduh image.
echo.
docker compose up -d --build
if errorlevel 1 (
    echo.
    echo [ERROR] Gagal menjalankan docker compose.
    echo Lihat pesan error di atas, atau jalankan lihat-log.bat untuk detail.
    echo.
    pause
    exit /b 1
)

echo.
echo Menunggu aplikasi siap di http://localhost:3000 ...
set /a COBA=0
:tunggu
set /a COBA+=1
powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'http://localhost:3000' -UseBasicParsing -TimeoutSec 3 | Out-Null; exit 0 } catch { if ($_.Exception.Response) { exit 0 } else { exit 1 } }" >nul 2>nul
if not errorlevel 1 goto siap
if %COBA% GEQ 60 (
    echo.
    echo Aplikasi belum merespons setelah 2 menit.
    echo Cek log dengan file lihat-log.bat, atau buka http://localhost:3000 manual.
    echo.
    pause
    exit /b 1
)
timeout /t 2 /nobreak >nul
goto tunggu

:siap
echo.
echo ============================================
echo  Aplikasi berjalan!
echo  Buka: http://localhost:3000
echo ============================================
echo.
echo Untuk menghentikan aplikasi, klik dua kali berhenti.bat
echo.
start "" "http://localhost:3000"
pause
