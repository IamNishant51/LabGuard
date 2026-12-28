#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="$ROOT/services/api"
WEB_DIR="$ROOT/apps/web"
API_PY="$API_DIR/.venv/bin/python"

echo "=== Starting LabGuard ==="

if [ ! -x "$API_PY" ]; then
  echo "[1/4] Creating Python virtual environment for API..."
  (cd "$API_DIR" && python3.12 -m venv .venv && "$API_PY" -m pip install -e ".[dev]")
fi

if [ ! -f "$API_DIR/.env" ] && [ -z "${DATABASE_URL:-}" ]; then
  export DATABASE_URL="sqlite:///labguard.db"
fi

# One-click demo sign-in on the login page (development mode only).
export NEXT_PUBLIC_DEMO_MODE=1
export NEXT_PUBLIC_DEMO_ADMIN_EMAIL="admin@college.example" NEXT_PUBLIC_DEMO_ADMIN_PASSWORD='Password123!456'
export NEXT_PUBLIC_DEMO_STAFF_EMAIL="instructor@college.example" NEXT_PUBLIC_DEMO_STAFF_PASSWORD='Password123!456'

echo "[2/4] Preparing database & demo data..."
(cd "$API_DIR" && "$API_PY" -m alembic upgrade head && "$API_PY" seed_demo.py)

if [ ! -d "$WEB_DIR/node_modules/tailwindcss" ]; then
  echo "[3/4] Installing Web Console packages..."
  (cd "$WEB_DIR" && npm ci)
fi

echo "[4/4] Launching API (http://127.0.0.1:8000) and Web Console (http://localhost:3000)..."
if [ "${APP_ENV:-development}" = "production" ]; then
  echo "  Demo credentials are disabled in production."
else
  echo "  Admin demo login: admin@college.example / Password123!456"
  echo "  Staff demo login: instructor@college.example / Password123!456"
fi
echo "Press Ctrl+C to stop both services."

(cd "$API_DIR" && "$API_PY" -m uvicorn labguard_api.main:app --host 127.0.0.1 --port 8000) &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true' EXIT

(cd "$WEB_DIR" && npm run dev)
