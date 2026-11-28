import { useEffect, useRef, useState } from "react";
import { apiRequest, errorMessage, fetchCached, landingUrl, peek, publishedLabel, rememberProduct, type LandingData, type Spotlight, type StoreProduct } from "../../lib/api";
import { categorySet, productReel } from "../../data/imageSets";
import Slideshow from "./Slideshow";
import { Frame } from "../../lib/media";
import { categoryPath, productPath, setQuery } from "../../lib/router";
import { useParallax, useStore } from "../../lib/store";
import { experienceFor, type Experience } from "../../data/experiences";
import ProductCard from "./ProductCard";
import { ArrowIcon, optionSummary, Price, RisingLines, SourceBadge } from "./ui";

type HeroProps = { experience: Experience; spotlight: Spotlight | null; arrivals: StoreProduct[]; name: string; slug: string };

/**
 * One landing page for every category. The hero composition and "hour of the day"
 * come from the category's experience; the spotlight product always comes from the
 * database (newest published, or the seller's pin / campaign).
 */
export default function CategoryLandingPage({ slug, query }: { slug: string; query: URLSearchParams }) {
  const [data, setData] = useState<LandingData | null>(() => peek<LandingData>(landingUrl(slug)) ?? null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");
    fetchCached<LandingData>(landingUrl(slug))
      .then((result) => {
        if (!active) return;
        setData(result);
        document.title = `${result.category.name} | Radiant Hope Store`;
      })
      .catch((requestError) => active && setError(errorMessage(requestError)));
    return () => { active = false; };
  }, [slug]);

  const experience = experienceFor(slug, data?.category.name, data?.category.description);

  if (error) {
    return (
      <main id="main" className="page" data-hour="noon">
        <div className="shell empty-state">
          <h1 className="page-title">This collection is resting.</h1>
          <p>{error}</p>
          <a className="btn btn--primary" href="/shop">Browse all products</a>
        </div>
      </main>
    );
  }

  const heroProps: HeroProps = { experience, spotlight: data?.spotlight ?? null, arrivals: data?.newArrivals ?? [], name: data?.category.name ?? "", slug };
  return (
    <main id="main" data-hour={experience.hour}>
      {!data ? (
        <section className="cat-hero"><div className="shell skeleton skeleton--hero" aria-busy="true" aria-label="Loading collection" /></section>
      ) : experience.layout === "market" ? <MarketHero {...heroProps} />
        : experience.layout === "still" ? <StillHero {...heroProps} />
        : experience.layout === "room" ? <RoomHero {...heroProps} />
        : experience.layout === "evening" ? <EveningHero {...heroProps} />
        : <EditorialHero {...heroProps} />}
      {data && <Collection data={data} slug={slug} query={query} />}
    </main>
  );
}

function SpotInfo({ spotlight, experience, compact = false }: { spotlight: Spotlight | null; experience: Experience; compact?: boolean }) {
  const { addToBag } = useStore();
  const [adding, setAdding] = useState(false);
  if (!spotlight) {
    return (
      <div className="hero-empty sunrise__fade">
        <span className="meta">Coming soon</span>
        <p>The first pieces for this collection are being chosen. The newest will appear here as soon as they are published.</p>
      </div>
    );
  }
  const { product } = spotlight;
  const single = product.variants.length === 1 ? product.variants[0] : null;
  const canQuickAdd = single && single.stockQuantity - single.reservedQuantity > 0;
  const details = [publishedLabel(product.publishedAt), optionSummary(product)].filter(Boolean);
  return (
    <div className="spot-info sunrise__fade">
      <SourceBadge source={spotlight.source} />
      {spotlight.headline && <p className="spot-info__headline">{spotlight.headline}</p>}
      <h2><a href={productPath(product.slug)}>{product.name}</a></h2>
      <p className="spot-info__meta"><Price product={product} />{details.map((detail) => <span key={detail}>· {detail}</span>)}</p>
      {spotlight.source === "PROMOTION" && spotlight.endsAt && (
        <p className="spot-info__meta">Campaign ends {new Date(spotlight.endsAt).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</p>
      )}
      <div className="spot-info__actions">
        <a className="btn btn--primary" href={productPath(product.slug)}>{experience.cta} <ArrowIcon /></a>
        {!compact && canQuickAdd && (
          <button className="btn btn--ghost" type="button" disabled={adding} onClick={async () => { setAdding(true); await addToBag(single.id, { name: product.name, image: product.images[0]?.url }); setAdding(false); }}>
            {adding ? "Adding…" : "Add to bag"}
          </button>
        )}
      </div>
    </div>
  );
}

/** The hero's main frame: a reel of the newest arrivals (spotlight first), padded with the category's atmosphere. */
function SpotImage({ spotlight, arrivals, slug, className, sizes, frameStyle }: { spotlight: Spotlight | null; arrivals: StoreProduct[]; slug: string; className: string; sizes: string; frameStyle?: React.CSSProperties }) {
  const products = spotlight ? [spotlight.product, ...arrivals.filter((item) => item.id !== spotlight.product.id)] : arrivals;
  products.forEach(rememberProduct);
  return (
    <div className={`${className} sunrise__media`} style={{ display: "block", ...frameStyle }} data-vt>
      <Slideshow slides={productReel(products, slug)} label="New arrivals" sizes={sizes} priority vtMedia cursor="View" style={{ height: "100%", borderRadius: "inherit" }} />
    </div>
  );
}

/* 1 — Clothing: a fashion editorial. Oversized type runs across the newest piece. */
function EditorialHero({ experience, spotlight, arrivals, slug }: HeroProps) {
  const [first, second] = experience.headline;
  const [a, ...b] = first.split(" ");
  return (
    <section className="cat-hero cat-hero--editorial sunrise" aria-labelledby="cat-title">
      <div className="shell cat-hero__grid">
        <h1 id="cat-title" className="display">
          <span className="sunrise__line" style={{ "--i": 0 } as React.CSSProperties}><span>{a}</span> </span>
          <span className="sunrise__line indent" style={{ "--i": 1 } as React.CSSProperties}><span>{b.join(" ")}</span> </span>
          <span className="sunrise__line" style={{ "--i": 2 } as React.CSSProperties}><span><em>{second}</em></span></span>
        </h1>
        <SpotImage spotlight={spotlight} arrivals={arrivals} slug={slug} className="cat-hero__product" sizes="(max-width: 900px) 100vw, 42vw" />
        <div className="cat-hero__side">
          <p className="lead sunrise__fade">{experience.lead}</p>
          <SpotInfo spotlight={spotlight} experience={experience} />
        </div>
      </div>
    </section>
  );
}

/* 2 — Food & groceries: the market at morning. A wide band of produce, then the newest find. */
function MarketHero({ experience, spotlight, slug }: HeroProps) {
  const image = spotlight?.product.images[0];
  return (
    <section className="cat-hero cat-hero--market sunrise" aria-labelledby="cat-title">
      <div className="shell">
        <Slideshow slides={categorySet(slug)} label={`${experience.hourLabel} scenes`} sizes="100vw" priority controls="full" className="cat-hero__band sunrise__media" cursor="Market" />
        <div className="cat-hero__grid">
          <h1 id="cat-title" className="display">
            <RisingLines lines={experience.headline[0].split(". ").map((part, index, all) => (index < all.length - 1 ? `${part}.` : part))} accentFrom={1} />
            {" "}<span className="after sunrise__fade">{experience.headline[1]}</span>
          </h1>
          <div className="cat-hero__right">
            <div className="spot-card">
              {spotlight && image ? (
                <a href={productPath(spotlight.product.slug)} className="zoom-host" aria-label={`View ${spotlight.product.name}`} data-vt data-cursor="View" ref={() => rememberProduct(spotlight.product)}>
                  <span data-vt-media style={{ display: "block" }}><Frame src={image.url} alt={image.alt} sizes="200px" priority zoom /></span>
                </a>
              ) : <Frame src="/images/rotations/food-2.jpg" alt="" sizes="200px" />}
              <SpotInfo spotlight={spotlight} experience={experience} compact />
            </div>
            <p className="lead sunrise__fade">{experience.lead}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* 3 — Bodycare: the quiet hour. One still-life, centred, with the headline either side. */
function StillHero({ experience, spotlight, arrivals, slug }: HeroProps) {
  return (
    <section className="cat-hero cat-hero--still sunrise" aria-labelledby="cat-title">
      <div className="shell cat-hero__grid">
        <div className="cat-hero__left">
          <h1 id="cat-title" className="display"><RisingLines lines={[experience.headline[0]]} accentFrom={9} /><span className="sr-only"> {experience.headline[1]}</span></h1>
          <p className="lead sunrise__fade">{experience.lead}</p>
        </div>
        <SpotImage spotlight={spotlight} arrivals={arrivals} slug={slug} className="cat-hero__arch" sizes="(max-width: 900px) 78vw, 30vw" />
        <div className="cat-hero__right">
          <p className="display" aria-hidden="true" style={{ fontSize: "clamp(3.2rem, 1rem + 6.4vw, 8rem)" }}><RisingLines lines={[experience.headline[1]]} accentFrom={0} /></p>
          <SpotInfo spotlight={spotlight} experience={experience} />
        </div>
      </div>
    </section>
  );
}

/* 4 — Household: golden hour at home. A full room, and a warm panel holding the newest piece. */
function RoomHero({ experience, spotlight, slug }: HeroProps) {
  const scene = useRef<HTMLDivElement>(null);
  useParallax(scene, 0.1);
  const image = spotlight?.product.images[0];
  return (
    <section className="cat-hero cat-hero--room sunrise" aria-labelledby="cat-title">
      <div ref={scene} className="frame cat-hero__scene sunrise__media">
        <Slideshow slides={categorySet(slug)} label={`${experience.hourLabel} scenes`} sizes="100vw" priority controls="full" lens={false} hoverAdvance={false} style={{ height: "100%", borderRadius: 0 }} />
      </div>
      <div className="shell">
        <div className="cat-hero__panel">
          <h1 id="cat-title" className="display"><RisingLines lines={experience.headline} accentFrom={1} /></h1>
          <p className="lead sunrise__fade">{experience.lead}</p>
          <div className="spot-row">
            {spotlight && image ? (
              <a href={productPath(spotlight.product.slug)} aria-label={`View ${spotlight.product.name}`} data-vt data-cursor="View" ref={() => rememberProduct(spotlight.product)}><span data-vt-media style={{ display: "block" }}><Frame src={image.url} alt={image.alt} sizes="96px" zoom /></span></a>
            ) : <span />}
            <SpotInfo spotlight={spotlight} experience={experience} compact />
          </div>
        </div>
      </div>
    </section>
  );
}

/* 5 — Footwear: evening, movement. Type in stride, the newest pair at an angle, a strip of arrivals. */
function EveningHero({ experience, spotlight, arrivals, slug }: HeroProps) {
  return (
    <section className="cat-hero cat-hero--evening sunrise" aria-labelledby="cat-title">
      <div className="shell cat-hero__grid">
        <h1 id="cat-title" className="display"><RisingLines lines={experience.headline} accentFrom={1} /></h1>
        <SpotImage spotlight={spotlight} arrivals={arrivals} slug={slug} className="cat-hero__product" sizes="(max-width: 900px) 82vw, 46vw" />
        <div className="cat-hero__side">
          <div className="cat-hero__side-row">
            <p className="lead sunrise__fade">{experience.lead}</p>
            <SpotInfo spotlight={spotlight} experience={experience} />
          </div>
          {arrivals.length > 0 && (
            <div className="sunrise__fade">
              <p className="meta muted" style={{ marginBottom: 12 }}>Also new this week</p>
              <div className="motion-strip">
                {arrivals.slice(0, 3).map((product) => (
                  <a key={product.id} href={productPath(product.slug)} className="zoom-host" aria-label={product.name} data-vt data-cursor="View" ref={() => rememberProduct(product)}>
                    {product.images[0] && <span data-vt-media style={{ display: "block" }}><Frame src={product.images[0].url} alt="" sizes="128px" zoom /></span>}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* The shoppable collection under every hero: subcollections, sort, stock, search. */
function Collection({ data, slug, query }: { data: LandingData; slug: string; query: URLSearchParams }) {
  const sub = query.get("sub");
  const sort = query.get("sort") ?? "newest";
  const inStock = query.get("stock") === "1";
  const search = query.get("q") ?? "";
  const [draft, setDraft] = useState(search);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const activeSub = data.subcategories.find((item) => item.slug === sub);

  useEffect(() => { setPage(1); }, [sub, sort, inStock, search]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({ category: activeSub?.slug ?? slug, sort, page: String(page), pageSize: "12" });
    if (inStock) params.set("inStock", "true");
    if (search) params.set("search", search);
    apiRequest<{ products: StoreProduct[]; total: number }>(`/api/products?${params}`)
      .then((result) => {
        if (!active) return;
        setProducts((current) => (page === 1 ? result.products : [...current, ...result.products]));
        setTotal(result.total);
        setError("");
      })
      .catch((requestError) => active && setError(errorMessage(requestError)))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [activeSub?.slug, inStock, page, search, slug, sort]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (draft === search) return;
      const next = new URLSearchParams(query);
      if (draft.trim()) next.set("q", draft.trim()); else next.delete("q");
      setQuery(next);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [draft, query, search]);

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(query);
    if (value) next.set(key, value); else next.delete(key);
    setQuery(next);
  };

  const filtered = Boolean(sub || search || inStock || sort !== "newest");
  return (
    <>
      {!filtered && data.featured.length > 0 && (
        <section className="shell shelf" aria-labelledby="featured-title">
          <div className="section-head"><h2 id="featured-title">Featured <em style={{ color: "var(--t-accent)" }}>by the store</em></h2></div>
          <div className="product-rail">{data.featured.map((product) => <ProductCard key={product.id} product={product} showCategory={false} sizes="(max-width: 900px) 70vw, 24vw" />)}</div>
        </section>
      )}
      {!filtered && data.bestSellers.length > 0 && (
        <section className="shell shelf" aria-labelledby="best-title">
          <div className="section-head"><h2 id="best-title">Best <em style={{ color: "var(--t-accent)" }}>sellers</em></h2></div>
          <div className="product-rail">{data.bestSellers.map((product) => <ProductCard key={product.id} product={product} showCategory={false} sizes="(max-width: 900px) 70vw, 24vw" />)}</div>
        </section>
      )}
      <section className="collection" id="collection" aria-labelledby="collection-title" style={{ marginTop: "clamp(48px, 6vw, 96px)" }}>
        <div className="shell">
          <div className="section-head" style={{ marginBottom: 24 }}>
            <h2 id="collection-title" className="display display--section">{activeSub ? activeSub.name : `The ${data.category.name.toLowerCase()} collection`}</h2>
            <p className="collection__count" aria-live="polite">{loading && page === 1 ? "Loading…" : `${total} product${total === 1 ? "" : "s"}`}</p>
          </div>
          <div className="collection__bar">
            <nav className="chip-row" aria-label={`${data.category.name} collections`}>
              <a className="chip" href={`${categoryPath(slug)}#collection`} aria-current={!activeSub ? "page" : undefined} onClick={(event) => { event.preventDefault(); update("sub", null); }}>
                All <small>{data.total}</small>
              </a>
              {data.subcategories.map((item) => (
                <a className="chip" key={item.id} href={`${categoryPath(slug)}?sub=${item.slug}#collection`} aria-current={activeSub?.slug === item.slug ? "page" : undefined} onClick={(event) => { event.preventDefault(); update("sub", item.slug); }}>
                  {item.name} <small>{item.productCount}</small>
                </a>
              ))}
            </nav>
            <div className="collection__tools">
              <label className="field-inline">
                <span className="sr-only">Search {data.category.name}</span>
                <input type="search" placeholder={`Search ${data.category.name.toLowerCase()}`} value={draft} maxLength={120} onChange={(event) => setDraft(event.target.value)} />
              </label>
              <label className="field-inline">
                <span className="muted">Sort</span>
                <select value={sort} onChange={(event) => update("sort", event.target.value === "newest" ? null : event.target.value)}>
                  <option value="newest">Newest</option>
                  <option value="price-asc">Price: low to high</option>
                  <option value="price-desc">Price: high to low</option>
                  <option value="name">Name</option>
                </select>
              </label>
              <label className="field-inline">
                <input type="checkbox" checked={inStock} onChange={(event) => update("stock", event.target.checked ? "1" : null)} />
                In stock
              </label>
            </div>
          </div>
          {error && <p className="empty-state" role="alert">{error}</p>}
          {products.length > 0 ? (
            <>
              <div className="product-grid">{products.map((product, index) => <ProductCard key={product.id} product={product} showCategory={Boolean(!activeSub && product.category.slug !== slug)} priority={index < 4 && false} />)}</div>
              {products.length < total && (
                <div className="load-more"><button className="btn btn--quiet" type="button" disabled={loading} onClick={() => setPage((value) => value + 1)}>{loading ? "Loading…" : "Show more"}</button></div>
              )}
            </>
          ) : loading ? (
            <div className="product-grid" aria-busy="true">{[0, 1, 2, 3].map((key) => <div className="skeleton skeleton--card" key={key} />)}</div>
          ) : (
            <div className="empty-state">
              <h3>{filtered ? "Nothing matches just yet." : "This collection is being prepared."}</h3>
              <p>{filtered ? "Try another collection, clear the search, or include items that are sold out." : "New pieces will appear here as soon as they are published."}</p>
              {filtered && <a className="btn btn--quiet" href={categoryPath(slug)}>Clear filters</a>}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
