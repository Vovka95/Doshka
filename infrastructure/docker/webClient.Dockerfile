FROM node:20-alpine AS development

WORKDIR /app

COPY package.json package-lock.json ./
COPY webClient/package.json ./webClient/package.json

RUN npm run web:ci

COPY webClient/index.html webClient/vite.config.ts webClient/tailwind.config.ts ./webClient/
COPY webClient/tsconfig.json webClient/tsconfig.app.json webClient/tsconfig.node.json ./webClient/
COPY webClient/config ./webClient/config
COPY webClient/src ./webClient/src
COPY webClient/public ./webClient/public

CMD ["npm", "run", "web:dev"]
