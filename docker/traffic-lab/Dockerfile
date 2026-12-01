FROM grafana/k6:0.57.0 AS k6
FROM node:22-alpine
WORKDIR /app
COPY --from=k6 /usr/bin/k6 /usr/local/bin/k6
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && mkdir /results && chown node:node /results
COPY src ./src
COPY performance ./performance
USER node
CMD ["node", "src/modules/traffic-lab/worker.js"]
