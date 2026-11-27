# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
COPY content/ /src/content/
# Taligenkänningen (Whisper) serveras av appen själv; hämtas här, checkas inte in.
RUN npm run speech-model
RUN npm run build

FROM nginx:1.27-alpine AS runtime
RUN apk add --no-cache openssl
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY docker/nginx/10-self-signed-cert.sh /docker-entrypoint.d/10-self-signed-cert.sh
RUN chmod +x /docker-entrypoint.d/10-self-signed-cert.sh
COPY --from=build /src/frontend/dist /usr/share/nginx/html
EXPOSE 80 443
