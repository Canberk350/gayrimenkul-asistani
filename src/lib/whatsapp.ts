import { spawn, type ChildProcess } from "node:child_process";
import { log } from "./log";
import type { PublishStatus } from "./publish";
import { pathsForDialog } from "./shares";

// Adds the files to a WhatsApp message by itself: opens the chat with the text ready, waits until
// that text stands in a message box, and pastes there. The box is found by our own text, so the
// file cannot land in another chat. The only keys ever pressed are Ctrl+V: "Gönder" is the user's.
// Buttons are read and pressed through Windows' accessibility interface, not by screen position.

export interface AttachJob {
  shareId: number;
  url: string;
  files: string[];
  text: string;
  /** False when the user still has to choose the person in WhatsApp. */
  hasPhone: boolean;
  /** Set for WhatsApp Status: the interface names to press, and the ones never to press. */
  status?: StatusNames;
}

export interface StatusNames {
  status: string[];
  add: string[];
  media: string[];
}

/** Whatever config says, a button with one of these in its name is not pressed. */
const NEVER = ["gönder", "paylaş", "yayınla", "send", "share", "post"];

const WAIT_MS = { phone: 30_000, choose: 90_000 };

// ASCII only. Values come in environment variables, never inside the script. Prints one word per stage.
const SHARED = String.raw`$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type -Namespace Emlak -Name Win -MemberDefinition '
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);
[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint f, uint t, out IntPtr r);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'
$A=[Windows.Automation.AutomationElement]
$edits=New-Object Windows.Automation.PropertyCondition($A::ControlTypeProperty,[Windows.Automation.ControlType]::Edit)
function Get-Plain($s) { [regex]::Replace([string]$s,'[^\p{L}\p{N}]','') }
function Get-Text($e) { try { $e.GetCurrentPattern([Windows.Automation.TextPattern]::Pattern).DocumentRange.GetText(-1) } catch { '' } }
function Get-Boxes {
  foreach ($w in $A::RootElement.FindAll('Children',[Windows.Automation.Condition]::TrueCondition)) {
    try {
      if ($w.Current.Name -notmatch 'WhatsApp') { continue }
      foreach ($e in $w.FindAll('Descendants',$edits)) { [pscustomobject]@{ El=$e; Id=($e.GetRuntimeId() -join '.'); Win=$w } }
    } catch { }
  }
}
function Test-Focused($e) { try { [Windows.Automation.Automation]::Compare($A::FocusedElement,$e) } catch { $false } }
function Set-Files { $f = ConvertFrom-Json $env:EMLAK_FILES; Set-Clipboard -LiteralPath ([string[]]@($f)) }
`;

const MESSAGE = SHARED + String.raw`$want = Get-Plain $env:EMLAK_TEXT
if (-not $want) { throw 'no text' }
Set-Files
# The same text may be left over in a chat from an earlier try; that chat is not taken for the new one.
$old = @(Get-Boxes | Where-Object { (Get-Plain (Get-Text $_.El)) -eq $want } | ForEach-Object Id)
Start-Process $env:EMLAK_URL
[Console]::Out.WriteLine('opened')
$until = (Get-Date).AddMilliseconds([int]$env:EMLAK_WAIT)
$box = $null; $steady = 0
while (-not $box -and (Get-Date) -lt $until) {
  Start-Sleep -Milliseconds 400
  $hit = @(Get-Boxes | Where-Object { (Get-Plain (Get-Text $_.El)) -eq $want })[0]
  if (-not $hit) { $steady = 0; continue }
  $needed = 2
  if ($env:EMLAK_PHONE -ne '1' -and $old -contains $hit.Id) {
    $needed = 6
    if (-not (Test-Focused $hit.El)) { $steady = 0; continue }
  }
  $steady++
  if ($steady -ge $needed) { $box = $hit }
}
if (-not $box) { [Console]::Out.WriteLine('notfound'); exit 0 }
$before = @(Get-Boxes | ForEach-Object Id)
$ready = $false
for ($i = 0; $i -lt 10 -and -not $ready; $i++) {
  try {
    $h = [IntPtr]$box.Win.Current.NativeWindowHandle
    if ($h -ne [IntPtr]::Zero) { [void][Emlak.Win]::SetForegroundWindow([Emlak.Win]::GetAncestor($h, 3)) }
    $box.El.SetFocus()
  } catch { }
  Start-Sleep -Milliseconds 200
  $held = 0x10,0x11,0x12,0x5B,0x5C | Where-Object { [Emlak.Win]::GetAsyncKeyState($_) -band 0x8000 }
  $ready = -not $held -and (Test-Focused $box.El)
}
if (-not $ready) { [Console]::Out.WriteLine('nofocus'); exit 0 }
Set-Files
if (-not (Test-Focused $box.El)) { [Console]::Out.WriteLine('nofocus'); exit 0 }
[Emlak.Win]::keybd_event(0x11,0,0,[UIntPtr]::Zero)
[Emlak.Win]::keybd_event(0x56,0,0,[UIntPtr]::Zero)
[Emlak.Win]::keybd_event(0x56,0,2,[UIntPtr]::Zero)
[Emlak.Win]::keybd_event(0x11,0,2,[UIntPtr]::Zero)
# The preview brings its own box for the caption.
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 400
  $new = @(Get-Boxes | Where-Object { $before -notcontains $_.Id })
  if ($new.Count -eq 0) { continue }
  Start-Sleep -Milliseconds 600
  $caption = @(Get-Boxes | Where-Object { $before -notcontains $_.Id -and (Get-Plain (Get-Text $_.El)) -eq $want }).Count -gt 0
  if ($caption) { [Console]::Out.WriteLine('attached') } else { Set-Clipboard -Value $env:EMLAK_TEXT; [Console]::Out.WriteLine('nocaption') }
  exit 0
}
[Console]::Out.WriteLine('unsure')`;

/**
 * WhatsApp Status: opens "Durum", the menu for photos and videos, and gives the file to the window
 * that asks for it. Buttons are pressed only by the names in config, and never one that sends.
 */
const STATUS = SHARED + String.raw`$names = ConvertFrom-Json $env:EMLAK_NAMES
function Get-Named($type, $list) {
  $c = New-Object Windows.Automation.PropertyCondition($A::ControlTypeProperty,[Windows.Automation.ControlType]::$type)
  foreach ($w in $A::RootElement.FindAll('Children',[Windows.Automation.Condition]::TrueCondition)) {
    try { if ($w.Current.Name -notmatch 'WhatsApp') { continue }; $all = $w.FindAll('Descendants',$c) } catch { continue }
    foreach ($e in $all) { try { if (@($list) -contains $e.Current.Name -and $e.Current.IsEnabled) { return $e } } catch { } }
  }
}
function Wait-For($seconds, $find) {
  $end = (Get-Date).AddSeconds($seconds)
  do { $r = & $find; if ($r) { return $r }; Start-Sleep -Milliseconds 300 } while ((Get-Date) -lt $end)
}
function Press($e, $pattern, $method) {
  foreach ($bad in $names.never) { if ($e.Current.Name.IndexOf($bad,[StringComparison]::OrdinalIgnoreCase) -ge 0) { throw 'refused' } }
  $e.GetCurrentPattern($pattern::Pattern).$method()
}
function Get-Dialog {
  $c = New-Object Windows.Automation.PropertyCondition($A::ClassNameProperty,'#32770')
  $top = @($A::RootElement.FindAll('Children',[Windows.Automation.Condition]::TrueCondition) | Where-Object { try { $_.Current.Name -match 'WhatsApp' } catch { $false } })
  $pids = @($top | ForEach-Object { $_.Current.ProcessId })
  $all = @($A::RootElement.FindAll('Children',$c) | Where-Object { $pids -contains $_.Current.ProcessId })
  foreach ($w in $top) { $all += @($w.FindAll('Descendants',$c)) }
  foreach ($d in $all) {
    $edit = $null; $ok = $null
    foreach ($e in $d.FindAll('Descendants',[Windows.Automation.Condition]::TrueCondition)) {
      if ($e.Current.AutomationId -eq '1148' -and $e.Current.ClassName -eq 'Edit') { $edit = $e }
      if ($e.Current.AutomationId -eq '1' -and $e.Current.ClassName -eq 'Button') { $ok = $e }
    }
    if ($edit -and $ok) { return [pscustomobject]@{ Edit=[IntPtr]$edit.Current.NativeWindowHandle; Ok=[IntPtr]$ok.Current.NativeWindowHandle } }
  }
}
Set-Clipboard -Value $env:EMLAK_PATHS
Start-Process $env:EMLAK_URL
[Console]::Out.WriteLine('opened')
$tab = Wait-For 30 { Get-Named 'Button' $names.status }
if (-not $tab) { [Console]::Out.WriteLine('nostatus'); exit 0 }
$add = Get-Named 'Button' $names.add
if (-not $add) { Press $tab ([Windows.Automation.TogglePattern]) 'Toggle'; $add = Wait-For 8 { Get-Named 'Button' $names.add } }
if (-not $add) { [Console]::Out.WriteLine('nostatus'); exit 0 }
$before = @(Get-Boxes | ForEach-Object Id)
Press $add ([Windows.Automation.ExpandCollapsePattern]) 'Expand'
$item = Wait-For 6 { Get-Named 'MenuItem' $names.media }
if (-not $item) { [Console]::Out.WriteLine('nostatus'); exit 0 }
Press $item ([Windows.Automation.InvokePattern]) 'Invoke'
$dialog = Wait-For 12 { Get-Dialog }
if (-not $dialog) { [Console]::Out.WriteLine('nostatus'); exit 0 }
$r = [IntPtr]::Zero
[void][Emlak.Win]::SendMessageTimeout($dialog.Edit, 0x000C, [IntPtr]::Zero, $env:EMLAK_PATHS, 2, 3000, [ref]$r)
Start-Sleep -Milliseconds 300
[void][Emlak.Win]::PostMessage($dialog.Ok, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
$box = Wait-For 20 { Get-Boxes | Where-Object { $before -notcontains $_.Id } | Select-Object -First 1 }
if ($box -and -not (Get-Dialog)) { [Console]::Out.WriteLine('statusready') } else { [Console]::Out.WriteLine('statusunsure') }`;

const BY_HAND = "WhatsApp'ta mesaj kutusuna tıklayıp Ctrl + V'ye basın.";

/** What the last word of the script means for the user. */
export function attachResult(word: string): Pick<PublishStatus, "state" | "text"> {
  switch (word) {
    case "attached": return { state: "ready", text: "Dosya ve metin hazır. WhatsApp'ta kişiyi kontrol edin; Gönder'e siz basın." };
    case "nocaption": return { state: "ready", text: "Dosya eklendi ve metin kopyalandı. Açıklama kutusu boşsa Ctrl + V'ye basın, sonra Gönder'e siz basın." };
    case "unsure": return { state: "stopped", text: `Dosyanın eklendiği görülemedi. WhatsApp'a bakın; dosya yoksa ${BY_HAND.replace("WhatsApp'ta m", "m")}` };
    case "notfound": return { state: "stopped", text: `Sohbet açılmadı ya da kişi seçilmedi. Kişiyi seçtikten sonra ${BY_HAND.replace("WhatsApp'ta m", "m")}` };
    case "statusready": return { state: "ready", text: "Dosya Durum'a hazır. WhatsApp'ta kontrol edip gönder okuna siz basın." };
    case "statusunsure": return { state: "stopped", text: "Dosyanın eklendiği görülemedi. WhatsApp'a bakın; dosya yoksa aşağıdaki adımları izleyin." };
    case "nostatus": return { state: "stopped", text: "WhatsApp'ta Durum ekranı açılamadı. Aşağıdaki adımları izleyin." };
    default: return { state: "stopped", text: `Dosya kendiliğinden eklenemedi. ${BY_HAND}` };
  }
}

export function createAttacher() {
  let status: PublishStatus | null = null;
  let child: ChildProcess | null = null;

  return {
    status: () => status,
    clear: () => { child?.kill(); child = null; status = null; },
    /** Resolves once WhatsApp was opened; the rest goes on in the background and shows in status(). */
    start(job: AttachJob): Promise<void> {
      child?.kill(); // a new start replaces one that still waits for a person
      const current: PublishStatus = {
        shareId: job.shareId, state: "running",
        text: job.status ? "WhatsApp açılıyor, dosya Durum'a eklenecek" : job.hasPhone ? "WhatsApp açılıyor, dosya kendiliğinden eklenecek" : "WhatsApp'ta kişiyi seçin, dosya kendiliğinden eklenecek",
      };
      status = current;
      const wait = job.hasPhone ? WAIT_MS.phone : WAIT_MS.choose;
      const ps = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", Buffer.from(job.status ? STATUS : MESSAGE, "utf16le").toString("base64")],
        {
          windowsHide: true, stdio: ["ignore", "pipe", "ignore"], timeout: wait + 60_000,
          env: {
            ...process.env, EMLAK_URL: job.url, EMLAK_TEXT: job.text, EMLAK_FILES: JSON.stringify(job.files),
            EMLAK_PHONE: job.hasPhone ? "1" : "0", EMLAK_WAIT: String(wait),
            EMLAK_PATHS: pathsForDialog(job.files), EMLAK_NAMES: JSON.stringify({ ...job.status, never: NEVER }),
          },
        },
      );
      child = ps;
      return new Promise((resolve, reject) => {
        let out = "";
        ps.stdout.on("data", (chunk) => {
          out += chunk;
          if (out.includes("opened")) resolve();
        });
        const end = (code: number | null) => {
          const opened = out.includes("opened");
          if (child === ps) child = null;
          if (opened) {
            const word = out.trim().split(/\s+/).at(-1)!;
            Object.assign(current, attachResult(word));
            log(current.state === "ready" ? "info" : "error", "whatsapp.attach", { share: job.shareId, result: word, code });
          } else {
            if (status === current) status = null;
            reject(new Error(`whatsapp not opened (${code})`));
          }
        };
        ps.on("error", () => end(null));
        ps.on("close", end);
      });
    },
  };
}

export type Attacher = ReturnType<typeof createAttacher>;
