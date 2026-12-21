@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PY=%~dp0backend\.venv\Scripts\python.exe"
if not exist "%PY%" (
  echo [WordJournal] Run run.bat first.
  pause
  exit /b 1
)
if exist "C:\Program Files\nodejs\node.exe" set "PATH=C:\Program Files\nodejs;%PATH%"

echo [WordJournal] Backend pytest...
pushd "backend"
"%PY%" -X utf8 -m pytest -q
set "CODE=%ERRORLEVEL%"
popd
if not "%CODE%"=="0" exit /b %CODE%

echo [WordJournal] Frontend lint + build...
pushd "frontend"
call npm run lint
if errorlevel 1 ( popd & exit /b 1 )
call npm run build
set "CODE=%ERRORLEVEL%"
popd
if not "%CODE%"=="0" exit /b %CODE%
echo [WordJournal] All tests passed.
exit /b 0
