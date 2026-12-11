# Gere o dist do Vite sem levar o Node nem o código-fonte para a imagem final.
FROM node:24-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Nginx serve o dist e encaminha /v1/ ao Vault na rede do Compose.
FROM nginx:alpine
COPY --from=build /app/dist/ /usr/share/nginx/html/
COPY infra/nginx/default.conf /etc/nginx/conf.d/default.conf
