@echo off
setlocal
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 18.18+ required. https://nodejs.org/
  pause
  exit /b 1
)
node.exe "%~dp0scripts\menu.mjs"
if errorlevel 1 pause
