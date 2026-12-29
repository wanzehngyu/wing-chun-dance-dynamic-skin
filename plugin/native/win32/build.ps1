# Rebuild the bundled Windows helper: native/win32/prebuilt/wcds-audio.exe
#
# Uses only the .NET Framework 4.x C# compiler shipped with Windows 10/11 (csc.exe) and PowerShell 5.1+.
# No Visual Studio / Windows SDK required.
#
# Usage (from any directory):
#   powershell -ExecutionPolicy Bypass -File native/win32/build.ps1
$ErrorActionPreference = "Stop"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { throw "Cannot find .NET Framework 4.x csc.exe: $csc" }
$outDir = Join-Path $dir "prebuilt"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$out = Join-Path $outDir "wcds-audio.exe"
& $csc /nologo /optimize+ /target:exe /platform:anycpu "/out:$out" (Join-Path $dir "wcds-audio.cs")
if ($LASTEXITCODE -ne 0) { throw "csc build failed (exit $LASTEXITCODE)" }
& $out --version
Write-Host "built -> $out"