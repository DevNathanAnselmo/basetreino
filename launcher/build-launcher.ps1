$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$csFile = Join-Path $PSScriptRoot 'BaseTreinoLauncher.cs'
$icoFile = Join-Path $PSScriptRoot 'basetreino.ico'
$desktop = [Environment]::GetFolderPath('Desktop')
$outExe = Join-Path $desktop 'BaseTreino.exe'

Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap 64, 64
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::FromArgb(255, 9, 9, 11))
$emerald = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 16, 185, 129))
$light = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 228, 228, 231))
$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 16, 185, 129)), 5
$g.DrawLine($pen, 14, 32, 50, 32)
$g.FillRectangle($emerald, 11, 20, 7, 24)
$g.FillRectangle($emerald, 46, 20, 7, 24)
$g.FillRectangle($light, 5, 24, 5, 16)
$g.FillRectangle($light, 54, 24, 5, 16)
$g.Dispose()

$iconHandle = $bmp.GetHicon()
$icon = [System.Drawing.Icon]::FromHandle($iconHandle)
$fs = [System.IO.File]::Create($icoFile)
$icon.Save($fs)
$fs.Close()
$bmp.Dispose()

$csc = Get-ChildItem 'C:\Windows\Microsoft.NET\Framework64' -Filter 'csc.exe' -Recurse -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
if (-not $csc) {
  $csc = Get-ChildItem 'C:\Windows\Microsoft.NET\Framework' -Filter 'csc.exe' -Recurse -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $csc) { throw 'csc.exe not found' }

& $csc /nologo /target:winexe /optimize+ /win32icon:"$icoFile" /out:"$outExe" "$csFile"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output ("Created executable: " + $outExe + " (" + (Get-Item $outExe).Length + " bytes)")
