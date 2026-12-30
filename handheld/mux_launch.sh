#!/bin/sh
# HELP: Xiangqi
# GRID: Xiangqi
# ICON: xiangqi
. /opt/muos/script/var/func.sh
APP_BIN="xiangqi"
SETUP_APP "$APP_BIN" "modern"
cd /run/muos/storage/application/Xiangqi || exit 1
./xiangqi >xiangqi.log 2>&1
