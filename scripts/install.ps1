# Emlak Asistanı kurulumu (kur.cmd çalıştırır). Tekrar çalıştırmak güvenlidir.
# Gereksinimleri kontrol eder, paketleri kurar, uygulamayı derler, masaüstü kısayolunu oluşturur
# ve eksikleri sade bir listeyle söyler. Hiçbir veriyi ve ofis klasörünü değiştirmez.
param([switch]$NoShortcut, [string]$ShortcutDir = "")

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$Problems = New-Object System.Collections.Generic.List[string]
$Warnings = New-Object System.Collections.Generic.List[string]

function Step($text) { Write-Host ""; Write-Host "> $text" -ForegroundColor Cyan }
function Ok($text) { Write-Host "  [tamam] $text" -ForegroundColor Green }
function Warn($text) { Write-Host "  [uyarı] $text" -ForegroundColor Yellow; $Warnings.Add($text) }
function Bad($text) { Write-Host "  [eksik] $text" -ForegroundColor Red; $Problems.Add($text) }
function Have($name) { return $null -ne (Get-Command $name -ErrorAction SilentlyContinue) }

Write-Host "Emlak Asistanı kurulumu" -ForegroundColor White
Write-Host "Klasör: $Root"

Step "Gereksinimler"
if (Have "node") {
  $v = (& node -v).TrimStart("v")
  if ([int]($v.Split(".")[0]) -ge 22) { Ok "Node.js $v" } else { Bad "Node.js $v eski. 22 veya üstü gerekli: https://nodejs.org (LTS)" }
} else { Bad "Node.js yok. https://nodejs.org adresinden LTS sürümünü kurun, sonra bu dosyayı yeniden çalıştırın." }
if (Have "npm") { Ok "npm $(& npm -v)" } else { Bad "npm yok (Node.js ile gelir)." }
if (Have "git") { Ok "git $((& git --version) -replace 'git version ','')" } else { Warn "git yok: uygulama çalışır ama guncelle.cmd çalışmaz. https://git-scm.com" }
if (-not (Test-Path (Join-Path $Root ".git"))) { Warn "Bu klasör git ile indirilmemiş: güncelleme için 'git clone' ile kurun." }
if ($Root -match "OneDrive") { Warn "Uygulama OneDrive içinde. Eşitleme derlemeyi yavaşlatabilir; C:\EmlakAsistani gibi bir yer daha iyi." }

Step "Yapay zeka programları ve Chrome (eksik olan kurulur)"
if ($Problems.Count -eq 0) { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "tools.ps1") | Out-Host }
$env:Path += ";" + (Join-Path $env:APPDATA "npm") + ";" + (Join-Path $env:LOCALAPPDATA "agy\bin") + ";" + (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links")
$ais = @(@{ cmd = "agy"; name = "Gemini (agy)" }, @{ cmd = "codex"; name = "ChatGPT (codex)" }, @{ cmd = "grok"; name = "Grok (grok)" })
$found = 0
foreach ($ai in $ais) {
  if (Have $ai.cmd) { $found++ } else { $Warnings.Add("$($ai.name) kurulamadı. Ayarlar ekranındaki 'Bilgisayara kur' ile yeniden deneyin.") }
}
if ($found -eq 0) { Bad "Hiçbir yapay zeka programı kurulamadı. En az biri gerekli." }
Write-Host "  Not: girişleri uygulamanın Ayarlar ekranından yapın." -ForegroundColor DarkGray

Step "Ofis klasörü"
$office = Get-Content (Join-Path $Root "config\office.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$officeRoot = if ($env:EMLAK_OFFICE_DIR) { $env:EMLAK_OFFICE_DIR } else { $office.root.Replace("{home}", $env:USERPROFILE) }
if (Test-Path $officeRoot) { Ok $officeRoot } else { Warn "Ofis klasörü bulunamadı: $officeRoot. Uygulama dosyasız çalışır; klasör oraya konunca kendiliğinden görür." }

if ($Problems.Count -gt 0) {
  Write-Host ""
  Write-Host "Kurulum durdu. Önce şunları tamamlayın:" -ForegroundColor Red
  $Problems | ForEach-Object { Write-Host "  - $_" }
  exit 1
}

Step "Açık uygulama"
# A running copy keeps native modules (better-sqlite3, Next's compiler) locked: npm ci would then
# stop half way and leave node_modules broken. Only our own server is stopped.
$port = (Get-Content (Join-Path $Root "config\app.json") -Raw | ConvertFrom-Json).port
if ($env:EMLAK_PORT) { $port = [int]$env:EMLAK_PORT }
$running = $null
try { $running = Invoke-RestMethod "http://127.0.0.1:$port/api/health" -TimeoutSec 3 } catch {}
if ($running -and $running.app -eq "emlak-asistani") {
  & taskkill.exe /PID $running.pid /T /F | Out-Null
  Start-Sleep -Seconds 2
  Ok "Açık olan Emlak Asistanı kapatıldı (kurulumdan sonra simgeyle açın)"
} elseif (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
  Write-Host "  $port portunu başka bir program kullanıyor. Kapatıp kurulumu tekrar çalıştırın." -ForegroundColor Red
  exit 1
} else {
  Ok "Açık değil"
}

Step "Paketler kuruluyor (birkaç dakika sürebilir)"
# --ignore-scripts: better-sqlite3 ships prebuilt Windows binaries and finds them itself, but npm
# would still run node-gyp for its binding.gyp, which demands Visual Studio even though it compiles
# nothing. No dependency needs an install script on Windows (only the macOS-only fsevents has one).
& npm ci --no-audit --no-fund --ignore-scripts
if ($LASTEXITCODE -ne 0) {
  # A half-removed node_modules (antivirus or Explorer holding a folder) usually clears on a retry.
  Write-Host "  İlk deneme olmadı, 5 saniye sonra bir kez daha deneniyor..." -ForegroundColor Yellow
  Start-Sleep -Seconds 5
  & npm ci --no-audit --no-fund --ignore-scripts
}
if ($LASTEXITCODE -ne 0) { Write-Host "Paketler kurulamadı. Uygulama ya da bir terminal açıksa kapatın, interneti kontrol edip kur.cmd'yi tekrar çalıştırın." -ForegroundColor Red; exit 1 }
Ok "Paketler kuruldu"

Step "Uygulama derleniyor"
& npm run build
if ($LASTEXITCODE -ne 0) { Write-Host "Derleme başarısız. Bu ekranın fotoğrafını Canberk'e gönderin." -ForegroundColor Red; exit 1 }
Ok "Derlendi"

Step "Veri klasörü"
$data = if ($env:EMLAK_DATA_DIR) { $env:EMLAK_DATA_DIR } else { Join-Path $env:LOCALAPPDATA "EmlakAsistani" }
foreach ($d in @("data", "backups", "logs")) { New-Item -ItemType Directory -Force (Join-Path $data $d) | Out-Null }
Ok "$data (sohbetler, yedekler ve loglar burada; güncelleme bunlara dokunmaz)"

if (-not $NoShortcut) {
  Step "Masaüstü kısayolu"
  $desktop = if ($ShortcutDir) { $ShortcutDir } else { [Environment]::GetFolderPath("Desktop") }
  $link = Join-Path $desktop "Emlak Asistanı.lnk"
  $shell = New-Object -ComObject WScript.Shell
  $s = $shell.CreateShortcut($link)
  $s.TargetPath = Join-Path $env:SystemRoot "System32\wscript.exe"
  $s.Arguments = '"' + (Join-Path $Root "scripts\launch.vbs") + '"'
  $s.WorkingDirectory = $Root
  $s.IconLocation = (Join-Path $Root "scripts\assets\emlak.ico") + ",0"
  $s.Description = "Emlak Asistanı'nı açar"
  $s.Save()
  Ok $link
}

Write-Host ""
if ($Warnings.Count -gt 0) {
  Write-Host "Kurulum tamamlandı, şu uyarılar var:" -ForegroundColor Yellow
  $Warnings | ForEach-Object { Write-Host "  - $_" }
} else {
  Write-Host "Kurulum tamamlandı." -ForegroundColor Green
}
Write-Host "Masaüstündeki 'Emlak Asistanı' simgesine çift tıklayarak açın."
Write-Host ""
Write-Host "İlk kurulumda son adım: Günlük Chrome (bir kez, 1-2 dakika)" -ForegroundColor Cyan
Write-Host "  Uygulama açılınca çıkan pencerede Kurulumu başlat'a basın; Chrome'da kırmızı çerçeveli üç yere tıklayın."
Write-Host "  Paylaşımlar böylece her gün kullandığınız Chrome'da, açık hesaplarınızla hazırlanır."
exit 0
