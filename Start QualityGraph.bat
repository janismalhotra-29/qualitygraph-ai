@echo off
title QualityGraph AI - keep this window open
cd /d "%~dp0frontend"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)

netstat -ano | findstr /r /c:":3000 .*LISTENING" >nul
if not errorlevel 1 (
  echo QualityGraph AI is already running. Opening it now.
  start "" http://localhost:3000
  timeout /t 4 >nul
  exit /b 0
)

if not exist "out\index.html" (
  echo Building the site once. This can take a few minutes.
  call npm install
  if errorlevel 1 goto failed
  call npm run build:site
  if errorlevel 1 goto failed
)

echo Keep this window open. Close it to stop the website.
start "" /min cmd /c "timeout /t 2 >nul & start http://localhost:3000"
node scripts\serve.mjs 3000
pause
exit /b 0

:failed
echo The site could not be built. Send a screenshot of this window to get help.
pause
exit /b 1
