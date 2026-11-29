# Deploying Radiant Hope Store on Railway

The repository is ready for Railway: `railway.json` tells Railway to build the `Dockerfile`,
run database migrations before each release, and only switch traffic over once
`/api/health` answers.

## What happens on each deploy

1. **Build** — the `Dockerfile` installs dependencies, generates the Prisma client, typechecks,
   compiles the server and bundles the storefront, then keeps production dependencies only.
2. **Start** — `npm start`, which runs `docker-entrypoint.sh` (also the Dockerfile's command and
   `railway.json`'s start command, so every route in leads through it):
   - applies any pending database migrations (`prisma migrate deploy`, retried while the database
     comes up; a no-op when the schema is current, and locked so concurrent starts are safe);
   - runs the seed, which only *creates* what is missing (the five categories, the owner account,
     two default settings) and never changes anything the seller has edited;
   - starts the server on Railway's `PORT`. The server checks the database is reachable and its
     tables exist before it accepts traffic, and exits with an explanation if not.
3. **Health check** — Railway waits for `GET /api/health` to report the database as connected
   before routing traffic; a failed deploy leaves the previous version running.

The app therefore never needs a separate migration step: a brand-new, empty PostgreSQL database
is set up on the first start.

## One-time setup

1. **Create the project.** In Railway: *New Project → Deploy from GitHub repo* → choose
   `radiant-hope` (deploy the branch you want live). Railway finds `railway.json` and the Dockerfile.
2. **Add PostgreSQL.** In the project: *New → Database → PostgreSQL*.
3. **Set variables on the app service** (*Variables* tab):

   | Variable | Value | Notes |
   |---|---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` | Reference variable — uses Railway's private network |
   | `OWNER_EMAIL` | the owner's email | Creates the seller account on the first deploy |
   | `OWNER_PASSWORD` | 12–128 characters | Used only when the account is first created |
   | `OWNER_NAME` | e.g. `Store owner` | Optional |
   | `STORE_CURRENCY` | e.g. `USD` or `LRD` | Three-letter currency code |
   | `PAYMENT_PROVIDER` | `unconfigured` | Checkout stays closed until a provider is verified |

   Do **not** set `PORT` (Railway provides it). `NODE_ENV=production` is already set in the image.
   After the owner account exists you may remove `OWNER_PASSWORD`; the seed never changes an
   existing account's password.
4. **Give it an address.** *Settings → Networking → Generate Domain* (or add a custom domain and
   point a CNAME at it). HTTPS is automatic.
5. **Deploy**, then open `https://<your-domain>/account`, sign in as the owner — you land in the
   seller workspace at `/seller` — and add your products. The first published product in
   each category becomes its spotlight automatically.

Region: *EU West (Amsterdam)* is the closest Railway region to Liberia.

## Shopify Storefront (optional)

The server can read products from a Shopify store through the Storefront API
(`@shopify/storefront-api-client`, configured in `server/shopify.ts`). Calls are made by the
server, so the token never reaches the browser. Add these variables to the app service:

| Variable | Value |
|---|---|
| `SHOPIFY_STORE_DOMAIN` | `your-store.myshopify.com` (your shop's own domain — not `myshopify.com`) |
| `SHOPIFY_STOREFRONT_PRIVATE_TOKEN` | Preferred on a server. Or set `SHOPIFY_STOREFRONT_ACCESS_TOKEN` (public token) instead |
| `SHOPIFY_API_VERSION` | Optional; defaults to `2026-10`. Shopify supports each quarterly version for about a year |

Get a token from Shopify admin: install the **Headless** sales channel (or create a custom app
with Storefront API access) and copy its Storefront API access token(s).

Check it with `GET /api/shopify/status` (shows whether it is configured and what is wrong — never
the token) and `GET /api/shopify/products?first=10` (latest products, cached for 60 seconds).

## Things to know

- **One replica.** Sign-in and newsletter rate limits are kept in memory per instance. Run a
  single replica (the default); more replicas would each keep their own limits.
- **Product photos** are added as URLs (a path under `/images/` or an `https://` address); the app
  stores no uploaded files, so no Railway volume is needed. The bundled photographs are temporary
  Unsplash stand-ins — see `/credits`.
- **The demo catalogue** (`npm run db:seed:demo`) is for local development only and refuses to run
  when `NODE_ENV=production`. Never point it at the Railway database.
- **Checkout** remains disabled until a payment provider is integrated and verified
  (see `PAYMENT-PROVIDER-REPORT.md`); shoppers can browse, save items and fill their bag.
- **Backups**: enable backups on the PostgreSQL service in Railway.
- **Rollback**: redeploy a previous deployment from the *Deployments* tab. Migrations only add to
  the schema, so an earlier build runs against the newer database.

## Testing the production image locally

```bash
docker build -t radiant-hope .
```

```bash
docker run --rm -p 3001:3001 -e DATABASE_URL="postgresql://…" radiant-hope
```

Then open http://localhost:3001 to browse. Session cookies are always `Secure` in production, so
signing in only works over HTTPS — test sign-in on the Railway domain.

## Troubleshooting: the app returns 500/503 or will not start

On startup the server logs where it is connecting (password hidden) and waits up to ~30 seconds
for the database. If it cannot connect it **refuses to start**, so the deploy fails and Railway
keeps the previous version live, instead of answering every request with an error. Open the app
service's **Deploy Logs** and look for the `[database]` lines; each failure is explained:

| Log says | Fix |
|---|---|
| `points at this container itself (localhost)` | `DATABASE_URL` was copied from `.env.example`. Replace it with the reference `${{Postgres.DATABASE_URL}}`. |
| `DATABASE_URL is not set` | Add the variable to the **app** service (not only the database service). |
| `PostgreSQL service cannot be reached` (`*.railway.internal`) | The database service must be in the **same project and environment**; the reference must use its exact name (`${{Postgres.DATABASE_URL}}` for a service called *Postgres*); its latest deployment must be *Active*. |
| `the tables do not exist: migrations have not been applied` | Something starts `dist-server/server/index.js` directly. Use `npm start` (or `sh docker-entrypoint.sh`) as the start command — both apply migrations first. |
| `rejected the username or password` | The database was recreated — re-select the reference so it carries the new credentials. |

If the database goes away while the app is running, pages show "briefly unavailable" (HTTP 503)
and `/api/health` reports `unreachable`; the app reconnects on its own when the database returns.
After changing a variable, Railway redeploys automatically, and the start step applies any pending
migrations before the server listens.
