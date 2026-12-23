FROM node:20-alpine AS development

WORKDIR /app

COPY package.json package-lock.json ./
COPY webApi/package.json ./webApi/package.json

RUN npm run api:ci

COPY webApi/nest-cli.json webApi/tsconfig.json webApi/tsconfig.build.json ./webApi/
COPY webApi/src ./webApi/src

RUN npm run api:build

CMD ["npm", "run", "api:start:dev"]
