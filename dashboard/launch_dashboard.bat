@echo off
setlocal
cd /d "%~dp0"
echo Starting EggSlick Coral eDNA Dashboard (LAN-accessible on port 5173)...
echo Keep this window open while using the dashboard. Press Ctrl+C to stop.
echo.
call npm.cmd run dev -- --host 0.0.0.0 --port 5173 --open
if errorlevel 1 (
  echo.
  echo Dashboard failed to start. See error above.
  pause
)
