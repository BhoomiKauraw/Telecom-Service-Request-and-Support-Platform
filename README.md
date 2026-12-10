# Telecom Service Request & Support Platform

A telecom support platform with a React/Vite client and an Express API backed by PostgreSQL and Prisma. The API includes cookie-based authentication, role authorization, ticket management, comments, assignment, status history, and category listing.

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- PostgreSQL

## Getting started

From the project root, install each workspace's dependencies:

```bash
npm install
npm install --prefix client
npm install --prefix server
```

Configure `server/.env` using `server/.env.example` with a reachable PostgreSQL `DATABASE_URL` and a `JWT_SECRET` of at least 32 characters. Apply the existing database migration and generate the Prisma Client:

```bash
npm run db:deploy --prefix server
npm run prisma:generate --prefix server
```

The migrations include ticket, category, comment, history, and SLA models. The admin/SLA migration seeds priority targets and snapshots deadlines for existing tickets; deploy it with the command above. Changing a policy affects newly created tickets only.

The client uses `VITE_API_BASE_URL` for its API base URL. The default `/api` is proxied to `http://localhost:5000` by Vite during development. For a different deployment, set `VITE_API_BASE_URL` in `client/.env` (see `client/.env.example`) to the API's `/api` URL.

Start the client and API together:

```bash
npm run dev
```

- Client: http://localhost:5173
- API health check: http://localhost:5000/api/health
- Database health check: http://localhost:5000/api/health/db

Ticket endpoints are rooted at `/api/tickets`; active categories are available at `/api/categories`. Ticket endpoints require the authenticated session cookie set by `/api/auth/login`. Customers see their own tickets, agents can view open unassigned tickets and tickets assigned to them, and administrators can access all tickets. Agents claim available tickets with `PATCH /api/tickets/:id/claim`.

Administrators use `/admin` in the client for user and agent access management, category administration, SLA monitoring, analytics, and CSV reports. The corresponding `/api/admin/*` endpoints require an authenticated `ADMIN` account. Public registration continues to create customer accounts only; administrators provision agent accounts from the admin center.

### Initial production accounts

For a new production deployment, set `INITIAL_ADMIN_PASSWORD` and `INITIAL_STAFF_PASSWORD` as private environment variables. After deploying database migrations, run the bootstrap command once:

```bash
npm run db:bootstrap-accounts --prefix server
```

The script creates only missing accounts, verifies the expected active roles, and never changes an existing account's password. It is not run automatically when the server starts. Do not put production passwords in source control or build logs.

Agent public comments record the first response timestamp; internal notes do not. Ticket SLA deadlines are stored as per-ticket snapshots, so policy updates do not alter historical ticket targets. CSV exports omit passwords, authentication data, phone numbers, and customer email addresses.

## Other commands

```bash
npm run build
npm run lint
npm run start --prefix server
```

The Express API loads its configuration from environment variables, allows the local Vite origin through CORS, and exposes a health route for startup checks.

### Single-origin Render deployment

Deploy the repository root as one Render Web Service so Express serves `client/dist` and the API and Socket.IO share the same origin. Use:

```bash
npm ci --prefix server --include=dev && npm ci --prefix client --include=dev && npm run prisma:generate --prefix server && npm run build --prefix client
```

Set the Start Command to `npm start --prefix server`. Configure `CLIENT_URL` as the service's exact Render URL (for example, `https://telecom-support.onrender.com`) so Socket.IO accepts the same origin. The production client uses relative `/api` requests and connects Socket.IO to `window.location.origin`; the Vite proxy remains enabled for local development.