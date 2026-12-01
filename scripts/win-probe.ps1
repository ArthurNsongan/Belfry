# Windows-only probe for the running Belfry overlay (used during manual verification).
# Usage:
#   .\scripts\win-probe.ps1 -Action info
#   .\scripts\win-probe.ps1 -Action move -X 960 -Y 15      # physical pixels
#   .\scripts\win-probe.ps1 -Action click -X 960 -Y 300
#   .\scripts\win-probe.ps1 -Action shot -Out screenshots\desktop.png
param(
  [ValidateSet("info", "move", "click", "shot", "key")] [string]$Action = "info",
  [int]$X = 0, [int]$Y = 0, [string]$Out = "screenshots\desktop.png", [int]$Vk = 0x1B
)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  [DllImport("user32.dll", EntryPoint="GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  public struct RECT { public int L, T, R, B; }
}
"@
[W]::SetProcessDPIAware() | Out-Null

function Get-Overlay {
  $p = Get-Process belfry -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if (-not $p) { throw "Belfry window not found" }
  $h = $p.MainWindowHandle
  $ex = [W]::GetWindowLongPtr($h, -20).ToInt64()
  $r = New-Object W+RECT
  [W]::GetWindowRect($h, [ref]$r) | Out-Null
  [pscustomobject]@{
    Hwnd = $h; ClickThrough = [bool]($ex -band 0x20); TopMost = [bool]($ex -band 0x8)
    Rect = "$($r.L),$($r.T) -> $($r.R),$($r.B)"; Screen = "$([W]::GetSystemMetrics(0))x$([W]::GetSystemMetrics(1))"
    Foreground = ([W]::GetForegroundWindow() -eq $h)
  }
}

switch ($Action) {
  "info" { Get-Overlay }
  "move" { [W]::SetCursorPos($X, $Y) | Out-Null; Start-Sleep -Milliseconds 700; Get-Overlay }
  "click" {
    [W]::SetCursorPos($X, $Y) | Out-Null; Start-Sleep -Milliseconds 300
    [W]::mouse_event(0x2, 0, 0, 0, [IntPtr]::Zero); [W]::mouse_event(0x4, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 300; Get-Overlay
  }
  "key" { [W]::keybd_event([byte]$Vk, 0, 0, [IntPtr]::Zero); [W]::keybd_event([byte]$Vk, 0, 2, [IntPtr]::Zero) }
  "shot" {
    $w = [W]::GetSystemMetrics(0); $h = [W]::GetSystemMetrics(1)
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen(0, 0, 0, 0, $bmp.Size)
    $dir = Split-Path $Out; if ($dir) { New-Item -ItemType Directory -Force $dir | Out-Null }
    $full = if ([System.IO.Path]::IsPathRooted($Out)) { $Out } else { Join-Path (Get-Location) $Out }
    $bmp.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose(); "saved $Out ($w x $h)"
  }
}
