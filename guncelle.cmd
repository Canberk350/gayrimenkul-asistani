@echo off
rem Emlak Asistani guncellemesi: once yedek alir, hata olursa eski surume doner (scripts\update.mjs)
chcp 65001 >nul
cd /d "%~dp0"
node scripts\update.mjs %*
echo.
pause
