#!/bin/sh
set -e
cd /app
/app/core run -c /app/config.json &
nginx -c /app/nginx.conf &
sleep 2
if [ -n "$TUNNEL_TOKEN" ]; then
  /app/edge tunnel --no-autoupdate --edge-ip-version auto --protocol http2 run --token "$TUNNEL_TOKEN" &
fi
wait
