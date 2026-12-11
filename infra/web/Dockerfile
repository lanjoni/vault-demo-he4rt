# Gere o dist do Vite sem levar o Node nem o código-fonte para a imagem final.
FROM node:24-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_DOCS_BASE_URL=https://github.com/lanjoni/vault-demo-he4rt/blob/main/docs/
ENV VITE_DOCS_BASE_URL=$VITE_DOCS_BASE_URL
RUN npm run build

# Nginx serve o dist e encaminha somente as rotas da demo ao Vault.
FROM nginx:alpine
COPY --from=build /app/dist/ /usr/share/nginx/html/
COPY infra/nginx/default.conf /etc/nginx/conf.d/default.conf
