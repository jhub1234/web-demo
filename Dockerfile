FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates nginx && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /app/www /app/bin
COPY config.json /app/config.json
COPY nginx.conf /app/nginx.conf
COPY www/index.html /app/www/index.html
COPY start.sh /app/start.sh
RUN chmod +x /app/start.sh
EXPOSE 8000
CMD ["/app/start.sh"]
