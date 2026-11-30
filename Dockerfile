# Image de l'API AML : construction en deux étapes, exécution sans droits administrateur (AGENTS.md §3).
# Aucun secret dans l'image : DATABASE_URL, API_KEYS… sont fournis à l'exécution par l'environnement.

FROM node:22-alpine AS construction
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
# `prisma generate` ne se connecte pas à la base, mais prisma.config.ts exige la variable.
RUN DATABASE_URL="postgresql://construction@localhost/aucune" npx prisma generate && npm run build

FROM node:22-alpine AS execution
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=construction /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
