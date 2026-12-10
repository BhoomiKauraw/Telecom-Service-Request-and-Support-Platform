# Telecom Service Request & Support Platform

An initial full-stack foundation for a telecom support experience. The client uses React, Vite, Tailwind CSS, and React Router; the API uses Node.js and Express. PostgreSQL, Prisma, authentication, and ticket workflows are intentionally reserved for later phases.

## Requirements

- Node.js 20.19+ or 22.12+
- npm

## Getting started

From the project root, install each workspace's dependencies:

```bash
npm install
npm install --prefix client
npm install --prefix server
```

Copy `server/.env.example` to `server/.env` to customize the API port or allowed client origin. The defaults work locally without an environment file.

Start the client and API together:

```bash
npm run dev
```

- Client: http://localhost:5173
- API health check: http://localhost:5000/api/health

## Other commands

```bash
npm run build
npm run lint
npm run start --prefix server
```

The Express API loads its configuration from environment variables, allows the local Vite origin through CORS, and exposes a health route for startup checks.