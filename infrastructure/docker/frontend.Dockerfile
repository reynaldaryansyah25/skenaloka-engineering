FROM node:24-alpine AS build
WORKDIR /app
COPY apps/web/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund --prefer-offline --fetch-retries=4 --maxsockets=8
COPY apps/web ./
RUN npm run build

FROM nginx:1.28-alpine
COPY infrastructure/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
