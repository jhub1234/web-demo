FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates nginx && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /app/www
RUN set -eux;     curl -fsSL -o /tmp/c.tar.gz "https://github.com/SagerNet/sing-box/releases/download/v1.14.4/sing-box-1.14.4-linux-amd64-musl.tar.gz" &&     tar -xzf /tmp/c.tar.gz -C /tmp &&     find /tmp -type f -name "sing-box" -exec mv {} /app/core \; ;     curl -fsSL -o /app/edge "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64" &&     chmod +x /app/core /app/edge && rm -f /tmp/c.tar.gz
COPY config.json /app/config.json
COPY nginx.conf /app/nginx.conf
COPY www/index.html /app/www/index.html
COPY start.sh /app/start.sh
RUN chmod +x /app/start.sh
EXPOSE 8001
CMD ["/app/start.sh"]
