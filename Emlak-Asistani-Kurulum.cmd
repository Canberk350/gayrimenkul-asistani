@echo off
rem Emlak Asistani ilk kurulum: bos bir Windows 11'e her seyi indirip kurar (scripts\bootstrap.ps1).
rem Tek basina indirilip cift tiklanabilir; betigi GitHub'dan alir. Betik izni yalnizca bu calisma icin.
chcp 65001 >nul
title Emlak Asistani kurulumu
if exist "%~dp0scripts\bootstrap.ps1" powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\bootstrap.ps1" %*
if not exist "%~dp0scripts\bootstrap.ps1" powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$f = Join-Path $env:TEMP 'emlak-asistani-kurulum.ps1'; [Net.ServicePointManager]::SecurityProtocol = 'Tls12'; $u = 'https://raw.githubusercontent.com/Canberk350/gayrimenkul-asistani/'; $w = New-Object Net.WebClient; try { try { $w.DownloadFile($u + 'ai-media-automation/scripts/bootstrap.ps1', $f) } catch { $w.DownloadFile($u + 'main/scripts/bootstrap.ps1', $f) } } catch { Write-Host 'Kurulum dosyasi indirilemedi. Interneti kontrol edin.' -ForegroundColor Red; exit 1 }; & $f %*"
echo.
pause
