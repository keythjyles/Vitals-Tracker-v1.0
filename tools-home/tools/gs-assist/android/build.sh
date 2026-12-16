#!/usr/bin/env bash
set -euo pipefail
GS_ASSIST_SOURCE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
exec python3 "$GS_ASSIST_SOURCE/scripts/build_nano.py" "$@"
