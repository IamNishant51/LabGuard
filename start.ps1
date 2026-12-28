# LabGuard launcher (Windows).
#   start.bat      -> this computer only, with demo data and demo logins
#   start-lan.bat  -> real lab test: reachable from other PCs, empty database, your own admin account
param([switch]$Lan)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ApiDir = Join-Path $Root "services\api"
$WebDir = Join-Path $Root "apps\web"
$ApiPython = Join-Path $ApiDir ".venv\Scripts\python.exe"

function Stop-WithMessage([string]$Text) {
    Write-Host ""
    Write-Host "STOPPED: $Text" -ForegroundColor Red
    exit 1
}

# Native programs do not raise PowerShell errors, so check every exit code.
function Assert-Success([string]$What) {
    if ($LASTEXITCODE -ne 0) { Stop-WithMessage "$What failed. Read the messages above." }
}

function Test-Quietly([scriptblock]$Command) {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "SilentlyContinue"
    try { & $Command *> $null; return ($LASTEXITCODE -eq 0) } catch { return $false }
    finally { $ErrorActionPreference = $previous }
}

Write-Host ""
Write-Host "=== Starting LabGuard ===" -ForegroundColor Cyan

# --- Checks -----------------------------------------------------------------
if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    Stop-WithMessage "Node.js is not installed. Install Node.js 22 LTS from https://nodejs.org and run this again."
}
foreach ($Port in 8000, 3000) {
    if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
        Stop-WithMessage "Port $Port is already in use. Close the earlier LabGuard windows first."
    }
}

# --- 1. Python environment --------------------------------------------------
# The import check also repairs an environment that broke because the project
# folder was moved or copied from another computer.
if (-not (Test-Quietly { & $ApiPython -c "import labguard_api, uvicorn, alembic" })) {
    Write-Host "[1/4] Installing the API (first run only, needs internet)..."
    if (Test-Quietly { py -3.12 --version }) { $Base = @("py", "-3.12") }
    elseif (Test-Quietly { python -c "import sys; sys.exit(sys.version_info[:2] != (3, 12))" }) { $Base = @("python") }
    else { Stop-WithMessage "Python 3.12 is not installed. Install it from https://www.python.org/downloads/release/python-31210/ and run this again." }
    $BaseArgs = @($Base | Select-Object -Skip 1) + @("-m", "venv", "--clear", (Join-Path $ApiDir ".venv"))
    & $Base[0] $BaseArgs
    Assert-Success "Creating the Python environment"
    Push-Location $ApiDir
    & $ApiPython -m pip install --disable-pip-version-check -q -e ".[dev]"
    Assert-Success "Installing the API"
    Pop-Location
}

# --- 2. Settings and database ----------------------------------------------
$LanIp = $null
if ($Lan) {
    # The adapter that has a default gateway is the one on the college network.
    $LanIp = Get-NetIPConfiguration |
        Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq "Up" } |
        Sort-Object { $_.NetIPv4Interface.InterfaceMetric } |
        ForEach-Object { $_.IPv4Address.IPAddress } | Select-Object -First 1
    if ($env:LABGUARD_LAN_IP) { $LanIp = $env:LABGUARD_LAN_IP }
    if (-not $LanIp) { Stop-WithMessage "No network connection found. Connect this computer to the college LAN first." }

    $env:APP_ENV = "production"
    $env:DATABASE_URL = "sqlite:///labguard-lan.db"
    $env:CORS_ORIGINS = "http://localhost:3000,http://127.0.0.1:3000,http://${LanIp}:3000"
    $env:NEXT_PUBLIC_LAN_HOST = $LanIp
    $ApiHost = "0.0.0.0"
} else {
    if (-not (Test-Path (Join-Path $ApiDir ".env")) -and -not $env:DATABASE_URL) {
        $env:DATABASE_URL = "sqlite:///labguard.db"
    }
    # Shows the one-click demo sign-in. Development mode only, never with -Lan.
    $env:NEXT_PUBLIC_DEMO_MODE = "1"
    $env:NEXT_PUBLIC_DEMO_ADMIN_EMAIL = "admin@college.example"
    $env:NEXT_PUBLIC_DEMO_ADMIN_PASSWORD = "Password123!456"
    $env:NEXT_PUBLIC_DEMO_STAFF_EMAIL = "instructor@college.example"
    $env:NEXT_PUBLIC_DEMO_STAFF_PASSWORD = "Password123!456"
    $ApiHost = "127.0.0.1"
}

Write-Host "[2/4] Preparing the database..."
Push-Location $ApiDir
& $ApiPython -m alembic upgrade head
Assert-Success "Database setup"
if ($Lan) {
    & $ApiPython create_admin.py
    Assert-Success "Creating the administrator"
} else {
    & $ApiPython seed_demo.py
    Assert-Success "Loading demo data"
}
Pop-Location

# --- 3. Web console ---------------------------------------------------------
Push-Location $WebDir
if (-not (Test-Path "node_modules\tailwindcss")) {
    Write-Host "[3/4] Installing the web console (first run only, needs internet)..."
    npm.cmd ci
    Assert-Success "Installing the web console"
}
if ($Lan) {
    Write-Host "[3/4] Building the web console (about a minute)..."
    npm.cmd run build
    Assert-Success "Building the web console"
}
Pop-Location

# --- Firewall (LAN only) ----------------------------------------------------
if ($Lan -and -not (Get-NetFirewallRule -DisplayName "LabGuard LAN" -ErrorAction SilentlyContinue)) {
    Write-Host ""
    Write-Host "Windows Firewall blocks other PCs until ports 8000 and 3000 are allowed." -ForegroundColor Yellow
    Write-Host "This adds one rule named 'LabGuard LAN' (needs administrator approval)."
    if ((Read-Host "Add the firewall rule now? (y/n)") -match "^[yY]") {
        $Rule = "New-NetFirewallRule -DisplayName 'LabGuard LAN' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8000,3000"
        try { Start-Process powershell -Verb RunAs -Wait -ArgumentList "-NoProfile", "-Command", $Rule }
        catch { Write-Host "Not added (administrator approval was refused)." -ForegroundColor Yellow }
    }
    if (-not (Get-NetFirewallRule -DisplayName "LabGuard LAN" -ErrorAction SilentlyContinue)) {
        Write-Host "Continuing without the rule. Other PCs may not be able to connect." -ForegroundColor Yellow
    }
}

# --- 4. Start ---------------------------------------------------------------
Write-Host "[4/4] Starting the API (port 8000) and web console (port 3000)..." -ForegroundColor Green
$WebCommand = if ($Lan) { "start" } else { "dev" }
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$Host.UI.RawUI.WindowTitle='LabGuard API'; Set-Location '$ApiDir'; & '$ApiPython' -m uvicorn labguard_api.main:app --host $ApiHost --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$Host.UI.RawUI.WindowTitle='LabGuard Web'; Set-Location '$WebDir'; npm.cmd run $WebCommand"

foreach ($Check in "http://127.0.0.1:8000/api/v1/health", "http://127.0.0.1:3000/health") {
    $Ready = $false
    for ($i = 0; $i -lt 60 -and -not $Ready; $i++) {
        try { Invoke-WebRequest $Check -UseBasicParsing -TimeoutSec 5 | Out-Null; $Ready = $true }
        catch { Start-Sleep -Seconds 1 }
    }
    if (-not $Ready) { Stop-WithMessage "$Check did not answer. Read the error in the other LabGuard window." }
}

Write-Host ""
Write-Host "LabGuard is running." -ForegroundColor Green
Write-Host "  On this computer : http://localhost:3000" -ForegroundColor Yellow
if ($Lan) {
    Write-Host "  From other PCs   : http://${LanIp}:3000" -ForegroundColor Yellow
    Write-Host "  Agent server     : http://${LanIp}:8000" -ForegroundColor Yellow
} else {
    Write-Host "  Admin demo login : admin@college.example / Password123!456"
    Write-Host "  Staff demo login : instructor@college.example / Password123!456"
}
Write-Host ""
Write-Host "To stop LabGuard, close the 'LabGuard API' and 'LabGuard Web' windows." -ForegroundColor DarkGray
Start-Process "http://localhost:3000"
