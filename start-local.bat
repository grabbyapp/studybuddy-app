@echo off
setlocal
title Study Buddy - Local Server
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js is required to run Study Buddy locally.
  echo   Install it from https://nodejs.org/ then double-click this file again.
  echo.
  pause
  exit /b 1
)

netstat -ano | findstr /c:"127.0.0.1:8000" | findstr /c:"LISTENING" >nul
if not errorlevel 1 (
  echo Study Buddy is already running - opening http://localhost:8000
  start "" "http://localhost:8000"
  exit /b 0
)

echo.
echo   Study Buddy - Local Server
echo   App:   http://localhost:8000
echo   Admin: http://localhost:8000/admin.html
echo.
echo   Keep this window open while you study. Press Ctrl+C to stop.
echo.

rem Open the browser a moment after the server starts.
start "" /b cmd /c "timeout /t 2 /nobreak >nul & rundll32 url.dll,FileProtocolHandler http://localhost:8000"

node scripts\serve-web.js
set CODE=%errorlevel%
echo.
echo Server stopped (code %CODE%).
pause
endlocal
