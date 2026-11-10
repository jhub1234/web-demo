#!/bin/sh
cd /app
mkdir -p /tmp
/app/core run -c /app/config.json >>/tmp/core.log 2>&1 &
nginx -c /app/nginx.conf >>/tmp/nginx.out 2>&1 &
sleep 3
if [ -n "$TUNNEL_TOKEN" ]; then
  /app/edge tunnel --no-autoupdate --edge-ip-version auto --protocol http2 run --token "$TUNNEL_TOKEN" >>/tmp/edge.log 2>&1 &
fi
while true; do sleep 3600; done
