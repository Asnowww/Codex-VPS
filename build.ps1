$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
$b=if($env:CP_BUILD){$env:CP_BUILD}else{Join-Path $env:LOCALAPPDATA "CodexPortable-Dev"}
New-Item -ItemType Directory -Force $b | Out-Null
$env:NODE_PATH=Join-Path $b "node_modules"
if(!(Test-Path "$b/node_modules/esbuild") -or !(Test-Path "$b/node_modules/katex/dist/katex.min.css")){
  Copy-Item package*.json $b
  npm.cmd ci --prefix "$b" --ignore-scripts --no-audit --no-fund
  if($LASTEXITCODE){throw "npm ci failed"}
}
$file="electron-v45.7.0-win32-x64.zip"
if(!(Test-Path "$b/$file")){
 curl.exe -fsSL "https://github.com/electron/electron/releases/download/v45.7.0/$file" -o "$b/$file"
}
if((Get-FileHash "$b/$file").Hash -ne "911cf1d9f6f0af55971f53a3e316b5c22706eaba6c54095f976446932c3cfd82"){throw "Electron SHA256 mismatch"}
node bundle.js
if($LASTEXITCODE){throw "Bundle failed"}
Add-Type -AssemblyName System.IO.Compression.FileSystem
if(Test-Path "$b/app.zip"){Remove-Item -LiteralPath "$b/app.zip"}
[IO.Compression.ZipFile]::CreateFromDirectory("$b/app","$b/app.zip")
New-Item -ItemType Directory -Force dist | Out-Null
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Windows.Forms.dll "/resource:$b\$file,runtime" "/resource:$b\app.zip,app" /out:dist\CodexPortable-0.2.6.exe Launcher.cs
if($LASTEXITCODE){throw "Compile failed"}
Get-FileHash dist\CodexPortable-0.2.6.exe | Format-List
