#!/bin/sh
# Make sure the SQLite folder exists and belongs to pwuser (volumes are often mounted as root),
# then run the app as the unprivileged pwuser that the Playwright image provides.
set -e
DATA_DIR="$(dirname "${DATABASE_PATH:-/data/a11ymend.db}")"
mkdir -p "$DATA_DIR"
if [ "$(id -u)" = "0" ]; then
  chown -R pwuser:pwuser "$DATA_DIR"
  export HOME=/home/pwuser
  exec setpriv --reuid=pwuser --regid=pwuser --init-groups "$@"
fi
exec "$@"
