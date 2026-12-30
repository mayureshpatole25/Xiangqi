#!/bin/sh
# muOS sets up SDL through External - Ports before starting this file.
cd "$(dirname "$0")/../../ports/xiangqi" || exit 1
if [ "${1:-}" = "--check" ]; then
    exec ./xiangqi --check
fi
exec ./xiangqi >xiangqi.log 2>&1
