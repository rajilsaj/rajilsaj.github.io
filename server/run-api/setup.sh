#!/usr/bin/env bash
# One-time setup of the run API on the Hetzner server. Run it as root, on the server:
#
#   curl -fsSL https://raw.githubusercontent.com/rajilsaj/rajilsaj.github.io/main/server/run-api/setup.sh -o setup.sh
#   sudo bash setup.sh
#
# Running it again later updates server.cjs and keeps the same token and data.
set -euo pipefail

RAW="https://raw.githubusercontent.com/rajilsaj/rajilsaj.github.io/main/server/run-api"
APP_DIR=/opt/rajil-run-api
DATA_DIR=/var/lib/rajil-run-api
ENV_FILE=/etc/rajil-run-api.env
UNIT=/etc/systemd/system/rajil-run-api.service
SVC_USER=runapi

[ "$(id -u)" = "0" ] || { echo "Run this with sudo."; exit 1; }

if ! command -v node >/dev/null 2>&1; then
  echo "Installing Node.js..."
  apt-get update -qq && apt-get install -y -qq nodejs
fi

id "$SVC_USER" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$SVC_USER"
mkdir -p "$APP_DIR" "$DATA_DIR"
curl -fsSL "$RAW/server.cjs" -o "$APP_DIR/server.cjs"
chown -R "$SVC_USER":"$SVC_USER" "$DATA_DIR"
chmod 750 "$DATA_DIR"

NEW_TOKEN=""
if [ ! -f "$ENV_FILE" ]; then
  NEW_TOKEN="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  printf 'RUN_API_TOKEN=%s\nRUN_API_FILE=%s/workouts.json\nRUN_API_PORT=8788\n' "$NEW_TOKEN" "$DATA_DIR" > "$ENV_FILE"
fi
chown root:"$SVC_USER" "$ENV_FILE"
chmod 640 "$ENV_FILE"

cat > "$UNIT" <<UNIT_EOF
[Unit]
Description=rajil.me run API (receives workouts for /run)
After=network.target

[Service]
User=$SVC_USER
EnvironmentFile=$ENV_FILE
ExecStart=$(command -v node) $APP_DIR/server.cjs
Restart=on-failure
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DATA_DIR

[Install]
WantedBy=multi-user.target
UNIT_EOF

systemctl daemon-reload
systemctl enable --quiet rajil-run-api
systemctl restart rajil-run-api
sleep 1
# the address the API listens on (127.0.0.1, or the Docker gateway when Caddy runs in Docker)
API_HOST="$(grep -s '^RUN_API_HOST=' "$ENV_FILE" | cut -d= -f2)"
API_HOST="${API_HOST:-127.0.0.1}"
if curl -fsS -m 5 "http://$API_HOST:8788/api/run/health"; then
  echo "  <- the API is running on $API_HOST:8788"
else
  echo "The API did not answer on $API_HOST:8788. Look at: journalctl -u rajil-run-api -n 20 --no-pager"
fi

echo
if curl -fsS -m 5 https://rajil.me/api/run/health >/dev/null 2>&1; then
  echo "https://rajil.me/api/run/health answers: Caddy is already connected. Nothing else to do."
else
  echo "Last step, by hand: tell Caddy to pass /api/run/* to the API."
  echo "See server/run-api/README.md (it differs when Caddy runs in Docker)."
fi
echo
if [ -n "$NEW_TOKEN" ]; then
  echo "Your token (put it in the Shortcut; it is shown only this once):"
  echo
  echo "    $NEW_TOKEN"
  echo
  echo "It is stored in $ENV_FILE if you need it again (sudo cat $ENV_FILE)."
else
  echo "Token unchanged. To see it: sudo cat $ENV_FILE"
fi
