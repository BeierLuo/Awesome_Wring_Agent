$ErrorActionPreference = 'Stop'
# This installer writes only a separate preview application and shortcuts.
$env:PYTHONUTF8 = '1'
$env:PYTHONIOENCODING = 'utf-8'
function Refresh-Path {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function Install-Dependency([string]$Id) {
    if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
        throw "WinGet is required to install $Id. Install App Installer from Microsoft Store, then run Install.cmd again."
    }
    & winget.exe install --exact --id $Id --source winget --accept-source-agreements --accept-package-agreements
    if ($LASTEXITCODE -ne 0) { throw "Could not install $Id (exit $LASTEXITCODE). Install it manually and retry." }
    Refresh-Path
}
function Find-Python {
    $candidates = @("$env:LOCALAPPDATA\Programs\Python\Python312\python.exe", "$env:ProgramFiles\Python312\python.exe")
    $py = Get-Command py.exe -ErrorAction SilentlyContinue
    if ($py) {
        try {
            $detected = & $py.Source -3.12 -c 'import sys; print(sys.executable)' 2>$null
            if ($LASTEXITCODE -eq 0) { $candidates += $detected }
        } catch { } # A launcher without Python 3.12 is not a fatal error.
    }
    foreach ($candidate in $candidates) {
        if (Test-Path $candidate) {
            & $candidate -c 'import sys; assert sys.version_info[:2] == (3,12) and sys.maxsize > 2**32' 2>$null
            if ($LASTEXITCODE -eq 0) { return $candidate }
        }
    }
    return $null
}
function Has-WebView2 {
    foreach ($key in @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\*', 'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\*', 'HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\*')) {
        $found = Get-ItemProperty $key -ErrorAction SilentlyContinue | Where-Object { $_.name -like '*WebView2*' -and $_.pv -and $_.pv -ne '0.0.0.0' }
        if ($found) { return $true }
    }
    return $false
}
try {
    if (-not [Environment]::Is64BitOperatingSystem) { throw 'This preview requires 64-bit Windows.' }
    Write-Host 'Caret Windows Preview - installing Python 3.12, Git, WebView2 and Python dependencies as needed.'
    $python = Find-Python
    if (-not $python) { Install-Dependency 'Python.Python.3.12'; $python = Find-Python }
    if (-not $python) { throw '64-bit Python 3.12 was not found. Install it from python.org and retry.' }
    Refresh-Path
    if (-not (Get-Command git.exe -ErrorAction SilentlyContinue)) { Install-Dependency 'Git.Git' }
    if (-not (Get-Command git.exe -ErrorAction SilentlyContinue)) { throw 'Git was not found after installation. Sign out and retry.' }
    if (-not (Has-WebView2)) { Install-Dependency 'Microsoft.EdgeWebView2Runtime' }
    if (-not (Has-WebView2)) { throw 'WebView2 Runtime was not detected. Install the Evergreen Runtime from Microsoft and retry.' }
    $package = Join-Path $PSScriptRoot 'app'
    if (-not (Test-Path "$package\server.py")) { throw 'Extract the entire ZIP before running Install.cmd.' }
    $base = Join-Path $env:LOCALAPPDATA 'Programs\CaretWindowsPreview'
    $target = Join-Path $base ([Guid]::NewGuid().ToString('N').Substring(0, 12))
    New-Item -ItemType Directory -Force $target | Out-Null
    Copy-Item "$package\*" $target -Recurse -Force
    & $python -X utf8 -m venv "$target\.venv"
    if ($LASTEXITCODE -ne 0) { throw 'Failed to create the private Python environment.' }
    $runtime = "$target\.venv\Scripts\python.exe"
    & $runtime -X utf8 -m pip install -r "$target\windows\requirements.txt"
    if ($LASTEXITCODE -ne 0) { throw 'Dependency download failed. Check your Internet connection and retry.' }
    & $runtime -X utf8 -c 'import sys; sys.path.insert(0, sys.argv[1]); import server, preferences, style_library, writing_agent, webview' $target
    if ($LASTEXITCODE -ne 0) { throw 'Application dependency check failed.' }
    # Verify real loopback HTTP startup using disposable data before publishing shortcuts.
    $smoke = Join-Path ([IO.Path]::GetTempPath()) ('caret-check-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory $smoke | Out-Null
    $process = $null
    try {
        $ready = Join-Path $smoke 'ready.json'
        $arguments = '-X utf8 "' + "$target\windows\launch.py" + '" --headless --data-dir "' + "$smoke\data" + '" --ready-file "' + $ready + '"'
        $process = Start-Process -FilePath $runtime -ArgumentList $arguments -PassThru -WindowStyle Hidden
        for ($attempt = 0; $attempt -lt 100; $attempt++) {
            if (Test-Path $ready) { break }
            if ($process.HasExited) { throw 'Preview server exited during installation self-check.' }
            Start-Sleep -Milliseconds 200
        }
        if (-not (Test-Path $ready)) { throw 'Preview server did not start within 20 seconds.' }
        $info = Get-Content -Raw -Encoding UTF8 $ready | ConvertFrom-Json
        $health = Invoke-RestMethod -Uri ($info.url + 'api/health') -TimeoutSec 5
        if ($health.app -ne 'paper-local') { throw 'Unexpected response from the preview server.' }
    } finally {
        if ($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force; $process.WaitForExit() }
        Remove-Item $smoke -Recurse -Force
    }
    # Publish shortcuts only after installing and checking the new copy.
    $shell = New-Object -ComObject WScript.Shell
    $locations = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))
    foreach ($location in $locations) {
        $shortcut = $shell.CreateShortcut((Join-Path $location 'Caret Windows Preview.lnk'))
        $shortcut.TargetPath = "$target\.venv\Scripts\pythonw.exe"
        $shortcut.Arguments = '-X utf8 "' + "$target\windows\launch.py" + '"'
        $shortcut.WorkingDirectory = $target
        $shortcut.Description = 'Caret Windows testing build'
        $shortcut.Save()
    }
    Write-Host "Installed: $target"
    Write-Host "Data: $env:LOCALAPPDATA\Draft\WindowsPreview"
    Write-Host 'Local LaTeX compilation is not available in this preview. See README-Windows.txt.'
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
