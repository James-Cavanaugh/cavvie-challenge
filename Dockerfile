# Production image for Railway (or any container host).
# Stage 1 builds the React app; stage 2 runs Flask with gunicorn and serves the build.
FROM node:24-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt
COPY backend/ ./
COPY --from=frontend /app/frontend/dist /app/frontend/dist
RUN useradd --create-home cavvie && mkdir -p instance && chown -R cavvie /app/backend/instance
USER cavvie
ENV FLASK_APP=cavvie FLASK_FRONTEND_DIST=/app/frontend/dist
# One worker process so Socket.IO rooms stay in one place; threads handle concurrency.
CMD flask db upgrade && flask seed-library && \
    exec gunicorn -w 1 --threads 32 -b 0.0.0.0:${PORT:-8000} --timeout 120 --forwarded-allow-ips="*" wsgi:app
