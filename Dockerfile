# Node 24 (npm 11), la misma versión que el entorno de desarrollo: un lockfile generado
# en local debe pasar `npm ci` aquí sin diferencias de formato entre versiones de npm.
FROM node:24-alpine AS deps
# openssl es requerido por el motor de consultas de Prisma en Alpine.
RUN apk add --no-cache openssl
WORKDIR /app
COPY package*.json ./
# El CLI `prisma` es dependencia de ejecución (generate aquí, migrate deploy al arrancar).
RUN npm ci --omit=dev

FROM node:24-alpine AS runtime
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
# .dockerignore deja fuera node_modules del equipo, .env, uploads, tests y docs.
COPY . .
RUN npx prisma generate
EXPOSE 3000
CMD ["node", "src/server.js"]
