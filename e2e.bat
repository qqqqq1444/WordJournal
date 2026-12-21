@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PY=%~dp0backend\.venv\Scripts\python.exe"
if not exist "%PY%" (
  echo [WordJournal] Run run.bat first.
  pause
  exit /b 1
)
echo [WordJournal] E2E: desktop + mobile screenshots and checks, one moment...
"%PY%" -X utf8 tools\run_e2e.py
set "CODE=%ERRORLEVEL%"
if not "%CODE%"=="0" echo [WordJournal] E2E failed with exit code %CODE%.
exit /b %CODE%
