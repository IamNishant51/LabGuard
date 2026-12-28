#!/usr/bin/env bash
# Connect this Ubuntu PC to LabGuard. Runs in the foreground; Ctrl+C stops it.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PY="$HERE/.venv/bin/python"

stop() { echo; echo "NOT CONNECTED: $1" >&2; exit 1; }

echo "=== LabGuard agent on $(hostname) ==="
SERVER="${LABGUARD_API_BASE_URL:-}"
[ -n "$SERVER" ] || read -rp "Server address (example: 192.168.1.20): " SERVER
SERVER="${SERVER%/}"
[[ "$SERVER" =~ ^https?:// ]] || SERVER="http://$SERVER"
[[ "$SERVER" =~ ^http://[^:/]+$ ]] && SERVER="$SERVER:8000"
KEY="${LABGUARD_AGENT_TOKEN:-}"
[ -n "$KEY" ] || read -rp "Setup key (from the computer's page in LabGuard): " KEY
[ -n "$KEY" ] || stop "A setup key is required."

if ! "$PY" -c "import labguard_agent, psutil, httpx" 2>/dev/null; then
  command -v python3.12 >/dev/null || stop "Python 3.12 is missing. Ubuntu 24.04: sudo apt install python3.12-venv"
  echo "Installing the agent (first run only, needs internet)..."
  python3.12 -m venv --clear "$HERE/.venv" || stop "Run: sudo apt install python3.12-venv"
  "$PY" -m pip install --disable-pip-version-check -q -e "$HERE"
fi
"$PY" -c 'import sys, httpx; httpx.get(sys.argv[1] + "/api/v1/health", timeout=8).raise_for_status()' "$SERVER" 2>/dev/null \
  || stop "This PC cannot reach $SERVER. Check the server is running, both PCs share the network, and its firewall allows port 8000."
echo "Server reached: $SERVER"
export LABGUARD_API_BASE_URL="$SERVER" LABGUARD_AGENT_TOKEN="$KEY"
exec "$PY" -m labguard_agent
