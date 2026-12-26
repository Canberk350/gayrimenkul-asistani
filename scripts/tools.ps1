# Uygulamanın kullandığı programları kurar: Gemini (agy), ChatGPT (codex), Grok (grok) ve Google Chrome.
# kur.cmd, ilk kurulum, guncelle.cmd ve Ayarlar'daki "Bilgisayara kur" düğmesi çalıştırır. Kurulu olanı atlar.
# Tarayıcıyı yapay zeka adına uygulama kullanır (playwright-core, paketlerle gelir); ayrıca eklenti gerekmez.
# -Only agy|codex|grok|chrome: yalnızca biri. -DryRun: hiçbir şey kurmadan ne yapacağını gösterir.
param([ValidateSet("", "agy", "codex", "grok", "chrome")][string]$Only = "", [switch]$DryRun)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Ok($text) { Write-Host "  [tamam] $text" -ForegroundColor Green }
function Info($text) { Write-Host "  $text" -ForegroundColor Gray }
function Warn($text) { Write-Host "  [uyarı] $text" -ForegroundColor Yellow }

function Update-ToolPath {
  $dirs = @(
    [Environment]::GetEnvironmentVariable("Path", "Machine"), [Environment]::GetEnvironmentVariable("Path", "User"), $env:Path,
    (Join-Path $env:ProgramFiles "nodejs"), (Join-Path $env:APPDATA "npm"), (Join-Path $env:LOCALAPPDATA "agy\bin"),
    (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links"), (Join-Path $env:LOCALAPPDATA "Microsoft\WindowsApps")
  )
  $env:Path = (($dirs -join ";") -split ";" | Where-Object { $_ } | Select-Object -Unique) -join ";"
}
function Have($name) { return $null -ne (Get-Command $name -ErrorAction SilentlyContinue) }
function Test-Chrome {
  foreach ($root in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA)) {
    if ($root -and (Test-Path (Join-Path $root "Google\Chrome\Application\chrome.exe"))) { return $true }
  }
  return $false
}

function Install-WithWinget($id) {
  if (-not (Have "winget")) { return }
  if ($DryRun) { Info "(deneme) winget install --id $id"; return }
  & winget install --id $id -e --source winget --silent --accept-source-agreements --accept-package-agreements --disable-interactivity | Out-Host
  Update-ToolPath
}
function Save-Download($url, $name) {
  $dest = Join-Path $env:TEMP $name
  (New-Object Net.WebClient).DownloadFile($url, $dest)
  return $dest
}

function Install-Agy {
  Install-WithWinget "Google.AntigravityCLI"
  if ((Have "agy") -and -not $DryRun) { return }
  $url = "https://antigravity.google/cli/install.ps1" # Google's own installer
  Info "Google'ın kurulumuyla: $url"
  if ($DryRun) { return }
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Save-Download $url "antigravity-install.ps1") | Out-Host
}
function Install-Npm($package) {
  if (-not (Have "npm")) { throw "npm yok (Node.js ile gelir)" }
  Info "npm ile: $package"
  if ($DryRun) { return }
  & npm install -g --no-audit --no-fund $package | Out-Host
}
function Install-Chrome {
  Info "'Bu uygulamanın değişiklik yapmasına izin veriyor musunuz?' penceresi çıkarsa EVET'e basın."
  Install-WithWinget "Google.Chrome"
  if ((Test-Chrome) -and -not $DryRun) { return }
  $url = "https://dl.google.com/dl/chrome/install/googlechromestandaloneenterprise64.msi"
  Info "Google'dan: $url"
  if ($DryRun) { return }
  $msi = Save-Download $url "chrome-kurulum.msi"
  $signature = Get-AuthenticodeSignature $msi
  if ($signature.Status -ne "Valid" -or $signature.SignerCertificate.Subject -notmatch "O=Google LLC") { Remove-Item $msi -Force; throw "indirilen dosya Google imzalı değil" }
  [void](Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /qn /norestart" -Verb RunAs -Wait -PassThru)
}

$tools = @(
  @{ id = "agy"; name = "Gemini (agy)"; have = { Have "agy" }; install = { Install-Agy } },
  @{ id = "codex"; name = "ChatGPT (codex)"; have = { Have "codex" }; install = { Install-Npm "@openai/codex" } },
  @{ id = "grok"; name = "Grok (grok)"; have = { Have "grok" }; install = { Install-Npm "@xai-official/grok" } },
  @{ id = "chrome"; name = "Google Chrome"; have = { Test-Chrome }; install = { Install-Chrome } }
)
Update-ToolPath
$missing = 0
foreach ($tool in $tools) {
  if ($Only -and $tool.id -ne $Only) { continue }
  $there = & $tool.have
  if ($there -and -not $DryRun) { Ok "$($tool.name) kurulu"; continue }
  Write-Host "  $($tool.name) kuruluyor$(if ($there) { ' (zaten var, deneme)' })..."
  # One that fails must not stop the others.
  try { & $tool.install } catch { Warn "$($tool.name): $($_.Exception.Message)" }
  Update-ToolPath
  if ($DryRun) { continue }
  if (& $tool.have) { Ok "$($tool.name) kuruldu" } else { Warn "$($tool.name) kurulamadı. İnterneti kontrol edip Ayarlar'dan yeniden deneyin."; $missing++ }
}
exit $missing
