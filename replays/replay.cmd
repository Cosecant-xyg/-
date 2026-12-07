@echo off
rem Replay tool launcher: double-click = summary of all games, drag a .txt = full report.
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 18+ not found. Install Node.js first: https://nodejs.org/
  pause
  exit /b 1
)

if "%~1"=="" (
  node "%~dp0replay.js" --all
  echo.
  echo Tip: drag a .txt file onto replay.cmd, or run: replay.cmd ^<file.txt^>
  pause
) else (
  node "%~dp0replay.js" %*
  if errorlevel 1 pause
)

endlocal
