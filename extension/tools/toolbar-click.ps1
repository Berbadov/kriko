# Clicks the Kriko toolbar button in the real Microsoft Edge window with mouse
# input, then captures the Edge window. The toolbar button is pinned by the
# harness (qa-toolbar.mjs), so it is a direct child of the browser window.
# Windows only. Usage: powershell -File toolbar-click.ps1 -Title "..." -Shot out.png
param(
  [string]$Title,
  [string]$Shot,
  [switch]$CaptureOnly
)

Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -MemberDefinition '[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern void mouse_event(int flags, int dx, int dy, int data, int extra);' -Name Mouse -Namespace Win32

function ClickElement($element) {
  $r = $element.Current.BoundingRectangle
  [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
  [Win32.Mouse]::mouse_event(0x02, 0, 0, 0, 0)
  [Win32.Mouse]::mouse_event(0x04, 0, 0, 0, 0)
}

$proc = Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -like "*$Title*" } | Select-Object -First 1
if (-not $proc) {
  'no-edge-window'
  Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { "title: $($_.MainWindowTitle)" }
  exit 2
}
$edge = [System.Windows.Automation.AutomationElement]::FromHandle($proc.MainWindowHandle)
if ($CaptureOnly) {
  $rect = $edge.Current.BoundingRectangle
  $bitmap = New-Object System.Drawing.Bitmap([int]$rect.Width, [int]$rect.Height)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.CopyFromScreen([int]$rect.X, [int]$rect.Y, 0, 0, $bitmap.Size)
  $bitmap.Save($Shot)
  "saved $Shot"
  exit 0
}
$shell = New-Object -ComObject WScript.Shell
$shell.AppActivate($proc.Id) | Out-Null
Start-Sleep -Milliseconds 700

$buttons = $edge.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$target = $null
foreach ($element in $buttons) {
  $name = [string]$element.Current.Name
  if ($name -like 'Kriko*' -and $element.Current.BoundingRectangle.Width -gt 0) {
    $type = $element.Current.ControlType.ProgrammaticName
    "candidate: $type '$($name.Split([char]10)[0])' $([int]$element.Current.BoundingRectangle.X),$([int]$element.Current.BoundingRectangle.Y)"
    if (-not $target -and $type -match 'Button') { $target = $element }
  }
}
if (-not $target) {
  'no-kriko-toolbar-button'
  $buttons | Where-Object { $_.Current.ControlType.ProgrammaticName -eq 'ControlType.Button' } | ForEach-Object { "button: '$((([string]$_.Current.Name) -split "`n")[0])' $([int]$_.Current.BoundingRectangle.X),$([int]$_.Current.BoundingRectangle.Y)" } | Select-Object -First 40
  exit 4
}

ClickElement $target
'clicked-kriko-toolbar-button'
