#!/usr/bin/env bash
# Starts the game at http://localhost:8000, or on another port. Usage: ./run.sh [--reset [showroom]] [port]
# --reset makes a new world; the last one is kept in db.sqlite3.before-reset. showroom: a small one for development, its token is "showroom".
set -euo pipefail
cd "$(dirname "$0")"
world=(new_world --if-empty)
if [ "${1:-}" = --reset ]; then
  shift
  world=(new_world --reset)
  if [ "${1:-}" = showroom ]; then
    world=(seed_showroom --reset)
    shift
  fi
fi
port="${1:-8000}"
python="$(conda info --base)/envs/ants/bin/python"

if [ ! -x "$python" ]; then
  echo "Missing conda environment. Create it with: conda env create -f environment.yml" >&2
  exit 1
fi

if [ "${world[1]}" = --reset ] && [ -f db.sqlite3 ]; then
  for part in "" -wal -shm; do   # SQLite may keep the last changes beside
    rm -f "db.sqlite3.before-reset$part"
    [ ! -f "db.sqlite3$part" ] || mv "db.sqlite3$part" "db.sqlite3.before-reset$part"
  done
fi
"$python" manage.py migrate -v 0
# Without --reset, fills an empty database only; an existing world is kept.
"$python" manage.py "${world[@]}"
"$python" manage.py build_wiki
"$python" manage.py runserver "localhost:$port"
