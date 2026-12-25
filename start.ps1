$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ApiDir = Join-Path $Root "services\api"
$WebDir = Join-Path $Root "apps\web"

Write-Host ""
Write-Host "=== Starting LabGuard ===" -ForegroundColor Cyan

# 1. Python API setup
$ApiPython = Join-Path $ApiDir ".venv\Scripts\python.exe"
if (-not (Test-Path $ApiPython)) {
    Write-Host "[1/4] Creating Python virtual environment for API..."
    Push-Location $ApiDir
    python -m venv .venv
    & $ApiPython -m pip install -e ".[dev]"
    Pop-Location
}

if (-not (Test-Path (Join-Path $ApiDir ".env")) -and -not $env:DATABASE_URL) {
    $env:DATABASE_URL = "sqlite:///labguard.db"
}

Write-Host "[2/4] Preparing database & demo data..."
Push-Location $ApiDir
& $ApiPython -m alembic upgrade head
& $ApiPython seed_demo.py
Pop-Location

# 2. Web setup
if (-not (Test-Path (Join-Path $WebDir "node_modules"))) {
    Write-Host "[3/4] Installing Web Console packages..."
    Push-Location $WebDir
    npm ci
    Pop-Location
}

Write-Host "[4/4] Launching API (port 8000) and Web Console (port 3000)..." -ForegroundColor Green
Write-Host ""
Write-Host "  Open in browser : http://localhost:3000" -ForegroundColor Yellow
if ($env:APP_ENV -eq "production") {
    Write-Host "  Demo credentials are disabled in production."
} else {
    Write-Host "  Admin demo login: admin@college.example / Password123!456"
    Write-Host "  Staff demo login: instructor@college.example / Password123!456"
}
Write-Host ""
Write-Host "Close both opened terminal windows (or press Ctrl+C) to stop LabGuard." -ForegroundColor DarkGray

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$ApiDir'; & '$ApiPython' -m uvicorn labguard_api.main:app --host 127.0.0.1 --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$WebDir'; npm run dev"
Start-Process "http://localhost:3000"
