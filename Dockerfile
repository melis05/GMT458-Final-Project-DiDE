# DiDE web application (Node.js). The PostGIS database runs in its own container,
# see docker-compose.app.yml.
FROM node:22-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

# Dependencies first: this layer is reused as long as package*.json does not change
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY . .

# Run as the unprivileged "node" user. It only owns the folders the app writes to:
# uploaded photos and the server-side caches.
RUN mkdir -p public/uploads .dide_cache \
 && chown -R node:node public/uploads .dide_cache case_study
USER node

# Route calculation (OSRM) needs its own containers, so it is off by default
ENV PORT=3000 OSRM_AUTOSTART=false
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "index.js"]
