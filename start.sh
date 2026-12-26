#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
case "${1:-local}" in
  local|n8n) export ENGINE="${1:-local}" ;;
  docker)
    # Linux host network reaches the existing loopback-bound n8n instance.
    umask 077
    mkdir -p .runtime
    if [[ ! -s .runtime/db-password ]]; then
      od -An -N32 -tx1 /dev/urandom | tr -d ' \n' > .runtime/db-password
    fi
    export LIFENET_PASSWORD
    LIFENET_PASSWORD="$(cat .runtime/db-password)"
    exec docker compose up --build ;;
  *) echo "Use bash start.sh local, bash start.sh n8n or bash start.sh docker"; exit 1 ;;
esac
command -v node >/dev/null || { echo "Install Node.js 20 or newer."; exit 1; }
node -e 'if(parseInt(process.versions.node)<20)throw Error("Install Node.js 20 or newer")'
if [[ ! -e .venv/bin/python ]]; then python3 -m venv .venv; fi
if ! cmp -s requirements.txt .venv/installed.txt; then
  .venv/bin/python -m pip install -r requirements.txt
  cp requirements.txt .venv/installed.txt
fi
echo "LifeNet ($ENGINE) at http://127.0.0.1:${PORT:-8080}"
exec .venv/bin/python -m uvicorn backend.app:app --host 127.0.0.1 --port "${PORT:-8080}" --workers 1
