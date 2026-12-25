@echo off
rem Emlak Asistani kurulumu: scripts\install.ps1 (yalnizca bu calisma icin betik izni verilir)
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1" %*
echo.
pause
