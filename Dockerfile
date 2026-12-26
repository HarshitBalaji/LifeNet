FROM node:22-bookworm-slim AS node
FROM python:3.12-slim-bookworm
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && node --version
COPY backend backend
COPY dashboard dashboard
COPY src src
CMD ["python","-m","uvicorn","backend.app:app","--host","127.0.0.1","--port","8080","--workers","1"]
