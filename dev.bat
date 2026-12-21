@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
if exist "C:\Program Files\nodejs\node.exe" set "PATH=C:\Program Files\nodejs;%PATH%"
set "PY=%~dp0backend\.venv\Scripts\python.exe"
if not exist "%PY%" (
  echo [WordJournal] Run run.bat once to install dependencies first.
  pause
  exit /b 1
)
if not exist "frontend\node_modules" (
  pushd "frontend"
  call npm install --no-audit --no-fund
  popd
)
echo [WordJournal] Dev mode: API http://127.0.0.1:8010 + Web http://localhost:5173
start "WordJournal API (dev)" /D "%~dp0backend" cmd /k ".venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8010 --reload"
start "WordJournal Web (dev)" /D "%~dp0frontend" cmd /k "npm run dev"
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; Start-Process 'http://localhost:5173'"
exit /b 0
