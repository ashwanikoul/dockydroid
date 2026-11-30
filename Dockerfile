FROM python:3.12-alpine

WORKDIR /app

COPY web/ /app/web/
COPY nas/server.py /app/nas/server.py

RUN mkdir -p /app/data /app/photos && \
    adduser -D -u 1000 docky && \
    chown -R docky:docky /app

USER docky

ENV DOCKY_HOST=0.0.0.0 \
    DOCKY_PORT=8088 \
    DOCKY_WEB_DIR=/app/web \
    DOCKY_DATA_DIR=/app/data \
    DOCKY_PHOTOS_DIR=/app/photos

EXPOSE 8088

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:8088/api/health || exit 1

CMD ["python3", "/app/nas/server.py"]
