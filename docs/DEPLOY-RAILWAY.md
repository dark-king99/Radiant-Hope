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

## Selling through Shopify (Shopify Payments)

The web app owns the catalogue. Every product you create or edit in the seller workspace is copied
to Shopify; shoppers pay on Shopify's checkout; paid, cancelled and refunded orders come back to the
web app automatically. Code: `server/shopifyAdmin.ts` (sync), `server/routes/checkout.ts`
(checkout), `server/shopifyOrders.ts` + `server/routes/shopifyWebhooks.ts` (orders).

### 1. In Shopify

1. **Headless channel** — install the *Headless* sales channel and create a storefront. Copy its
   **private access token** (or public token).
2. **Admin API app** — since January 2026 apps are created in the **Dev Dashboard**
   (dev.shopify.com), not in the store admin. Create an app, give its version these Admin API
   scopes, then install it on your store:
   `write_products`, `read_products`, `write_inventory`, `read_inventory`, `read_locations`,
   `write_publications`, `read_publications`, `read_orders`.
   Copy its **Client ID** and **Client secret** (Settings). The app exchanges them for a token
   automatically (client credentials grant; tokens last 24 hours and are renewed).
3. **Shopify Payments** — activate it under *Settings → Payments*, and set your shipping rates and
   taxes under *Settings → Shipping and delivery* / *Taxes*. Checkout uses Shopify's settings.
4. **Currency** — Shopify sells in your store's currency. Keep product prices in the web app in
   the same currency.

### 2. Railway variables (app service)

| Variable | Value |
|---|---|
| `PAYMENT_PROVIDER` | `shopify` (switches checkout on) |
| `SHOPIFY_STORE_DOMAIN` | `your-store.myshopify.com` — the myshopify.com address, even if you use a custom domain |
| `SHOPIFY_STOREFRONT_PRIVATE_TOKEN` | Headless private token (or `SHOPIFY_STOREFRONT_ACCESS_TOKEN` for the public one) |
| `SHOPIFY_CLIENT_ID` / `SHOPIFY_CLIENT_SECRET` | From the Dev Dashboard app. (A legacy custom app's `shpat_` token can be given as `SHOPIFY_ADMIN_ACCESS_TOKEN` instead.) |
| `PUBLIC_URL` | `https://radiant-hope.up.railway.app` (your domain) — Shopify downloads product photos from it and sends webhooks to it. On Railway it defaults to the generated domain. |
| `SHOPIFY_API_VERSION` | Optional, defaults to `2026-10` |
| `SHOPIFY_LOCATION_ID` | Optional — the stock location (default: your first active location) |
| `SHOPIFY_PUBLICATION_IDS` | Optional — publish to these channels instead of auto-detecting "Headless" |
| `SHOPIFY_WEBHOOK_SECRET` | Optional — defaults to the client secret, which signs webhooks for app subscriptions |

### 3. In the seller workspace → Shopify

1. **Test connection** — confirms the credentials, stock location and Headless channel.
2. **Sync all products now** — sends the existing catalogue. After that, every save syncs on its
   own within seconds. Products tagged `demo` are never sent.
3. **Register order webhooks** (owner) — subscribes `orders/paid`, `orders/cancelled` and
   `refunds/create` to `PUBLIC_URL/api/shopify/webhooks`.

Then add something to the bag on the live site and press **Checkout**: you land on Shopify's
checkout. After paying, the order appears under *Orders* (and in the customer's account), stock
goes down and the bag empties.

### How the two systems stay in step

- The web app is the source of truth for products, prices, photos and stock; edits made directly in
  Shopify admin are overwritten by the next sync. Make catalogue changes here.
- Stock is sent as "available" at your Shopify location (reserved quantities held back). Shopify
  lowers its count when an order is paid; the webhook lowers it here and re-syncs, so both agree.
- Variants keep their Shopify IDs across edits, so customers' Shopify carts stay valid.
- Photos are uploaded when they change; unchanged photos are not re-sent.
- Photos uploaded from your device in the seller workspace are stored in the database (Railway's
  disk is replaced on every deploy) and served at `PUBLIC_URL/media/…`; Shopify downloads them from
  there. Links you paste must point straight at an image file (https://…jpg/png/webp).
- **Cancel and refund in Shopify admin** — that moves the money, and the change is copied here
  (stock returned on cancellation and on refunds marked "restock").
- Fulfilment: mark orders as fulfilled in Shopify if you want Shopify's shipping emails to go out.

Check the integration any time at `GET /api/shopify/status` (never shows tokens).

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
