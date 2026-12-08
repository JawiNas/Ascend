@echo off
title Ascend
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js is not installed on this computer.
  echo   Opening the download page - install the LTS version, then double-click this file again.
  echo.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b
)
if not exist ".env" (
  echo.
  echo   First-time setup
  echo   ----------------
  echo   Paste your Anthropic API key and press Enter.
  echo   ^(Get one at https://console.anthropic.com - or just press Enter to skip
  echo    and add it later in the app under Settings.^)
  echo.
  set /p KEY=  API key: 
  call :savekey
)
node server.js
pause
exit /b

:savekey
if not "%KEY%"=="" (
  > ".env" echo ANTHROPIC_API_KEY=%KEY%
  echo   Saved. You won't be asked again.
)
exit /b
