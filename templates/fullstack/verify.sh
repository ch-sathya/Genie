#!/bin/sh
set -eu
export CI=true
if [ -d backend ]; then service=backend; else service=library; fi
if [ -d "$service" ]; then
 (
 cd "$service"
 if [ -f pyproject.toml ]; then
  uv sync --locked --no-install-project --no-build
  export PATH="$PWD/.venv/bin:$PATH"
  python -m build --wheel --no-isolation
  ruff check app
  mypy app
  python -m pytest -q check.py
 else
  npm ci --ignore-scripts --no-fund --no-audit
  npm run verify
 fi
 )
fi
if [ -d web ]; then
 if [ -d backend ]; then
  (cd backend; if [ -f pyproject.toml ]; then exec .venv/bin/python -m uvicorn app.main:app --port 3000; else exec node start.mjs; fi) &
  pid=$!
  trap 'kill "$pid" 2>/dev/null || true' EXIT
 fi
 cd web
 npm ci --ignore-scripts --no-fund --no-audit
 if [ -n "${GITHUB_ACTIONS:-}" ]; then ./node_modules/.bin/playwright-core install --with-deps chromium; fi
 npm run verify
fi
