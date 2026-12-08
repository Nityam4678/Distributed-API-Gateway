FROM node:22-alpine AS dependencies
WORKDIR /app
COPY package*.json ./
RUN apk add --no-cache python3 make g++ && npm ci --omit=dev

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN mkdir -p /chaos && chown node:node /chaos
COPY --from=dependencies /app/node_modules ./node_modules
COPY package*.json README.md ./
COPY src ./src
COPY docs ./docs
COPY performance ./performance
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
