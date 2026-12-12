FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS base
WORKDIR /srv
COPY package*.json ./
FROM base AS build
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY src ./src
COPY public ./public
COPY index.html vite.config.js ./
RUN npm run build
FROM base AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000 DATA_DIR=/srv/data
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && mkdir -p data backups && chown node:node data backups
COPY --from=build /srv/dist ./dist
COPY lib ./lib
COPY tools ./tools
COPY configs ./configs
COPY src/search.js ./src/search.js
COPY server.mjs LICENSE ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD ["node","tools/health.mjs"]
CMD ["node","server.mjs"]
