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
  /** The person's name, looked for in WhatsApp's own search when there is no phone number. */
  person?: string | null;
  /** Set for WhatsApp Status: the interface names to press, and the ones never to press. */
  status?: StatusNames;
}

export interface StatusNames {
  status: string[];
  add: string[];
  media: string[];
}

/** What to type into WhatsApp's search, best first: the name as it is, then without "Bey" or "Hanım". */
export function searchNames(person: string): string[] {
  const name = person.replace(/\s+/g, " ").trim();
  const bare = name.replace(/\s+(bey|hanım|hanim|abi|ağabey|abla|amca|teyze|hoca|hocam)$/iu, "");
  return [...new Set([name, bare])].filter((n) => /[\p{L}\p{N}]{2}/u.test(n));
}

/** Whatever config says, a button with one of these in its name is not pressed. */
const NEVER = ["gönder", "paylaş", "yayınla", "send", "share", "post"];

const WAIT_MS = { phone: 30_000, choose: 90_000 };

// ASCII only. Values come in environment variables, never inside the script. Prints one word per stage.
const SHARED = String.raw`$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase
Add-Type -Namespace Emlak -Name Win -MemberDefinition '
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);
[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint f, uint t, out IntPtr r);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
[DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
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

/**
 * Finds the chat of a person by name. Nothing is typed with keys: the search box is filled and the
 * chat opened through the accessibility interface. Returns the message box, or nothing.
 */
const PERSON = String.raw`function Set-Front($b) {
  try {
    $h = [IntPtr]$b.Win.Current.NativeWindowHandle
    if ($h -ne [IntPtr]::Zero) { [void][Emlak.Win]::SetForegroundWindow([Emlak.Win]::GetAncestor($h, 3)) }
    $b.El.SetFocus()
  } catch { }
  Start-Sleep -Milliseconds 250
}
function Get-Fold($s) {
  $t = ([string]$s).ToLower([Globalization.CultureInfo]'tr-TR').Replace([string][char]0x131,'i').Normalize('FormD')
  [regex]::Replace($t,'[^\p{L}\p{N} ]','').Trim() -replace '\s+',' '
}
function Get-Search { Get-Boxes | Where-Object { $_.El.Current.Name -notmatch 'mesaj|message' } | Select-Object -First 1 }
function Get-Compose { Get-Boxes | Where-Object { $_.El.Current.Name -match 'mesaj|message' } | Select-Object -First 1 }
$grids=New-Object Windows.Automation.PropertyCondition($A::ControlTypeProperty,[Windows.Automation.ControlType]::DataGrid)
$cells=New-Object Windows.Automation.PropertyCondition($A::ControlTypeProperty,[Windows.Automation.ControlType]::DataItem)
$walker=[Windows.Automation.TreeWalker]::ControlViewWalker
# A title cell reads "Name 18:36", "Name 23.11.2026" or "Name yesterday"; the time is cut off.
$time='\s+(\d{1,2}[:.]\d{2}(\s?[AP]M)?|\d{1,2}[./]\d{1,2}[./]\d{2,4}|\p{Lu}\p{L}+)$'
$clock='\s+(\d{1,2}[:.]\d{2}(\s?[AP]M)?|\d{1,2}[./]\d{1,2}[./]\d{2,4})$'
$days=@([Globalization.CultureInfo]'tr-TR',[Globalization.CultureInfo]'en-US' | ForEach-Object { $_.DateTimeFormat.DayNames }) + @(('D'+[char]0xFC+'n'),('Bug'+[char]0xFC+'n'),'Yesterday','Today')
function Get-Title($cell) {
  $t = $cell -replace $clock,''
  if ($t -eq $cell -and $cell -match $time -and $days -contains $Matches[1]) { $t = $cell -replace $time,'' }
  $t -replace '\s+\((Siz|You)\)$',''
}
# People and chats only: rows under "groups in common" and "messages" merely mention the name.
function Get-People {
  foreach ($w in $A::RootElement.FindAll('Children',[Windows.Automation.Condition]::TrueCondition)) {
    try { if ($w.Current.Name -notmatch 'WhatsApp') { continue }; $all = $w.FindAll('Descendants',$grids) } catch { continue }
    foreach ($g in $all) {
      if ($g.Current.Name -notmatch 'Arama|Search') { continue }
      $use = $true
      for ($row = $walker.GetFirstChild($g); $row; $row = $walker.GetNextSibling($row)) {
        $in = @($row.FindAll('Descendants',$cells))
        if ($in.Count -lt 2) { $use = $row.Current.Name -notmatch 'grup|group|mesaj|message'; if (-not $use -and $row.Current.Name -match '^(mesaj|message)') { return }; continue }
        if ($use) { [pscustomobject]@{ El=$in[0]; Title=(Get-Title $in[1].Current.Name) } }
      }
      return # both of WhatsApp's windows can show the same list
    }
  }
}
# A row of the list only opens with a real click. Pressed only where Windows itself says that this
# row, and not another window or button, lies under that point.
function Open-Row($row) {
  [void][Emlak.Win]::SetProcessDPIAware()
  for ($i = 0; $i -lt 6; $i++) {
    $box = Get-Search
    if ($box) { Set-Front $box }
    $hit = @(Get-People | Where-Object { $_.Title -eq $row.Title })
    if ($hit.Count -ne 1) { continue }
    try {
      $full = $hit[0].El.Current.Name
      $r = $hit[0].El.Current.BoundingRectangle
      $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
      $at = $A::FromPoint((New-Object Windows.Point($x,$y)))
      for ($up = 0; $up -lt 8 -and $at -and $at.Current.Name -ne $full; $up++) { $at = [Windows.Automation.TreeWalker]::RawViewWalker.GetParent($at) }
      if (-not $full -or -not $at -or $at.Current.Name -ne $full) { Start-Sleep -Milliseconds 300; continue }
      [void][Emlak.Win]::SetCursorPos($x,$y); Start-Sleep -Milliseconds 60
      [Emlak.Win]::mouse_event(2,0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [Emlak.Win]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
      return $true
    } catch { Start-Sleep -Milliseconds 300 }
  }
  $false
}
function Say-Name($word, $name) { [Console]::Out.WriteLine($word + ':' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$name))) }
# From Status, Calls and the like back to the chats: the search is still there, but behind them.
function Show-Chats {
  $buttons = New-Object Windows.Automation.PropertyCondition($A::ControlTypeProperty,[Windows.Automation.ControlType]::Button)
  foreach ($w in $A::RootElement.FindAll('Children',[Windows.Automation.Condition]::TrueCondition)) {
    try {
      if ($w.Current.Name -notmatch 'WhatsApp') { continue }
      foreach ($b in $w.FindAll('Descendants',$buttons)) {
        if ($b.Current.Name -match '^(Sohbetler|Chats)$') {
          $t = $b.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern)
          if ($t.Current.ToggleState -ne 'On') { $t.Toggle(); Start-Sleep -Milliseconds 900 }
          return
        }
      }
    } catch { }
  }
}
function Open-Person {
  $end = (Get-Date).AddSeconds(30); $tries = 0
  do {
    $search = Get-Search
    if ($search) { Show-Chats; break }
    Start-Sleep -Milliseconds 400
    if ((++$tries) % 5 -eq 4) { Show-Chats }
  } while ((Get-Date) -lt $end)
  if (-not $search) { return }
  foreach ($name in @(ConvertFrom-Json $env:EMLAK_PERSON)) {
    $fold = Get-Fold $name
    foreach ($typed in $(if ($name -eq $fold) { $name } else { $name,$fold })) {
      $search = Get-Search
      $search.El.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($typed)
      # The list fills up in steps: taken once it stays the same.
      $last = ''; $same = 0
      for ($i = 0; $i -lt 14 -and $same -lt $(if ($last) { 3 } else { 6 }); $i++) {
        Start-Sleep -Milliseconds 450
        try { $people = @(Get-People) } catch { $people = @() }
        $now = ($people | ForEach-Object Title) -join '|'
        if ($now -eq $last) { $same++ } else { $same = 0 }
        $last = $now
      }
      $exact = @($people | Where-Object { (Get-Fold $_.Title) -eq $fold })
      $near = @($people | Where-Object { (Get-Fold $_.Title).StartsWith($fold + ' ') })
      $hits = @(if ($exact.Count) { $exact } else { $near })
      if ($hits.Count -eq 0) { continue }
      if ($hits.Count -eq 1) {
        $title = $hits[0].Title
        # Without the click the user presses the one row on the screen.
        $end = (Get-Date).AddSeconds(10)
        if (-not (Open-Row $hits[0])) { Say-Name 'press' $title; $end = (Get-Date).AddMilliseconds([int]$env:EMLAK_WAIT) }
      } else {
        # The user picks from the list that is already on the screen.
        $title = $null
        Say-Name 'many' $name
        $end = (Get-Date).AddMilliseconds([int]$env:EMLAK_WAIT)
      }
      while ((Get-Date) -lt $end) {
        Start-Sleep -Milliseconds 400
        $c = Get-Compose
        if (-not $c) { continue }
        $chat = Get-Fold $c.El.Current.Name
        if ($title) { $right = $chat.Contains((Get-Fold $title)) } else { $right = $chat.Contains($fold) -and ($c.El.Current.HasKeyboardFocus -or (Test-Focused $c.El)) }
        if ($right) {
          if (-not $title) { $title = $name }
          try { (Get-Search).El.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('') } catch { }
          Start-Sleep -Milliseconds 600
          $c = Get-Compose
          if ($c -and (Get-Fold $c.El.Current.Name) -eq $chat) { Say-Name 'found' $title; return $c }
        }
      }
      return 'timeout'
    }
  }
  try { (Get-Search).El.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('') } catch { }
}
`;

const MESSAGE = SHARED + PERSON + String.raw`$want = Get-Plain $env:EMLAK_TEXT
$hasFiles = $env:EMLAK_FILES -ne '[]'
if (-not $want -and -not $env:EMLAK_PERSON) { throw 'no text' }
if ($hasFiles) { Set-Files }
# WhatsApp adds the text of the link behind what already stands in an open chat, so a second try
# leaves our text there two times.
$ours = '^(?:' + [regex]::Escape($want) + ')+$'
# The same text may be left over in a chat from an earlier try; that chat is not taken for the new one.
$old = @{}
Get-Boxes | ForEach-Object { $t = Get-Plain (Get-Text $_.El); if ($t -match $ours) { $old[$_.Id] = $t } }
# WhatsApp often ignores the keys when it was given the focus only once, although Windows already
# reports the box as focused. Twice worked every time.
function Test-Ready($b) {
  for ($i = 0; $i -lt 10; $i++) {
    Set-Front $b; Set-Front $b
    $held = 0x10,0x11,0x12,0x5B,0x5C | Where-Object { [Emlak.Win]::GetAsyncKeyState($_) -band 0x8000 }
    if (-not $held -and (Test-Focused $b.El)) { return $true }
  }
  $false
}
function Send-Paste {
  foreach ($k in @(0x11,0x1D,0),@(0x56,0x2F,0),@(0x56,0x2F,2),@(0x11,0x1D,2)) {
    [Emlak.Win]::keybd_event($k[0],$k[1],$k[2],[UIntPtr]::Zero); Start-Sleep -Milliseconds 40
  }
}
$box = $null
if ($env:EMLAK_PERSON) {
  Start-Process 'whatsapp://'
  [Console]::Out.WriteLine('opened')
  $box = Open-Person
  if ($box -is [string]) { [Console]::Out.WriteLine('notfound'); exit 0 }
  if ($box) {
    # Something half written to this person is the user's own and stays.
    $there = Get-Plain (Get-Text $box.El)
    if ($there -and $there -notmatch $ours) { [Console]::Out.WriteLine('draft'); exit 0 }
  } elseif (-not $want) { [Console]::Out.WriteLine('notfound'); exit 0 }
  else { Say-Name 'none' '' }
}
if (-not $box) { Start-Process $env:EMLAK_URL }
if (-not $env:EMLAK_PERSON) { [Console]::Out.WriteLine('opened') }
$until = (Get-Date).AddMilliseconds([int]$env:EMLAK_WAIT)
$steady = 0
while (-not $box -and (Get-Date) -lt $until) {
  Start-Sleep -Milliseconds 400
  $hit = @(Get-Boxes | Where-Object { (Get-Plain (Get-Text $_.El)) -match $ours })[0]
  if (-not $hit) { $steady = 0; continue }
  $needed = 2
  if ($old[$hit.Id] -and $old[$hit.Id] -eq (Get-Plain (Get-Text $hit.El))) {
    $needed = 8
    if ($env:EMLAK_PHONE -ne '1' -and -not (Test-Focused $hit.El)) { $steady = 0; continue }
  }
  $steady++
  if ($steady -ge $needed) { $box = $hit }
}
if (-not $box) { [Console]::Out.WriteLine('notfound'); exit 0 }
if ($want -and (Get-Plain (Get-Text $box.El)) -ne $want) {
  Set-Clipboard -Value $env:EMLAK_TEXT
  if (-not (Test-Ready $box)) { [Console]::Out.WriteLine('nofocus'); exit 0 }
  $box.El.GetCurrentPattern([Windows.Automation.TextPattern]::Pattern).DocumentRange.Select()
  Start-Sleep -Milliseconds 150
  if (-not (Test-Focused $box.El)) { [Console]::Out.WriteLine('nofocus'); exit 0 }
  Send-Paste
  Start-Sleep -Milliseconds 800
  if ((Get-Plain (Get-Text $box.El)) -ne $want) { [Console]::Out.WriteLine('nofocus'); exit 0 }
}
if (-not $hasFiles) { [Console]::Out.WriteLine('written'); exit 0 }
$before = @(Get-Boxes | ForEach-Object Id)
Set-Files
if (-not (Test-Ready $box) -or -not (Test-Focused $box.El)) { [Console]::Out.WriteLine('nofocus'); exit 0 }
Send-Paste
# The preview brings its own box for the caption.
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 400
  $new = @(Get-Boxes | Where-Object { $before -notcontains $_.Id })
  if ($new.Count -eq 0) { continue }
  Start-Sleep -Milliseconds 600
  $caption = -not $want -or @(Get-Boxes | Where-Object { $before -notcontains $_.Id -and (Get-Plain (Get-Text $_.El)) -eq $want }).Count -gt 0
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
    if ($edit -and $ok) { return [pscustomobject]@{ Edit=[IntPtr]$edit.Current.NativeWindowHandle; Ok=[IntPtr]$ok.Current.NativeWindowHandle; Usable=[Emlak.Win]::IsWindowEnabled([IntPtr]$d.Current.NativeWindowHandle) } }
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
# In a folder it was not in before, the window may only go to the folder and empty the name box.
# As long as it is still open and usable, the file was not taken and is given again.
$r = [IntPtr]::Zero
for ($i = 0; $i -lt 4 -and $dialog -and $dialog.Usable; $i++) {
  [void][Emlak.Win]::SendMessageTimeout($dialog.Edit, 0x000C, [IntPtr]::Zero, $env:EMLAK_PATHS, 2, 3000, [ref]$r)
  Start-Sleep -Milliseconds 300
  [void][Emlak.Win]::PostMessage($dialog.Ok, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
  for ($j = 0; $j -lt 5; $j++) { Start-Sleep -Milliseconds 400; $dialog = Get-Dialog; if (-not $dialog) { break } }
}
$box = Wait-For 20 { Get-Boxes | Where-Object { $before -notcontains $_.Id } | Select-Object -First 1 }
if ($box -and -not (Get-Dialog)) { [Console]::Out.WriteLine('statusready') } else { [Console]::Out.WriteLine('statusunsure') }`;

const BY_HAND = "WhatsApp'ta mesaj kutusuna tıklayıp Ctrl + V'ye basın.";

/** What the last word of the script means for the user. */
export function attachResult(word: string): Pick<PublishStatus, "state" | "text"> {
  switch (word) {
    case "attached": return { state: "ready", text: "Dosya ve metin hazır. WhatsApp'ta kişiyi kontrol edin; Gönder'e siz basın." };
    case "written": return { state: "ready", text: "Mesaj yazıldı. WhatsApp'ta kişiyi ve metni kontrol edin; Gönder'e siz basın." };
    case "draft": return { state: "stopped", text: "Bu kişinin mesaj kutusunda yarım kalmış bir yazınız var, ona dokunulmadı. Onu gönderin ya da silin, sonra Yeniden aç'a basın." };
    case "nocaption": return { state: "ready", text: "Dosya eklendi ve metin kopyalandı. Açıklama kutusu boşsa Ctrl + V'ye basın, sonra Gönder'e siz basın." };
    case "unsure": return { state: "stopped", text: `Dosyanın eklendiği görülemedi. WhatsApp'a bakın; dosya yoksa ${BY_HAND.replace("WhatsApp'ta m", "m")}` };
    case "notfound": return { state: "stopped", text: `Sohbet açılmadı ya da kişi seçilmedi. Kişiyi seçtikten sonra ${BY_HAND.replace("WhatsApp'ta m", "m")}` };
    case "statusready": return { state: "ready", text: "Dosya Durum'a hazır. WhatsApp'ta kontrol edip gönder okuna siz basın." };
    case "statusunsure": return { state: "stopped", text: "Dosyanın eklendiği görülemedi. WhatsApp'a bakın; dosya yoksa aşağıdaki adımları izleyin." };
    case "nostatus": return { state: "stopped", text: "WhatsApp'ta Durum ekranı açılamadı. Aşağıdaki adımları izleyin." };
    default: return { state: "stopped", text: `Dosya kendiliğinden eklenemedi. ${BY_HAND}` };
  }
}

/** What is going on while the script still works. */
export function stageText(word: string, name: string, files: boolean): string {
  const rest = files ? "metin ve dosya" : "mesaj";
  if (word === "found") return `${name} bulundu, ${rest} ekleniyor`;
  if (word === "press") return `${name} bulundu. WhatsApp'taki listede adına basın; ${rest} kendiliğinden eklenecek`;
  if (word === "many") return `"${name}" adında birden çok kişi var. WhatsApp'taki listeden doğru kişiye basın; ${rest} kendiliğinden eklenecek`;
  return `Bu adda kişi bulunamadı. WhatsApp'ta kişiyi siz seçin; ${rest} kendiliğinden eklenecek`;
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
        shareId: job.shareId, state: "running", steps: [],
        text: job.status ? "WhatsApp açılıyor, dosya Durum'a eklenecek" : job.hasPhone ? "WhatsApp açılıyor, dosya kendiliğinden eklenecek" : job.person ? `WhatsApp'ta ${job.person} aranıyor` : "WhatsApp'ta kişiyi seçin, dosya kendiliğinden eklenecek",
      };
      status = current;
      const wait = job.hasPhone ? WAIT_MS.phone : WAIT_MS.choose;
      const ps = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-STA", "-Command", "& ([ScriptBlock]::Create($env:EMLAK_SCRIPT))"],
        {
          windowsHide: true, stdio: ["ignore", "pipe", "ignore"], timeout: wait * 2 + 60_000,
          env: {
            // Too long for a command line, and fixed text either way.
            ...process.env, EMLAK_SCRIPT: job.status ? STATUS : MESSAGE, EMLAK_URL: job.url, EMLAK_TEXT: job.text, EMLAK_FILES: JSON.stringify(job.files),
            EMLAK_PERSON: job.person && !job.hasPhone ? JSON.stringify(searchNames(job.person)) : "",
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
          const stage = [...out.matchAll(/^(found|many|press|none):(\S*)\s*$/gm)].at(-1);
          if (stage && current.state === "running") current.text = stageText(stage[1], Buffer.from(stage[2], "base64").toString("utf8"), job.files.length > 0);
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
