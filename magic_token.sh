#!/usr/bin/env bash
# Prints a token that starts a game with the species of your choice, even in a full garden: paste it on the first screen of the game.
# Usage: ./magic_token.sh --sp dark|thief|amazon
set -euo pipefail
cd "$(dirname "$0")"
python=python
if command -v conda > /dev/null; then python="$(conda info --base)/envs/ants/bin/python"; fi
exec "$python" manage.py magic_token "$@"
