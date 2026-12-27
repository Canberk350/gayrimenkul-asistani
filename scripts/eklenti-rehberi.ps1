# Günlük Chrome eklentisinin kurulum rehberi (src/lib/extension-guide.ts çalıştırır).
# Chrome bir programın eklenti kurmasına izin vermez; bu yüzden düğmelere kullanıcı basar. Rehber yalnızca
# uzantılar sayfasını açar, sıradaki düğmeyi kırmızı çerçeveyle gösterir ve klasör yolunu kutuya yazar.
# Her aşamada tek kelime yazar: opened, step1, step2, step3, enable, installed, managed, closed, timeout.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase,System.Windows.Forms,System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Windows.Forms;
namespace Emlak {
  public static class Win {
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint f);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    // As in src/lib/foreground.ts: first on top of the others, then to the front for the program that is there now.
    public static void ToFront(IntPtr h) {
      SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 0x43); SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x43);
      uint me = GetCurrentThreadId(), there = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero);
      bool joined = there != 0 && there != me && AttachThreadInput(me, there, true);
      try { BringWindowToTop(h); SetForegroundWindow(h); } finally { if (joined) AttachThreadInput(me, there, false); }
    }
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint f, uint t, out IntPtr r);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, System.Text.StringBuilder l, uint f, uint t, out IntPtr r);
    public static void SetText(IntPtr h, string s) { IntPtr r; SendMessageTimeout(h, 0x000C, IntPtr.Zero, s, 2, 2000, out r); }
    public static string GetText(IntPtr h) { IntPtr r; var b = new System.Text.StringBuilder(1024); SendMessageTimeout(h, 0x000D, (IntPtr)1024, b, 2, 2000, out r); return b.ToString(); }
    [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  }
  // Never takes the focus away from Chrome. The frame also lets every click through.
  public class Over : Form {
    public bool Through;
    public Over() { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x80 | (Through ? 0x80020 : 0); return p; } }
  }
}
'@
[void][Emlak.Win]::SetProcessDpiAwarenessContext([IntPtr](-4))
$A = [Windows.Automation.AutomationElement]
$All = [Windows.Automation.Condition]::TrueCondition
$extension = $env:EMLAK_EXTENSION; $id = $env:EMLAK_EXTENSION_ID
function Say($word) { [Console]::Out.WriteLine($word); [Console]::Out.Flush() }
function Where-Is($property, $value) { New-Object Windows.Automation.PropertyCondition($property, $value) }
function Find($root, $autoId) { try { $root.FindFirst('Descendants', (Where-Is $A::AutomationIdProperty $autoId)) } catch { $null } }
function Get-ChromeWindows {
  $pids = @(Get-Process chrome -ErrorAction SilentlyContinue | ForEach-Object Id)
  foreach ($w in $A::RootElement.FindAll('Children', (Where-Is $A::ClassNameProperty 'Chrome_WidgetWin_1'))) {
    try { if ($pids -contains $w.Current.ProcessId -and $w.Current.NativeWindowHandle) { $w } } catch { }
  }
}

$before = @(Get-ChromeWindows | ForEach-Object { $_.Current.NativeWindowHandle })
$arguments = @('--new-window', 'about:blank')
if ($env:EMLAK_PROFILE) { $arguments = @("--user-data-dir=`"$env:EMLAK_PROFILE`"", '--no-first-run', '--no-default-browser-check') + $arguments } # tests only
if ($env:EMLAK_PROFILE_NAME) { $arguments = @("--profile-directory=`"$env:EMLAK_PROFILE_NAME`"") + $arguments } # whose Chrome, when there are several
Start-Process $env:EMLAK_CHROME -ArgumentList $arguments
Say 'opened'

$red = [Drawing.Color]::FromArgb(220, 38, 38)
$frame = New-Object Emlak.Over; $frame.Through = $true; $frame.BackColor = $red; $frame.Opacity = 0.95
$note = New-Object Emlak.Over; $note.BackColor = $red
$text = New-Object Windows.Forms.Label; $text.ForeColor = [Drawing.Color]::White; $text.BackColor = $red; $text.TextAlign = 'MiddleLeft'
$quit = New-Object Windows.Forms.Button; $quit.Text = 'Vazgeç'; $quit.BackColor = [Drawing.Color]::White; $quit.FlatStyle = 'Flat'
$note.Controls.Add($text); $note.Controls.Add($quit)

$s = @{ Window = $null; Handle = [IntPtr]::Zero; Going = $false; Word = 'opened'; Result = $null; Place = ''; End = (Get-Date).AddMinutes(10); Done = $null; Asked = $false; Loading = Get-Date; Off = Get-Date }
function Stop-Guide($word) { if (-not $s.Result) { $s.Result = $word; $note.Close() } }
$quit.Add_Click({ Stop-Guide 'closed' })

# target: the button on screen, or nothing: then the note stands at the top of the window.
function Show-Note($message, $target) {
  $w = $s.Window.Current.BoundingRectangle
  $k = [Math]::Max(1, [Emlak.Win]::GetDpiForWindow($s.Handle) / 96)
  $r = if ($target) { $target.Current.BoundingRectangle } else { $null }
  if ($r -and ($r.IsEmpty -or $r.Width -lt 4)) { $r = $null }
  $front = [Emlak.Win]::GetAncestor([Emlak.Win]::GetForegroundWindow(), 3)
  $visible = $r -and ($front -eq $s.Handle -or $front -eq $note.Handle)
  $place = "$message|$visible|$(if ($r) { "$($r.X),$($r.Y),$($r.Width)" })|$($w.X),$($w.Y),$($w.Width)"
  if ($place -eq $s.Place) { return }
  $s.Place = $place
  $width = [int](430 * $k); $height = [int](132 * $k); $gap = [int](14 * $k)
  $text.Font = New-Object Drawing.Font('Segoe UI', [single](19 * $k), [Drawing.FontStyle]::Bold, [Drawing.GraphicsUnit]::Pixel)
  $text.Text = $message
  $text.SetBounds([int](16 * $k), [int](8 * $k), $width - [int](32 * $k), [int](80 * $k))
  $quit.Font = New-Object Drawing.Font('Segoe UI', [single](14 * $k), [Drawing.FontStyle]::Regular, [Drawing.GraphicsUnit]::Pixel)
  $quit.SetBounds($width - [int](106 * $k), $height - [int](40 * $k), [int](92 * $k), [int](30 * $k))
  if ($r) { $x = $r.X + $r.Width / 2 - $width / 2; $y = $r.Y + $r.Height + $gap * 2 } else { $x = $w.X + $w.Width / 2 - $width / 2; $y = $w.Y + 130 * $k }
  $area = [Windows.Forms.Screen]::FromHandle($s.Handle).WorkingArea
  if ($r -and $y + $height -gt $area.Bottom) { $y = $r.Y - $height - $gap * 2 }
  $x = [Math]::Max($area.X + 8, [Math]::Min($x, $area.Right - $width - 8)); $y = [Math]::Max($area.Y + 8, [Math]::Min($y, $area.Bottom - $height - 8))
  $note.SetBounds([int]$x, [int]$y, $width, $height)
  if ($visible) {
    $m = [int](9 * $k); $t = [int](5 * $k)
    $fw = [int]$r.Width + 2 * $m; $fh = [int]$r.Height + 2 * $m
    $region = New-Object Drawing.Region((New-Object Drawing.Rectangle(0, 0, $fw, $fh)))
    $region.Exclude((New-Object Drawing.Rectangle($t, $t, ($fw - 2 * $t), ($fh - 2 * $t))))
    $frame.Region = $region
    $frame.SetBounds([int]$r.X - $m, [int]$r.Y - $m, $fw, $fh)
    if (-not $frame.Visible) { $frame.Show() }
  } elseif ($frame.Visible) { $frame.Hide() }
}
function Step($word, $message, $target) {
  if ($s.Word -ne $word) { $s.Word = $word; Say $word }
  Show-Note $message $target
}
function Get-Dialog {
  $c = Where-Is $A::ClassNameProperty '#32770'
  $d = $s.Window.FindFirst('Children', $c)
  if ($d) { return $d }
  foreach ($top in $A::RootElement.FindAll('Children', $c)) {
    if ([Emlak.Win]::GetAncestor([IntPtr]$top.Current.NativeWindowHandle, 3) -eq $s.Handle) { return $top }
  }
}

# The card shows the extension's id as text ("Kimlik: …"); its switch is found by going up from there.
function Get-Switch {
  $walker = [Windows.Automation.TreeWalker]::ControlViewWalker
  foreach ($t in $s.Window.FindAll('Descendants', (Where-Is $A::ControlTypeProperty ([Windows.Automation.ControlType]::Text)))) {
    if ($t.Current.Name -notmatch $id) { continue }
    for ($up = $walker.GetParent($t); $up; $up = $walker.GetParent($up)) {
      $found = Find $up 'enableToggle'
      if ($found) { return $found }
    }
  }
}

function Look {
  if ($s.Done) { if ((Get-Date) -gt $s.Done) { Stop-Guide 'installed' }; return }
  if ((Get-Date) -gt $s.End) { return Stop-Guide 'timeout' }
  if (-not $s.Window) {
    $new = @(Get-ChromeWindows | Where-Object { $before -notcontains $_.Current.NativeWindowHandle })
    if ($new.Count) { $s.Window = $new[0]; $s.Handle = [IntPtr]$new[0].Current.NativeWindowHandle; [Emlak.Win]::ToFront($s.Handle) }
    return
  }
  if (-not [Emlak.Win]::IsWindow($s.Handle)) { return Stop-Guide 'closed' }

  $dialog = Get-Dialog
  if ($dialog) {
    $box = $dialog.FindAll('Descendants', (Where-Is $A::ClassNameProperty 'Edit')) | Where-Object { $_.Current.AutomationId -in '1152', '1148' } | Select-Object -First 1
    $ok = $dialog.FindAll('Descendants', (Where-Is $A::ClassNameProperty 'Button')) | Where-Object { $_.Current.AutomationId -eq '1' } | Select-Object -First 1
    if ($box -and $ok) {
      $h = [IntPtr]$box.Current.NativeWindowHandle
      if ([Emlak.Win]::GetText($h) -ne $extension) { [Emlak.Win]::SetText($h, $extension) }
      if ([Emlak.Win]::GetText($h) -ne $extension) { return }
      $s.Loading = (Get-Date).AddSeconds(5)
      return Step 'step3' "Adım 3 / 3`nKlasörü biz yazdık. Buna tıklayın: $($ok.Current.Name -replace '&')" $ok
    }
    if ($frame.Visible) { $frame.Hide(); $s.Place = '' } # still opening
    return
  }

  $mode = Find $s.Window 'devMode'
  if (-not $mode) {
    $bar = $s.Window.FindFirst('Descendants', (Where-Is $A::ClassNameProperty 'OmniboxViewViews'))
    if (-not $bar) { return Show-Note "Chrome'da her gün kullandığınız hesabı seçin." $null }
    if ($s.Going) { if ((Get-Date) -gt $s.Going) { Show-Note 'Uzantılar sayfası kapandı. Vazgeç''e basıp yeniden başlayın.' $null }; return }
    if ([Emlak.Win]::GetForegroundWindow() -ne $s.Handle) {
      # Asked for once more and no further: the user may be writing somewhere else right now.
      if (-not $s.Asked) { $s.Asked = $true; [Emlak.Win]::ToFront($s.Handle) }
      return Show-Note 'Bu Chrome penceresine bir kez tıklayın.' $null
    }
    $bar.SetFocus(); Start-Sleep -Milliseconds 150
    $bar.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('chrome://extensions')
    Start-Sleep -Milliseconds 150
    # Enter goes to this window's own address bar or nowhere.
    if ([Emlak.Win]::GetForegroundWindow() -eq $s.Handle -and $bar.Current.HasKeyboardFocus) {
      [Emlak.Win]::keybd_event(13, 0x1C, 0, [UIntPtr]::Zero); [Emlak.Win]::keybd_event(13, 0x1C, 2, [UIntPtr]::Zero)
      $s.Going = (Get-Date).AddSeconds(8)
    }
    return
  }
  $s.Going = (Get-Date).AddSeconds(3)

  $switch = Get-Switch
  if ($switch) {
    if ($switch.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern).Current.ToggleState -ne 'On') { return Step 'enable' "Eklenti kapalı duruyor.`nAçmak için buna tıklayın." $switch }
    Show-Note 'Tamam, eklenti kuruldu.' $null
    $note.BackColor = $text.BackColor = [Drawing.Color]::FromArgb(22, 130, 70); $quit.Visible = $false
    $s.Done = (Get-Date).AddSeconds(1.5)
    return
  }
  $on = $mode.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern).Current.ToggleState -eq 'On'
  # Just pressed, the switch reads as off again for a moment: a second click would undo the first.
  if ($on) { $s.Off = (Get-Date).AddSeconds(3) } elseif ((Get-Date) -lt $s.Off) { return }
  # Accounts of a company or school can have this switched off for good.
  if (-not $on -and -not $mode.Current.IsEnabled) { return Stop-Guide 'managed' }
  if (-not $on) { return Step 'step1' "Adım 1 / 3`nBuna bir kez tıklayın: $($mode.Current.Name)" $mode }
  if ((Get-Date) -lt $s.Loading) { return Show-Note 'Eklenti yükleniyor…' $null }
  $load = Find $s.Window 'loadUnpacked'
  if ($load) { return Step 'step2' "Adım 2 / 3`nŞimdi buna tıklayın: $($load.Current.Name)" $load }
}

$timer = New-Object Windows.Forms.Timer; $timer.Interval = 350
# The page changes under our hands; a look that fails is simply taken again.
$timer.Add_Tick({ $timer.Stop(); try { Look } catch { [Console]::Error.WriteLine("$($_.InvocationInfo.ScriptLineNumber): $_") }; if (-not $s.Result) { $timer.Start() } })
# Started without a window of its own (windowsHide), Windows would hide the first window too.
$note.Add_Shown({ [void][Emlak.Win]::ShowWindow($note.Handle, 4); if ($env:EMLAK_DEBUG) { Say "note:$([Emlak.Win]::IsWindowVisible($note.Handle))" }; $timer.Start() })
$note.SetBounds(-4000, -4000, 10, 10)
[Windows.Forms.Application]::Run($note)
Say $(if ($s.Result) { $s.Result } else { 'closed' })
