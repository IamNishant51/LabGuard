# Build a folder you can copy to lab PCs that have no Python and no internet.
# Output: agent\dist\LabGuard-Agent
$ErrorActionPreference = "Stop"
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$BuildEnv = Join-Path $Here "build\venv"
$Python = Join-Path $BuildEnv "Scripts\python.exe"
$Kit = Join-Path $Here "dist\LabGuard-Agent"

function Assert-Success([string]$What) {
    if ($LASTEXITCODE -ne 0) { Write-Host "STOPPED: $What failed." -ForegroundColor Red; exit 1 }
}

if (-not (Test-Path $Python)) {
    py -3.12 -m venv $BuildEnv
    Assert-Success "Creating the build environment (Python 3.12 required)"
}
& $Python -m pip install --disable-pip-version-check -q $Here "pyinstaller>=6.11,<7"
Assert-Success "Installing the build tools"
& $Python -m PyInstaller --noconfirm --clean --onefile --console --log-level WARN --name labguard-agent `
    --distpath $Kit --workpath (Join-Path $Here "build\work") --specpath (Join-Path $Here "build") `
    (Join-Path $Here "src\labguard_agent\__main__.py")
Assert-Success "Building labguard-agent.exe"
Copy-Item (Join-Path $Here "connect.ps1"), (Join-Path $Here "connect.bat") $Kit -Force
Write-Host "Ready. Copy this folder to each lab PC: $Kit" -ForegroundColor Green
