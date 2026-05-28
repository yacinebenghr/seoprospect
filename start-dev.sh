#!/usr/bin/env bash
# SEOProspect dev startup — run from the repo root
set -a
source .env
set +a

ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "=== SEOProspect Dev Start ==="

# Kill any existing processes
echo "[1/3] Stopping existing processes..."
pkill -f "node.*apps/backend/dist/main.js" 2>/dev/null || true
pkill -f "next dev" 2>/dev/null || true

# Check PostgreSQL
pg_isready -h localhost -p 5432 -U seoprospect >/dev/null 2>&1 || {
  echo "ERROR: PostgreSQL is not running. Start it first."
  exit 1
}

# Start backend
echo "[2/3] Starting backend on :4000..."
node "$ROOT/apps/backend/dist/main.js" > /tmp/backend.log 2>&1 &
until grep -q "successfully started\|Error" /tmp/backend.log 2>/dev/null; do sleep 1; done
grep -q "Error" /tmp/backend.log && { echo "Backend failed! Check /tmp/backend.log"; tail -10 /tmp/backend.log; exit 1; }
echo "  ✓ Backend running on http://localhost:4000"

# Start frontend
echo "[3/3] Starting frontend on :3000..."
pnpm --filter @seoprospect/frontend dev > /tmp/frontend.log 2>&1 &
until grep -q "Ready in\|Error" /tmp/frontend.log 2>/dev/null; do sleep 1; done
echo "  ✓ Frontend running on http://localhost:3000"

echo ""
echo "=== All services up ==="
echo "  Frontend: http://localhost:3000"
echo "  Backend:  http://localhost:4000"
echo ""
echo "Logs: /tmp/backend.log  /tmp/frontend.log"
