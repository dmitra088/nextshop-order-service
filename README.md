# nextshop-order-service

[![CI](https://github.com/dmitra088/nextshop-order-service/actions/workflows/ci.yml/badge.svg)](https://github.com/dmitra088/nextshop-order-service/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> Part of **[NextShop](https://github.com/dmitra088/nextshop-infra)**: Next.js 16 multi-zone microfrontends with Express 5 + PostgreSQL
> services. [Live demo](https://140-245-254-0.sslip.io) · [Architecture](https://github.com/dmitra088/nextshop-infra/blob/main/docs/architecture.md) ·
> [All eleven repos](https://github.com/dmitra088/nextshop-infra#repos)

**Skeleton — Phase 2.** NextShop's orders API: Express 5 + PostgreSQL (Drizzle). For now the cart and placed orders
live in web-kit's cookie-backed demo stores. This repo holds the structure, tooling, health routes, auth wiring, and
`order_db`'s schema with its migrations, ready for the real endpoints.

- Owns `/api/orders/*` behind the gateway (contracts §2). Dev port **4002**, container port 4000.
- `GET /healthz` and `GET /api/orders/healthz` → `{"ok":true,"service":"order-service","sha":"<GIT_SHA>"}` with
  `Cache-Control: no-store`.
- Example route: `GET /api/orders` needs a signed-in customer. `requireUser` asks auth-service's
  `get-session?disableRefresh=true` with the forwarded cookie, so the route returns 401 without a session and 503 if
  auth-service is down. It then validates the query and answers
  `501 {"error":{"code":"not_implemented","message":"Arrives in Phase 2; the zones use web-kit mock data until then."}}`.
- Writes must be JSON (`requireJson`, otherwise 415) from the gateway origin (`requireSameOrigin`, otherwise 403).
  There's no CORS.

## Install

`@dmitra088/nextshop-service-kit` comes from GitHub Packages, which needs a token even for your own private packages.
`.npmrc` reads it from `NODE_AUTH_TOKEN`, and the GitHub CLI's token works (it has `read:packages`):

```powershell
# PowerShell (the variable lasts for this terminal only)
$env:NODE_AUTH_TOKEN = gh auth token
npm ci
```

```sh
# Git Bash, macOS, Linux
NODE_AUTH_TOKEN=$(gh auth token) npm ci
```

Without it npm stops with `E401 Unauthorized … nextshop-service-kit`. If a failed install leaves a half-written
`node_modules` that Windows won't let npm remove (`EPERM`), close editors using the folder, delete `node_modules` and
run the install again.

On its own this repo runs only order-service, at http://localhost:4002. To run the whole site, clone
[nextshop-infra](https://github.com/dmitra088/nextshop-infra), the workspace root: `npm run clone` there fetches every
repo into place, then `npm install` (with the same token) and `npm run dev` serve it at http://localhost:3000.

## Layout

```
src/
  index.ts                 env → logger → pg pool → app → listen → graceful shutdown
  app.ts                   health, JSON + same-origin guards, routers, 404 and error handlers
  config/env.ts            zod env (local defaults outside production)
  db/client.ts             Drizzle over the pg Pool (connects lazily), with relations
  db/schema.ts             order_db as database.md defines it: carts, wishlists, addresses, orders, returns, events
  db/statuses.ts           statuses and transitions shared by the CHECKs, zod and the code (text + CHECK, never pgEnum)
  modules/orders/
    orders.routes.ts         requireUser for the whole router, then URL → middleware → controller
    orders.controller.ts     HTTP in/out; takes the user id from res.locals.user, never from the client
    orders.service.ts        business rules (501 for now)
    orders.repository.ts     Drizzle queries (draft history query with items, visible statuses only)
    orders.schema.ts         zod request schemas
migrations/                drizzle-kit output: 0000_init.sql and meta/ (commit both with every schema change)
```

Each layer only talks to the next one down. Shared plumbing comes from `@dmitra088/nextshop-service-kit`.

## Configuration

| Var | Local default | Production |
|---|---|---|
| `PORT` | `4002` | `4000` (set in the image) |
| `DATABASE_URL` | `postgres://order_user:order_dev_password@127.0.0.1:55432/order_db` | required |
| `AUTH_INTERNAL_URL` | `http://localhost:4000` | required (`http://auth-service:4000`) |
| `PUBLIC_URL` | `http://localhost:3000` | required (`https://dXXXX.cloudfront.net`) |
| `LOG_LEVEL` | `info` | |
| `GIT_SHA` | `dev` | baked in from the build arg |

Because of these defaults, `npm run dev` at the workspace root works without a `.env` or a running database. See
[`.env.example`](.env.example).

## Develop

```sh
npm run dev -w services/order-service          # tsx watch on :4002
npm run lint -w services/order-service
npm run typecheck -w services/order-service
npm run test -w services/order-service         # app on port 0 + a stub auth-service: health, 401, 501, guards
npm run build -w services/order-service
npm run db:generate -w services/order-service  # SQL migrations from src/db/schema.ts → migrations/
npm run db:check -w services/order-service     # drizzle-kit check (no database needed)
npm run db:migrate -w services/order-service   # apply them to the local order_db (root `npm run db:migrate`: both)
```

## Phase 2 checklist

- Run the migrations at startup (service-kit 0.2.0's `migrateOrExit`) and copy `migrations/` into the image.
- Implement `OrdersService.listForUser` and order detail. Add place-order to replace web-kit's `orders` cookie: price
  lines from catalog-service, never from the client; 8% tax; free delivery.
- Returns, and admin order views behind `requireAdmin({ authInternalUrl })`.
- Set the repo variable `DEPLOY_ENABLED=true` and add the service to the prod compose file.

## Docker and CI

- `Dockerfile`: multi-stage `node:24-alpine`. `npm ci` takes the GitHub Packages token as a BuildKit secret, then
  `tsc` and `npm prune --omit=dev --omit=optional`. The runtime runs as non-root with `ENV PORT=4000`, a Node `fetch` healthcheck on
  `/healthz`, and `CMD ["node","dist/index.js"]`.
- `ci.yml`: lint, typecheck, a check that `migrations/` matches the schema, test and build, on pull requests (or run
  by hand).
- `deploy.yml`: calls the shared `deploy-app.yml` with `app: order-service` and `health-path: /api/orders/healthz`,
  but only when the repo variable `DEPLOY_ENABLED` is `true`. It stays unset until Phase 2.

## License

[MIT](LICENSE) © 2026 Debjoy Mitra
