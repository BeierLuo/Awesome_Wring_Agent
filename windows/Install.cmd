@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
if errorlevel 1 (
  echo.
  echo Installation failed. Please copy the error above when reporting the problem.
  pause
  exit /b 1
)
echo.
echo Installation completed. Open Caret Windows Preview from your desktop.
pause
