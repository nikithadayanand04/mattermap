#!/usr/bin/env bash
# One command to set up and start MATTERMAP: builds the C++ core, the website, and serves both.
#   ./run.sh            → http://localhost:8000
#   PORT=9000 ./run.sh
set -euo pipefail
cd "$(dirname "$0")"
PORT="${PORT:-8000}"

if [ ! -x backend/.venv/bin/python ]; then
  echo "→ Creating Python environment"
  python3 -m venv backend/.venv
  backend/.venv/bin/pip install -q --upgrade pip
  backend/.venv/bin/pip install -q -r backend/requirements-dev.txt
fi

echo "→ Building C++ core (pybind11)"
(cd backend && .venv/bin/python setup.py -q build_ext --inplace >/dev/null)

if [ ! -d node_modules ]; then
  echo "→ Installing website dependencies"
  npm install --silent
fi
echo "→ Building website"
npx vite build --logLevel error

echo "→ Starting MATTERMAP on http://127.0.0.1:${PORT}  (API docs: /docs)"
cd backend && exec .venv/bin/uvicorn app.main:app --host "${HOST:-127.0.0.1}" --port "${PORT}"
