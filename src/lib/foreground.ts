import { spawn } from "node:child_process";

// Windows keeps a program in the background from taking the front. The window is therefore first put on
// top of the others (always allowed), then asked to the front on behalf of the program that is there now.
// The profile folder says which Chrome is ours; it comes in an environment variable, never in the script.
const SCRIPT = String.raw`$ErrorActionPreference='Stop'
Add-Type -Namespace Emlak -Name Front -MemberDefinition '
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint f);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
[DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool on);
[DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();'
$own = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine -notmatch '--type=' -and $(if ($env:EMLAK_PROFILE) { $_.CommandLine.Contains($env:EMLAK_PROFILE) } else { $_.CommandLine -notmatch '--user-data-dir' }) } | Select-Object -First 1
if (-not $own) { exit 1 }
$h = (Get-Process -Id $own.ProcessId).MainWindowHandle
if ($h -eq [IntPtr]::Zero) { exit 1 }
if ([Emlak.Front]::IsIconic($h)) { [void][Emlak.Front]::ShowWindow($h, 9) }
[void][Emlak.Front]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x43)
[void][Emlak.Front]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x43)
$me = [Emlak.Front]::GetCurrentThreadId()
$there = [Emlak.Front]::GetWindowThreadProcessId([Emlak.Front]::GetForegroundWindow(), [IntPtr]::Zero)
$joined = $there -ne 0 -and $there -ne $me -and [Emlak.Front]::AttachThreadInput($me, $there, $true)
try { [void][Emlak.Front]::BringWindowToTop($h); [void][Emlak.Front]::SetForegroundWindow($h) }
finally { if ($joined) { [void][Emlak.Front]::AttachThreadInput($me, $there, $false) } }`;

/** Puts the Chrome window of this profile (null = the everyday one) before all others. Never fails: the page is ready all the same. */
export function raiseChrome(profile: string | null): Promise<void> {
  return new Promise((resolve) => {
    const ps = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")], {
      windowsHide: true, stdio: "ignore", timeout: 10_000, env: { ...process.env, EMLAK_PROFILE: profile ?? "" },
    });
    ps.on("error", () => resolve());
    ps.on("close", () => resolve());
  });
}
