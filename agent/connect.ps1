# Connect this Windows PC to LabGuard. Runs in the foreground: closing the
# window (or Ctrl+C) stops reporting. Uses labguard-agent.exe when it sits next
# to this script, otherwise Python 3.12.
$ErrorActionPreference = "Stop"
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Exe = Join-Path $Here "labguard-agent.exe"
$Python = Join-Path $Here ".venv\Scripts\python.exe"

function Stop-WithMessage([string]$Text) {
    Write-Host ""
    Write-Host "NOT CONNECTED: $Text" -ForegroundColor Red
    exit 1
}
function Test-Quietly([scriptblock]$Command) {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "SilentlyContinue"
    try { & $Command *> $null; return ($LASTEXITCODE -eq 0) } catch { return $false }
    finally { $ErrorActionPreference = $previous }
}

Write-Host "=== LabGuard agent on $env:COMPUTERNAME ===" -ForegroundColor Cyan

$Server = $env:LABGUARD_API_BASE_URL
if (-not $Server) { $Server = Read-Host "Server address (example: 192.168.1.20)" }
$Server = $Server.Trim().TrimEnd("/")
if ($Server -notmatch "^https?://") { $Server = "http://$Server" }
if ($Server -match "^http://[^:/]+$") { $Server = "${Server}:8000" }

try { Invoke-WebRequest "$Server/api/v1/health" -UseBasicParsing -TimeoutSec 8 | Out-Null }
catch {
    Stop-WithMessage "This PC cannot reach $Server. Check that the server is running (start-lan.bat), both PCs are on the same network, and the server's firewall allows port 8000."
}
Write-Host "Server reached: $Server" -ForegroundColor Green

$Key = $env:LABGUARD_AGENT_TOKEN
if (-not $Key) { $Key = Read-Host "Setup key (from the computer's page in LabGuard)" }
if (-not $Key.Trim()) { Stop-WithMessage "A setup key is required." }

$env:LABGUARD_API_BASE_URL = $Server
$env:LABGUARD_AGENT_TOKEN = $Key.Trim()

if (Test-Path $Exe) {
    & $Exe
    exit $LASTEXITCODE
}
if (-not (Test-Quietly { & $Python -c "import labguard_agent, psutil, httpx" })) {
    Write-Host "Installing the agent (first run only, needs internet)..."
    if (Test-Quietly { py -3.12 --version }) { py -3.12 -m venv --clear (Join-Path $Here ".venv") }
    elseif (Test-Quietly { python -c "import sys; sys.exit(sys.version_info[:2] != (3, 12))" }) { python -m venv --clear (Join-Path $Here ".venv") }
    else { Stop-WithMessage "labguard-agent.exe is missing and Python 3.12 is not installed. Copy the LabGuard-Agent folder made by build-kit.bat to this PC." }
    & $Python -m pip install --disable-pip-version-check -q -e $Here
    if ($LASTEXITCODE -ne 0) { Stop-WithMessage "Installing the agent failed. Read the messages above." }
}
& $Python -m labguard_agent
exit $LASTEXITCODE
