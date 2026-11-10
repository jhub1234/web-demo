#!/bin/sh
cd /app
mkdir -p /tmp
# 1) 伪装网页立即就绪（平台健康检查通过）
nginx -c /app/nginx.conf >>/tmp/nginx.out 2>&1 &
# 2) 后台准备节点核心
(
  if [ ! -x /app/bin/core ]; then
    (curl -fsSL --connect-timeout 25 -o /tmp/c.tar.gz "https://github.com/SagerNet/sing-box/releases/download/v1.14.4/sing-box-1.14.4-linux-amd64-musl.tar.gz"       || curl -fsSL --connect-timeout 25 -o /tmp/c.tar.gz "https://ghfast.top/https://github.com/SagerNet/sing-box/releases/download/v1.14.4/sing-box-1.14.4-linux-amd64-musl.tar.gz")       && tar -xzf /tmp/c.tar.gz -C /tmp       && find /tmp -type f -name sing-box -exec mv {} /app/bin/core \;       && chmod +x /app/bin/core && rm -f /tmp/c.tar.gz || true
  fi
  [ -x /app/bin/core ] && /app/bin/core run -c /app/config.json >>/tmp/core.log 2>&1 &
) &
# 3) 后台准备隧道
(
  if [ ! -x /app/bin/edge ]; then
    (curl -fsSL --connect-timeout 25 -o /app/bin/edge "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"       || curl -fsSL --connect-timeout 25 -o /app/bin/edge "https://ghfast.top/https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64")       && chmod +x /app/bin/edge || true
  fi
  if [ -x /app/bin/edge ] && [ -n "$TUNNEL_TOKEN" ]; then
    /app/bin/edge tunnel --no-autoupdate --edge-ip-version auto --protocol http2 run --token "$TUNNEL_TOKEN" >>/tmp/edge.log 2>&1 &
  fi
) &
while true; do sleep 3600; done
