# Emlak Asistanı ilk kurulum (Emlak-Asistani-Kurulum.cmd çalıştırır).
# Boş bir Windows 11'e gereken her şeyi indirir ve kurar: Node.js, Git, yapay zeka programları,
# uygulamanın kendisi; sonra scripts\install.ps1 ile derler ve masaüstü kısayolunu açar.
# Tekrar çalıştırmak güvenlidir: kurulu olanı atlar. Ofis klasörüne ve verilere dokunmaz.
# -DryRun: hiçbir şey kurmadan ne yapacağını ve yedek indirme adreslerini gösterir.
param([string]$AppDir = "C:\EmlakAsistani", [switch]$DryRun)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$RepoUrl = "https://github.com/Canberk350/gayrimenkul-asistani.git"
$MinNode = 22
$Arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "arm64" } else { "x64" }
$UserAgent = @{ "User-Agent" = "EmlakAsistani-kurulum" }

$logDir = Join-Path $env:LOCALAPPDATA "EmlakAsistani\logs"
New-Item -ItemType Directory -Force $logDir | Out-Null
$Log = Join-Path $logDir ("kurulum-" + (Get-Date -Format "yyyy-MM-dd_HH.mm.ss") + ".txt")
Start-Transcript -Path $Log | Out-Null
$Warnings = New-Object System.Collections.Generic.List[string]

function Step($text) { Write-Host ""; Write-Host "> $text" -ForegroundColor Cyan }
function Ok($text) { Write-Host "  [tamam] $text" -ForegroundColor Green }
function Info($text) { Write-Host "  $text" -ForegroundColor Gray }
function Warn($text) { Write-Host "  [uyarı] $text" -ForegroundColor Yellow; $Warnings.Add($text) }
function Stop-Setup($text) {
  Write-Host ""
  Write-Host "Kurulum durdu: $text" -ForegroundColor Red
  Write-Host "Bu pencerenin fotoğrafını ya da şu dosyayı Canberk'e gönderin:" -ForegroundColor Red
  Write-Host "  $Log"
  Stop-Transcript | Out-Null
  exit 1
}
function Have($name) { return $null -ne (Get-Command $name -ErrorAction SilentlyContinue) }

# Programs installed a moment ago are not on this window's PATH yet: read it again from Windows.
function Update-PathFromSystem {
  $machine = [Environment]::GetEnvironmentVariable("Path", "Machine")
  $user = [Environment]::GetEnvironmentVariable("Path", "User")
  $extra = @(
    (Join-Path $env:ProgramFiles "nodejs"), (Join-Path $env:ProgramFiles "Git\cmd"),
    (Join-Path $env:APPDATA "npm"), (Join-Path $env:LOCALAPPDATA "agy\bin"),
    (Join-Path $env:LOCALAPPDATA "Microsoft\WindowsApps")
  )
  $env:Path = ((@($machine, $user) + $extra) | Where-Object { $_ }) -join ";"
}

function Get-NodeMajor {
  if (-not (Have "node")) { return 0 }
  try { return [int]((& node -v).TrimStart("v").Split(".")[0]) } catch { return 0 }
}

# winget ships with Windows 11 but on a brand-new install it may not be registered yet.
function Initialize-Winget {
  if (Have "winget") { return $true }
  try { Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe -ErrorAction Stop } catch {}
  Update-PathFromSystem
  return (Have "winget")
}

function Install-WithWinget($id) {
  if ($DryRun) { Info "(deneme) winget install --id $id"; return 0 }
  & winget install --id $id -e --source winget --silent --accept-source-agreements --accept-package-agreements --disable-interactivity
  $code = $LASTEXITCODE
  Update-PathFromSystem
  return $code
}

function Save-Download($url, $name) {
  $dest = Join-Path $env:TEMP $name
  $client = New-Object Net.WebClient
  $client.Headers.Add("User-Agent", "EmlakAsistani-kurulum")
  $client.DownloadFile($url, $dest)
  return $dest
}

function Assert-Hash($file, $expected) {
  $got = (Get-FileHash $file -Algorithm SHA256).Hash
  if ($got -ne $expected.ToUpper()) { Remove-Item $file -Force; Stop-Setup "İndirilen dosya bozuk ya da değiştirilmiş: $(Split-Path -Leaf $file)" }
}

# A per-machine installer asks Windows for permission: the "Evet / Hayır" window.
function Invoke-Elevated($file, $arguments) {
  Info "Bir 'Bu uygulamanın cihazınızda değişiklik yapmasına izin veriyor musunuz?' penceresi çıkarsa EVET'e basın."
  $p = Start-Process -FilePath $file -ArgumentList $arguments -Verb RunAs -Wait -PassThru
  Update-PathFromSystem
  return $p.ExitCode
}

# Fallback when winget is missing or fails: official downloads, checked against published SHA-256.
function Install-NodeDirect {
  $index = Invoke-RestMethod "https://nodejs.org/dist/index.json" -Headers $UserAgent
  $ver = ($index | Where-Object { $_.lts } | Select-Object -First 1).version
  $name = "node-$ver-$Arch.msi"
  $sums = (New-Object Net.WebClient).DownloadString("https://nodejs.org/dist/$ver/SHASUMS256.txt")
  $line = ($sums -split "`n") | Where-Object { $_ -match ("^([0-9a-f]{64})\s+" + [regex]::Escape($name) + "\s*$") } | Select-Object -First 1
  if (-not $line) { Stop-Setup "Node.js $ver için doğrulama bilgisi bulunamadı." }
  $hash = $line.Substring(0, 64)
  Info "Node.js $ver indiriliyor: https://nodejs.org/dist/$ver/$name"
  if ($DryRun) { Info "(deneme) sha256 $hash"; return }
  $msi = Save-Download "https://nodejs.org/dist/$ver/$name" $name
  Assert-Hash $msi $hash
  [void](Invoke-Elevated "msiexec.exe" "/i `"$msi`" /qn /norestart")
}

function Install-GitDirect {
  $rel = Invoke-RestMethod "https://api.github.com/repos/git-for-windows/git/releases/latest" -Headers $UserAgent
  $pattern = if ($Arch -eq "arm64") { '^Git-[\d.]+-arm64\.exe$' } else { '^Git-[\d.]+-64-bit\.exe$' }
  $asset = $rel.assets | Where-Object { $_.name -match $pattern } | Select-Object -First 1
  if (-not $asset) { Stop-Setup "Git kurulum dosyası bulunamadı." }
  Info "Git indiriliyor: $($asset.browser_download_url)"
  if ($DryRun) { Info "(deneme) $($asset.digest)"; return }
  $exe = Save-Download $asset.browser_download_url $asset.name
  if ($asset.digest -and $asset.digest -like "sha256:*") { Assert-Hash $exe $asset.digest.Substring(7) }
  [void](Invoke-Elevated $exe "/VERYSILENT /NORESTART /NOCANCEL /SP- /SUPPRESSMSGBOXES")
}

function Install-AgyDirect {
  # Official installer from Google's Antigravity site; installs to %LOCALAPPDATA%\agy\bin.
  $url = "https://antigravity.google/cli/install.ps1"
  Info "Antigravity CLI resmi kurulumla kuruluyor: $url"
  if ($DryRun) { return }
  $script = Save-Download $url "antigravity-install.ps1"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $script | Out-Host
  Update-PathFromSystem
}

Write-Host "Emlak Asistanı ilk kurulum" -ForegroundColor White
Write-Host "Her şey otomatik. 10-20 dakika sürebilir; bu pencereyi kapatmayın."
if ($DryRun) { Write-Host "(DENEME: hiçbir şey kurulmayacak)" -ForegroundColor Yellow }
Update-PathFromSystem

Step "Başlangıç kontrolleri"
$os = Get-CimInstance Win32_OperatingSystem
Ok "$($os.Caption) ($Arch)"
try { Invoke-WebRequest "https://github.com" -Method Head -UseBasicParsing -TimeoutSec 15 | Out-Null; Ok "İnternet var" }
catch { Stop-Setup "İnternete bağlanılamadı. Wi-Fi'ı kontrol edip dosyayı tekrar çalıştırın." }
$freeGb = [math]::Round((Get-PSDrive -Name ($AppDir.Substring(0, 1))).Free / 1GB, 1)
if ($freeGb -lt 3) { Stop-Setup "Diskte yeterli yer yok ($freeGb GB boş, en az 3 GB gerekli)." } else { Ok "Diskte $freeGb GB boş yer" }
$wingetOk = Initialize-Winget
if ($wingetOk) { Ok "winget (Windows'un program yükleyicisi) hazır" } else { Info "winget yok: programlar resmi sitelerinden indirilecek." }

Step "Node.js"
if ((Get-NodeMajor) -ge $MinNode) { Ok "Kurulu: $(& node -v)" }
else {
  if ($wingetOk) { [void](Install-WithWinget "OpenJS.NodeJS.LTS") }
  if (-not $DryRun -and (Get-NodeMajor) -lt $MinNode) { Install-NodeDirect }
  if ($DryRun) { Install-NodeDirect }
  if (-not $DryRun) {
    if ((Get-NodeMajor) -ge $MinNode) { Ok "Kuruldu: $(& node -v)" } else { Stop-Setup "Node.js kurulamadı." }
  }
}

Step "Git"
if (Have "git") { Ok "Kurulu: $((& git --version) -replace 'git version ','')" }
else {
  if ($wingetOk) { [void](Install-WithWinget "Git.Git") }
  if (-not $DryRun -and -not (Have "git")) { Install-GitDirect }
  if ($DryRun) { Install-GitDirect }
  if (-not $DryRun) {
    if (Have "git") { Ok "Kuruldu: $((& git --version) -replace 'git version ','')" } else { Stop-Setup "Git kurulamadı." }
  }
}

Step "Yapay zeka programları"
if (Have "agy") { Ok "Gemini (agy) kurulu" }
else {
  if ($wingetOk) { [void](Install-WithWinget "Google.AntigravityCLI") }
  if (-not $DryRun -and -not (Have "agy")) { Install-AgyDirect }
  if ($DryRun) { Install-AgyDirect }
  if (-not $DryRun) { if (Have "agy") { Ok "Gemini (agy) kuruldu" } else { Warn "Gemini (agy) kurulamadı. Diğer yapay zekalarla çalışır." } }
}
$npmPackages = @()
if (Have "codex") { Ok "ChatGPT (codex) kurulu" } else { $npmPackages += "@openai/codex" }
if (Have "grok") { Ok "Grok (grok) kurulu" } else { $npmPackages += "@xai-official/grok" }
if ($npmPackages.Count -gt 0) {
  Info "npm ile kuruluyor: $($npmPackages -join ', ')"
  if (-not $DryRun) {
    & npm install -g --no-audit --no-fund @npmPackages | Out-Host
    Update-PathFromSystem
    if (Have "codex") { Ok "ChatGPT (codex) hazır" } else { Warn "ChatGPT (codex) kurulamadı." }
    if (Have "grok") { Ok "Grok (grok) hazır" } else { Warn "Grok (grok) kurulamadı." }
  }
}
if (-not $DryRun -and -not ((Have "agy") -or (Have "codex") -or (Have "grok"))) { Stop-Setup "Hiçbir yapay zeka programı kurulamadı." }

Step "Uygulama"
if (Test-Path (Join-Path $AppDir ".git")) {
  # A re-run after a failed install must pick up the fix: fast-forward only, never over local changes.
  Info "Zaten indirilmiş: $AppDir. En yeni sürüm alınıyor."
  if (-not $DryRun) {
    $dirty = & git -C $AppDir status --porcelain
    if ($dirty) { Warn "$AppDir klasöründe değişiklik var, yeni sürüm alınmadı." }
    else {
      & git -C $AppDir pull --ff-only | Out-Host
      if ($LASTEXITCODE -eq 0) { Ok "Güncel" } else { Warn "Yeni sürüm alınamadı; eldeki sürümle devam ediliyor." }
    }
  }
}
elseif ((Test-Path $AppDir) -and (Get-ChildItem $AppDir -Force | Select-Object -First 1)) {
  Stop-Setup "$AppDir klasörü var ama içinde başka dosyalar var. Klasörün adını değiştirip tekrar deneyin."
}
else {
  Info "İndiriliyor: $RepoUrl -> $AppDir"
  if (-not $DryRun) {
    & git clone $RepoUrl $AppDir | Out-Host
    if ($LASTEXITCODE -ne 0) { Stop-Setup "Uygulama indirilemedi (git clone)." }
    Ok "İndirildi"
  }
}

Step "Ofis klasörü (emlak-ofisim)"
# The app looks in <home>\Desktop\emlak-ofisim. When the desktop the user sees is elsewhere
# (OneDrive moves it to ...\OneDrive\Desktop), point the app at the visible desktop instead.
$homeDesktop = Join-Path $env:USERPROFILE "Desktop"
$visibleDesktop = [Environment]::GetFolderPath("Desktop")
$office = Join-Path $visibleDesktop "emlak-ofisim"
if ($visibleDesktop.TrimEnd("\") -ne $homeDesktop.TrimEnd("\")) {
  Info "Masaüstü başka bir yerde ($visibleDesktop). Uygulamaya ofis klasörünün yeri bildiriliyor."
  if (-not $DryRun) { [Environment]::SetEnvironmentVariable("EMLAK_OFFICE_DIR", $office, "User") }
  $env:EMLAK_OFFICE_DIR = $office
}
if (Test-Path $office) { Ok $office }
else { Warn "emlak-ofisim klasörü masaüstünde yok. Klasörü masaüstüne koyun: $office (uygulama kendiliğinden görür)." }

Step "Derleme ve kısayol"
if ($DryRun) { Info "(deneme) $AppDir\scripts\install.ps1 çalıştırılacak" }
else {
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $AppDir "scripts\install.ps1") | Out-Host
  if ($LASTEXITCODE -ne 0) { Stop-Setup "Derleme adımı başarısız (yukarıdaki kırmızı yazılara bakın)." }
}

Write-Host ""
if ($Warnings.Count -gt 0) {
  Write-Host "Kurulum bitti, şu uyarılar var:" -ForegroundColor Yellow
  $Warnings | ForEach-Object { Write-Host "  - $_" }
} else {
  Write-Host "Kurulum bitti." -ForegroundColor Green
}
Write-Host ""
Write-Host "Şimdi:" -ForegroundColor White
Write-Host "  1. Uygulama birazdan tarayıcıda açılacak (sonra masaüstündeki 'Emlak Asistanı' simgesiyle açın)."
Write-Host "  2. Sol alttan Ayarlar'a girin ve her yapay zeka için 'Giriş yap'a basın."
Write-Host "Kurulum kaydı: $Log"
if (-not $DryRun) { Start-Process wscript.exe -ArgumentList ('"' + (Join-Path $AppDir "scripts\launch.vbs") + '"') }
Stop-Transcript | Out-Null
exit 0
