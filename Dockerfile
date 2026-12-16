FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY index.html mmf.html tsconfig.json vite.config.js ./
COPY src/ src/
COPY public/ public/
COPY tests/*.test.mjs tests/
RUN node --test tests/*.test.mjs && npm run build && \
    grep -q 'mmf.html' dist/index.html && grep -q 'v0.4.1' dist/mmf.html && \
    grep -oE 'assets/mmf-[A-Za-z0-9_-]+.js' dist/mmf.html > asset && \
    test -s "dist/$(cat asset)" && cd dist && sha256sum index.html mmf.html assets/*.js > /checksums

FROM nginx:alpine
ARG REVISION=local
LABEL org.opencontainers.image.title="BookFold MMF" \
      org.opencontainers.image.version="0.4.1" \
      org.opencontainers.image.revision=$REVISION
WORKDIR /usr/share/nginx/html
COPY --from=build /app/dist/ ./
COPY --from=build /checksums /checksums
COPY LICENSE ./
COPY nginx.conf /etc/nginx/conf.d/default.conf
RUN find . -type d -exec chmod 755 {} + && find . -type f -exec chmod 644 {} + && \
    chmod 644 /etc/nginx/conf.d/default.conf && sha256sum -c /checksums && nginx -t
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO /dev/null http://127.0.0.1/ && wget -qO /dev/null http://127.0.0.1/mmf.html || exit 1
