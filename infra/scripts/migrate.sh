#!/bin/bash
set -e

if [ -z "$DATABASE_URL" ]; then
  echo "Error: DATABASE_URL is not set"
  exit 1
fi

MIGRATIONS_DIR="$(dirname "$0")/../../apps/backend/src/database/migrations"

echo "Running migrations from $MIGRATIONS_DIR..."

for f in "$MIGRATIONS_DIR"/V*.sql; do
  echo "Running $f..."
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done

echo "Migrations complete."
