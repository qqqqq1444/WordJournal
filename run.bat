@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title WordJournal

if exist "C:\Program Files\nodejs\node.exe" set "PATH=C:\Program Files\nodejs;%PATH%"

set "PY=%~dp0backend\.venv\Scripts\python.exe"
if not exist "%PY%" (
  echo [WordJournal] First run: creating Python virtual environment...
  py -3.14 -m venv "backend\.venv" 2>nul
  if not exist "%PY%" py -3 -m venv "backend\.venv"
  if not exist "%PY%" (
    echo [WordJournal] Python 3.14 not found. Please install Python 3.14 first.
    pause
    exit /b 1
  )
)

"%PY%" -c "import fastapi, uvicorn, PIL, numpy, aiosqlite, httpx, onnxruntime" >nul 2>nul
if errorlevel 1 (
  echo [WordJournal] Installing backend dependencies...
  "%PY%" -m pip install -r "backend\requirements.txt" -i https://pypi.tuna.tsinghua.edu.cn/simple
  if errorlevel 1 (
    echo [WordJournal] Backend dependency install failed. Check network and retry.
    pause
    exit /b 1
  )
)

set "NEED_BUILD=0"
if not exist "frontend\dist\index.html" set "NEED_BUILD=1"
if /I "%~1"=="rebuild" set "NEED_BUILD=1"
if "%NEED_BUILD%"=="1" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo [WordJournal] Node.js not found. Install Node 20+ first.
    pause
    exit /b 1
  )
  pushd "frontend"
  if not exist "node_modules" (
    echo [WordJournal] Installing frontend dependencies...
    call npm install --no-audit --no-fund
    if errorlevel 1 (
      popd
      echo [WordJournal] Frontend dependency install failed.
      pause
      exit /b 1
    )
  )
  echo [WordJournal] Building frontend...
  call npm run build
  if errorlevel 1 (
    popd
    echo [WordJournal] Frontend build failed.
    pause
    exit /b 1
  )
  popd
)

netstat -ano | findstr /C:":8010 " | findstr /C:"LISTENING" >nul
if not errorlevel 1 (
  echo [WordJournal] Already running at http://127.0.0.1:8010 - opening browser.
  start "" "http://127.0.0.1:8010"
  exit /b 0
)

echo [WordJournal] Starting at http://127.0.0.1:8010 ...
echo [WordJournal] Keep this window open while using the app. Press Ctrl+C to stop.
start "" powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8010/api/health' -TimeoutSec 1; if($r.StatusCode -eq 200){ break } } catch {}; Start-Sleep -Milliseconds 500 }; Start-Process 'http://127.0.0.1:8010'"
cd /d "%~dp0backend"
"%PY%" -m uvicorn app.main:app --host 127.0.0.1 --port 8010
echo.
echo [WordJournal] Server stopped.
pause
