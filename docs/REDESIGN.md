# Radiant Hope Store — "Second Sunrise" redesign

Figma: **Radiant Hope Store — Second Sunrise** (https://www.figma.com/design/mJoYfNriKoy7iwVNDQgs2A) —
pages `00 Foundations`, `01 Components`, `02 Storefront — Desktop`, `03 Storefront — Mobile & Tablet`,
`04 Account & Seller`.

## The idea

The brand's inspiration is a *second sunrise*. The site is built as **one day in light**: every area of
the store is an hour of that day, and every hour is made only from the existing brand palette.

| Area | Hour | Ground / ink / accent | Hero composition |
|---|---|---|---|
| Homepage | Dawn | forest-900 / paper / gold | Full-bleed photograph rising from a gold horizon line; newest arrival in the corner |
| Clothing | Noon studio | paper / ink / forest | Fashion editorial — oversized type running across the newest piece |
| Food & groceries | Market morning | cream / forest-900 / forest | A wide market band, then headline and the newest find in a card |
| Bodycare | Quiet hour | sage-50 / forest-900 / forest-600 | One centred still-life in an arch, the headline split either side |
| Household | Golden hour | cream / ink / gold-700 | A full room photograph and a warm panel holding the newest piece |
| Footwear | Evening | forest-950 / paper / gold | Type in stride, the newest pair at an angle, a strip of arrivals |

What was taken from VividSites (principles, not layouts): the two-tone display headline
(statement + quieter clause), small data labels in image corners, wordmarks and headlines laid
directly against full-bleed photography, quiet chrome around loud imagery, one strong entrance.

## Design system

- **Colour** — unchanged brand colours (`paper #faf8f3`, `cream #f3ede3`, `forest #294b3c`,
  `sage #a8b5a0`, `gold #c5a46d`, `ink #292929`) plus darker/lighter steps
  (`forest-950/900/600/300`, `sage-100/50`, `gold-700/100`, `cream-deep`, `ink-muted`).
  Each hour maps them to roles (`--t-bg`, `--t-surface`, `--t-ink`, `--t-muted`, `--t-accent`,
  `--t-action`) via `[data-hour]` — see `src/styles.css`. Figma mirrors this as the
  "Theme / Hour of day" variable collection with one mode per hour.
- **Type** — Cormorant Garamond Light for display (the second clause in italic accent),
  DM Sans for text. Fluid steps: `--step-hero`, `--step-display`, `--step-section`, `--step-card`.
- **Components** — `Button` (primary / ghost / paper / quiet), `SourceBadge`
  (Latest arrival / Featured by the store / Limited campaign), `ProductCard` (4:5 photo,
  quiet meta row, serif name, quick add / quick view), `Frame` + `Picture` (responsive WebP,
  reserved aspect ratio), header, footer with newsletter, menu sheet, search overlay, toast.
- **Motion** — see "Cinema" below.

## Cinema (motion)

Code: `src/components/store/Slideshow.tsx`, `src/lib/cinema.tsx`, `src/cinema.css`,
`src/lib/router.tsx` (page transitions), `src/data/imageSets.ts`.

- **Six-image sets, five seconds each.** Home hero, story, the five category tiles, the market band,
  the golden-hour room, sign-in and About each play a six-image set. Each frame drifts slowly
  (Ken Burns) and the next *rises* over it from the bottom edge with a gold horizon line riding the
  wipe; small frames dissolve through a focus pull instead. Images load just before they are
  needed. A thin progress bar shows the rhythm.
- **Category hero reels.** The big frame on Clothing, Bodycare and Footwear is a reel of the newest
  arrivals (spotlight first), padded to six with the category's atmosphere. Product frames carry a
  caption naming the product and link to it.
- **The cursor.** Touching a slideshow plays its next scene at once. Photographs drift against the
  cursor and a soft light follows it (the "lens"); product cards lift and reveal their second photo;
  the touched category tile comes forward while the others fall into shadow; buttons lean toward
  the cursor and a fill sweeps across; a gold cursor ring trails the pointer and names what it is
  over ("View", "Explore").
- **Navigation.** Hovering a category in the header drops a dark preview panel: the hour, the
  two-tone headline, three photographs rising in sequence and the newest arrival. Page changes are
  View Transitions: the old page sinks back into the dark while the new one rises over it; the header
  stays in place. Opening a product from a card flies its photograph into the product page's
  gallery. Pages open instantly from a cache warmed on hover.
- **Restraint.** One switch (the pause button on any large slideshow) pauses every slideshow;
  slideshows also pause off-screen, in background tabs and during keyboard focus. Cursor effects run
  only for mouse pointers. Under `prefers-reduced-motion` slideshows start paused, wipes become
  simple fades, and the lens, magnetism, cursor ring and page transitions are off. Nothing delays a
  click: links and buttons work during every animation.

## Dynamic spotlight

Code: `server/catalog.ts` (rules), `server/routes/store.ts` (public), `server/routes/merchandising.ts`
(seller), `prisma/schema.prisma` (`SpotlightOverride`).

- A product is **eligible** only if `PUBLISHED`, has a `publishedAt` in the past, at least one
  image, and an active category. Drafts and archived products never appear.
- **Newest** always means newest `publishedAt` (not `createdAt`). A category's scope includes its
  subcategories. Each top-level category resolves independently; the homepage resolves across all.
- **Priority:** an active *campaign* (`PROMOTION`, with an end date) → a seller *pin* (`PINNED`) →
  the *automatic* newest product. An override whose product is no longer eligible is skipped.
- Overrides are never deleted; ending one sets `endedAt` and writes an audit log entry. Products
  are never overwritten — a newer product simply becomes the automatic choice and the previous
  one stays in New Arrivals and the collection.
- Public: `GET /api/home`, `GET /api/categories/:slug/landing`. Seller:
  `GET /api/seller/merchandising`, `GET /api/seller/merchandising/:scope/candidates`,
  `POST /api/seller/merchandising/overrides`, `POST /api/seller/merchandising/restore-automatic`.
- Seller UI: **Seller → Spotlight & merchandising** shows each page's current product, its source,
  what automatic would choose, and pin / campaign / restore controls with a live hero preview.

## Phase log

| Phase | Completed | Preserved | Remaining |
|---|---|---|---|
| 1 Audit | Read the React/Vite/Tailwind/Express/Prisma app, all routes and tests | — | — |
| 2 VividSites | Inspected in a real browser; principles above | — | — |
| 3 Brand | Palette, fonts and logo/wordmark identified from code | All brand colours and the wordmark | No logo file has been supplied |
| 4–8 Figma | Variables (palette, six hour modes, layout), text styles, Button / Spotlight source / Product card / Header components, homepage, five category pages, mobile & tablet, PDP, bag, customer overview, seller spotlight screen | — | Figma frames are the design reference; the coded pages are now the source of truth |
| 9 Frontend | New design system, clean URLs (`/c/:slug`, `/p/:slug`, `/bag`, `/account/:tab`), one `CategoryLandingPage` driven by `src/data/experiences.ts`, new home, shop, PDP, quick view, bag, account, about | Seller workspace, policies, credits; old `/?view=` links redirect | — |
| 10 Backend | Spotlight model + rules + seller API; public serializer (fixes cost price leaking to shoppers); subcategory-aware filtering; specifications; namespaced subcategory slugs; newsletter; profile & password endpoints | All existing endpoints and permissions | Checkout stays disabled until a payment provider is verified (unchanged) |
| 11 Motion | Sunrise entrance, reveals, hover, press, toast, menu sheet, view transitions, reduced motion | — | — |
| 12–13 Testing | `tests/spotlight.test.ts` (10-step scenario × 5 categories, archive fallback, subcategories), `e2e/` Playwright suite (navigation, search, filter, sort, PDP, bag, quick view, customer account, seller publish → pin → restore through the UI, reduced motion, keyboard, overflow at 1440 / 834 / Pixel 7) | Existing API tests (one flaky test fixed — it shared the database with parallel files) | — |
| 15 Cinema | Six-image 5-second slideshows on every image set, category reels, cursor lens / magnetism / ring, navigation preview, View Transition page changes with a shared product photograph, hover prefetch; `e2e/cinema.spec.ts` | All shopping flows (re-verified) | — |
| 14 Refinement | Production bundle fixed (Vite was inheriting `NODE_ENV=development` from `.env`: 555 kB → 291 kB), photography upgraded to 1600px with WebP srcsets | — | Replace the temporary Unsplash stand-ins with real store photography |

## Deploying

Railway: see [DEPLOY-RAILWAY.md](DEPLOY-RAILWAY.md) (`railway.json` + `Dockerfile`).

## Running it

```bash
npm run db:deploy && npm run db:seed      # schema + categories + owner account
npm run db:seed:demo                      # optional local demo catalogue (tagged "demo")
npm run dev                               # http://127.0.0.1:3001
npm test                                  # API tests
npm run test:e2e                          # browser tests (needs OWNER_EMAIL / OWNER_PASSWORD)
python3 scripts/optimize-images.py        # after adding bundled photography
```

The demo catalogue is for development only: it uses the stand-in photographs, refuses to run with
`NODE_ENV=production`, creates no reviews or customers, and is removed with
`npm run db:seed:demo -- --remove`.
