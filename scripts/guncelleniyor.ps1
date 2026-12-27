# Güncelleme sürerken görünen küçük pencere (scripts\launch.mjs açar ve iş bitince kapatır).
# Yalnızca bilgi verir: kapatılırsa güncelleme arkada sürer. launch.mjs biterse kendisi de kapanır.
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -Namespace Emlak -Name Splash -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][Emlak.Splash]::SetProcessDPIAware()
[Windows.Forms.Application]::EnableVisualStyles()
$g = [Drawing.Graphics]::FromHwnd([IntPtr]::Zero); $k = $g.DpiX / 96; $g.Dispose()
function Px($n) { [int]($n * $k) }
$form = New-Object Windows.Forms.Form
$form.Text = 'Emlak Asistanı'; $form.BackColor = [Drawing.Color]::White; $form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedSingle'; $form.MaximizeBox = $false; $form.AutoScaleMode = 'None'
$form.ClientSize = New-Object Drawing.Size((Px 460), (Px 190))
$icon = Get-ChildItem (Join-Path $PSScriptRoot 'assets') -Filter *.ico -ErrorAction SilentlyContinue | Select-Object -First 1
if ($icon) { $form.Icon = New-Object Drawing.Icon($icon.FullName) }
function Add-Text($text, $top, $height, $size, $style, $color) {
  $l = New-Object Windows.Forms.Label
  $l.Text = $text; $l.SetBounds((Px 28), (Px $top), (Px 404), (Px $height)); $l.ForeColor = $color
  $l.Font = New-Object Drawing.Font('Segoe UI', [single](Px $size), [Drawing.FontStyle]::$style, [Drawing.GraphicsUnit]::Pixel)
  $form.Controls.Add($l)
}
Add-Text 'Emlak Asistanı güncelleniyor' 22 34 23 'Bold' ([Drawing.Color]::FromArgb(20, 30, 36))
Add-Text "Yeni sürüm hazırlanıyor, birkaç dakika sürebilir.`nBitince uygulama kendiliğinden açılır." 62 56 16 'Regular' ([Drawing.Color]::FromArgb(80, 95, 104))
$bar = New-Object Windows.Forms.ProgressBar
$bar.Style = 'Marquee'; $bar.MarqueeAnimationSpeed = 25; $bar.SetBounds((Px 28), (Px 140), (Px 404), (Px 14))
$form.Controls.Add($bar)
$owner = [int]$env:EMLAK_OWNER
$timer = New-Object Windows.Forms.Timer; $timer.Interval = 1000
$timer.Add_Tick({ if ($owner -and -not (Get-Process -Id $owner -ErrorAction SilentlyContinue)) { $form.Close() } })
# Started hidden, Windows would hide the first window too.
$form.Add_Shown({ [void][Emlak.Splash]::ShowWindow($form.Handle, 5); $form.Activate(); $timer.Start() })
[Windows.Forms.Application]::Run($form)
