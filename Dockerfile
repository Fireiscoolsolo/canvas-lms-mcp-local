# Canvas MCP Local in a container, for people who don't want Node.js on their computer. The README's Docker section has
# the settings for an AI app. It talks over stdin and stdout, so it needs `docker run -i` and opens no port.
# Pinned to a version and its digest, so a rebuild uses exactly what was tested. To update, pick a newer node:22
# alpine tag on Docker Hub and its sha256 digest.
FROM node:22.23.4-alpine3.24@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .

# Downloaded files and the list of changes go to /data. Mount a folder of yours there to keep them.
ENV NODE_ENV=production CANVAS_DOWNLOAD_DIR=/data CANVAS_STATE_DIR=/data/.state
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
CMD ["node", "/app/index.js"]
