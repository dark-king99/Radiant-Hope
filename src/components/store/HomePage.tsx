import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { errorMessage, fetchCached, landingUrl, peek, prefetch, publishedLabel, rememberProduct, type HomeData, type StoreProduct } from "../../lib/api";
import { Frame } from "../../lib/media";
import { categorySet, imageSets } from "../../data/imageSets";
import Slideshow from "./Slideshow";
import { categoryPath, productPath } from "../../lib/router";
import { useParallax, useStore } from "../../lib/store";
import { experienceFor } from "../../data/experiences";
import ProductCard from "./ProductCard";
import { ArrowIcon, Price, RisingLines, SourceBadge } from "./ui";

/** Section ids the seller can reorder or hide from Seller → Homepage. */
export const homeSectionIds = ["hero", "story", "categories", "newArrivals", "featured", "message", "bestSellers", "offers", "testimonials"] as const;

const LEGACY_DEFAULT_HEADLINE = "Lifestyle goods for daily life";

function splitHeadline(text: string): string[] {
  if (text === "Every new day begins with something beautiful.") return ["Every new day", "begins with something", "beautiful."];
  const words = text.split(" ");
  if (words.length < 4) return [text];
  const cut = Math.ceil(words.length / 2.4);
  return [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
}

export default function HomePage() {
  const { storefront } = useStore();
  const [data, setData] = useState<HomeData | null>(() => peek<HomeData>("/api/home") ?? null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchCached<HomeData>("/api/home")
      .then((result) => active && setData(result))
      .catch((requestError) => active && setError(errorMessage(requestError)));
    return () => { active = false; };
  }, []);

  const custom = typeof storefront.heroHeadline === "string" && storefront.heroHeadline !== LEGACY_DEFAULT_HEADLINE ? storefront.heroHeadline : null;
  const headline = custom ?? "Every new day begins with something beautiful.";
  const lead = typeof storefront.heroDescription === "string" && storefront.heroDescription
    ? storefront.heroDescription
    : "Discover thoughtfully selected essentials for your lifestyle. Find something that inspires confidence, comfort, and a little more joy in everyday living.";
  const heroSlides = typeof storefront.heroImage === "string" && storefront.heroImage
    ? [{ src: storefront.heroImage, alt: "Radiant Hope Store." }, ...imageSets.home.slice(1)]
    : imageSets.home;

  const layout = Array.isArray(storefront.homepageSections) ? (storefront.homepageSections as Array<{ id: string; visible?: boolean }>) : null;
  const order = (id: string): CSSProperties | undefined => {
    if (!layout) return undefined;
    const index = layout.findIndex((item) => item?.id === id);
    return index === -1 ? undefined : { order: index };
  };
  const visible = (id: string) => !layout || layout.find((item) => item?.id === id)?.visible !== false;

  const sections: Record<string, ReactNode> = {
    hero: <HomeHero headline={headline} lead={lead} slides={heroSlides} data={data} />,
    story: <Story />,
    categories: <Discover data={data} />,
    newArrivals: <Arrivals data={data} error={error} />,
    featured: data && data.featured.length > 0 && <Shelf title="Featured" accent="by the store." note="Chosen by Radiant Hope for this season." products={data.featured} />,
    message: <Message />,
    bestSellers: data && data.bestSellers.length > 0 && <Shelf title="Loved" accent="most." note="Our best sellers, by what customers buy." products={data.bestSellers} tone="cream" />,
    offers: data && data.specialOffers.length > 0 && <Shelf title="Special" accent="offers." note="Thoughtful pieces at a kinder price, while they last." products={data.specialOffers} />,
    testimonials: data && data.testimonials.length > 0 && <Voices data={data} />,
  };

  return (
    <main id="main" style={{ display: "flex", flexDirection: "column" }}>
      {homeSectionIds.filter(visible).map((id) => (
        <div key={id} style={order(id)}>{sections[id]}</div>
      ))}
    </main>
  );
}

function HomeHero({ headline, lead, slides, data }: { headline: string; lead: string; slides: typeof imageSets.home; data: HomeData | null }) {
  const media = useRef<HTMLDivElement>(null);
  useParallax(media, 0.12);
  const spotlight = data?.spotlight;
  return (
    <section className="home-hero sunrise" aria-labelledby="home-title" data-hour="dawn">
      <div className="home-hero__media sunrise__media" ref={media}>
        <Slideshow slides={slides} label="Radiant Hope — scenes from everyday life" sizes="100vw" priority controls="full" lens={false} hoverAdvance={false} className="home-hero__slideshow" />
      </div>
      {spotlight && <HeroSpotlight product={spotlight.product} source={spotlight.source} />}
      <div className="shell home-hero__content">
        <div className="horizon" aria-hidden="true" />
        <h1 id="home-title" className="display display--hero">
          <RisingLines lines={splitHeadline(headline)} accentFrom={1} />
        </h1>
        <div className="home-hero__foot sunrise__fade">
          <p className="lead">{lead}</p>
          <div className="home-hero__ctas">
            <a className="btn btn--primary" href="#arrivals">Explore the collection <ArrowIcon /></a>
            <a className="btn btn--ghost" href="#story">Our story</a>
          </div>
        </div>
      </div>
    </section>
  );
}

function HeroSpotlight({ product, source }: { product: StoreProduct; source: "AUTOMATIC" | "PINNED" | "PROMOTION" }) {
  const image = product.images[0];
  rememberProduct(product);
  return (
    <a className="hero-spotlight sunrise__fade" href={productPath(product.slug)} aria-label={`${product.name}, ${product.category.name}`} data-vt data-cursor="View">
      {image && <span data-vt-media style={{ display: "block" }}><Frame src={image.url} alt="" sizes="84px" priority /></span>}
      <span>
        <SourceBadge source={source} />
        <strong>{product.name}</strong>
        <small>{product.category.parent?.name ?? product.category.name} · <Price product={product} /></small>
      </span>
    </a>
  );
}

function Story() {
  return (
    <section className="section story" id="story" aria-labelledby="story-title" data-hour="noon" style={{ background: "var(--cream)" }}>
      <div className="shell story__grid">
        <div className="story__text">
          <h2 id="story-title" className="display display--section" data-reveal>
            More than products. <em>A story of new beginnings.</em>
          </h2>
          <p className="lead" data-reveal data-delay="1">
            Radiant Hope began with a second sunrise — a founder overcoming hard seasons and learning to start again.
            That journey taught us to notice courage, gratitude and the small things that make a day better.
          </p>
          <p className="story__quote" data-reveal data-delay="2">“Every new day is an opportunity to begin again.”</p>
          <div className="story__values" data-reveal data-delay="3" aria-label="What guides every choice">
            <span>Chosen with love</span><span>Quality</span><span>Affordability</span><span>Confidence & comfort</span>
          </div>
          <a className="text-link" href="/about" data-reveal>Read the full story <ArrowIcon /></a>
        </div>
        <div className="story__images">
          <div data-reveal="image"><Slideshow slides={imageSets.story} label="Scenes from home" sizes="(max-width: 900px) 60vw, 30vw" className="story__slides" cursor="Begin" /></div>
          <div data-reveal="image" data-delay="1"><Slideshow slides={imageSets.offer} label="Everyday goods" sizes="(max-width: 900px) 40vw, 20vw" offset={2500} transition="fade" className="story__slides story__slides--small" /></div>
        </div>
      </div>
    </section>
  );
}

function Discover({ data }: { data: HomeData | null }) {
  const { categories } = useStore();
  const list = data?.categories ?? categories.filter((category) => !category.parentId).map((category) => ({ ...category, spotlight: null }));
  return (
    <section className="section discover" id="categories" aria-labelledby="discover-title" data-hour="noon">
      <div className="shell">
        <div className="section-head">
          <h2 id="discover-title" className="display display--section" data-reveal>Five ways <em>to begin again.</em></h2>
          <p data-reveal data-delay="1">Each part of the store keeps its own hour of the day — from the noon studio to the evening walk home.</p>
        </div>
        <div className="discover__grid">
          {list.map((category, index) => {
            const experience = experienceFor(category.slug, category.name, category.description);
            const latest = category.spotlight?.product;
            return (
              <a
                className="discover-tile"
                href={categoryPath(category.slug)}
                key={category.id}
                data-reveal
                data-delay={String(index % 3)}
                data-cursor="Explore"
                onPointerEnter={() => prefetch(landingUrl(category.slug))}
                onFocus={() => prefetch(landingUrl(category.slug))}
              >
                <Slideshow
                  slides={category.imageUrl && !category.imageUrl.endsWith(`/${category.slug}.jpg`) ? [{ src: category.imageUrl, alt: experience.tile.alt }, ...categorySet(category.slug).slice(1)] : categorySet(category.slug)}
                  label={`${category.name} scenes`}
                  sizes={index === 4 ? "100vw" : "(max-width: 900px) 80vw, 50vw"}
                  offset={600 + index * 900}
                  className="discover-tile__media"
                />
                {latest && (
                  <span className="discover-tile__latest">
                    {latest.images[0] && <Frame src={latest.images[0].url} alt="" sizes="30px" />}
                    <span>New: {latest.name}</span>
                  </span>
                )}
                <span className="discover-tile__copy">
                  <span className="meta discover-tile__hour">{experience.hourLabel}</span>
                  <h3>{category.name}</h3>
                  <p>{experience.short}</p>
                  <span className="arrow" aria-hidden="true"><ArrowIcon size={18} /></span>
                </span>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Arrivals({ data, error }: { data: HomeData | null; error: string }) {
  const lead = data?.spotlight?.product ?? data?.newArrivals[0];
  const rest = (data?.newArrivals ?? []).filter((product) => product.id !== lead?.id).slice(0, 4);
  return (
    <section className="section arrivals" id="arrivals" aria-labelledby="arrivals-title" data-hour="noon">
      <div className="shell">
        <div className="section-head">
          <h2 id="arrivals-title" className="display display--section" data-reveal>Just <em>arrived.</em></h2>
          <p data-reveal data-delay="1">The newest published pieces appear here first — this page changes the moment the store adds something new.</p>
        </div>
        {error && <p className="empty-state" role="alert">{error}</p>}
        {!data && !error && (
          <div className="arrivals__layout" aria-busy="true" aria-label="Loading new arrivals">
            <div className="skeleton skeleton--card" />
            <div className="arrivals__grid">{[0, 1, 2, 3].map((key) => <div className="skeleton skeleton--card" key={key} />)}</div>
          </div>
        )}
        {data && !lead && (
          <div className="empty-state">
            <h3>New arrivals are on their way.</h3>
            <p>As soon as the store publishes its first products, the newest will appear here.</p>
          </div>
        )}
        {lead && (
          <div className="arrivals__layout">
            <a className="arrivals__lead zoom-host" href={productPath(lead.slug)} style={{ textDecoration: "none" }} data-vt data-cursor="View" ref={() => rememberProduct(lead)}>
              {data?.spotlight && <SourceBadge source={data.spotlight.source} />}
              {lead.images[0] && <span data-vt-media style={{ display: "block" }}><Frame src={lead.images[0].url} alt={lead.images[0].alt} sizes="(max-width: 900px) 100vw, 50vw" zoom reveal lens /></span>}
              <span className="product-card__meta" style={{ color: "var(--ink-muted)" }}>
                <span className="meta">{lead.category.parent?.name ?? lead.category.name} · {publishedLabel(lead.publishedAt)}</span>
                <Price product={lead} />
              </span>
              <h3>{lead.name}</h3>
            </a>
            <div className="arrivals__grid">
              {rest.map((product) => <ProductCard key={product.id} product={product} sizes="(max-width: 900px) 50vw, 24vw" />)}
            </div>
          </div>
        )}
        {lead && (
          <p style={{ marginTop: 40 }}><a className="btn btn--quiet" href="/shop">See everything new <ArrowIcon /></a></p>
        )}
      </div>
    </section>
  );
}

function Shelf({ title, accent, note, products, tone }: { title: string; accent: string; note: string; products: StoreProduct[]; tone?: "cream" }) {
  return (
    <section className="section" data-hour={tone === "cream" ? "market" : "noon"} aria-label={`${title} ${accent}`} style={{ paddingTop: "clamp(56px, 7vw, 104px)", paddingBottom: "clamp(56px, 7vw, 104px)" }}>
      <div className="shell">
        <div className="section-head">
          <h2 className="display display--section" data-reveal>{title} <em>{accent}</em></h2>
          <p data-reveal data-delay="1">{note}</p>
        </div>
        <div className="product-rail">
          {products.map((product) => <ProductCard key={product.id} product={product} sizes="(max-width: 900px) 70vw, 24vw" />)}
        </div>
      </div>
    </section>
  );
}

function Message() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = element.getBoundingClientRect();
      const progress = Math.min(1, Math.max(0, 1 - rect.top / window.innerHeight));
      element.querySelector<HTMLElement>(".sun")?.style.setProperty("transform", `translate3d(0, ${Math.round(-progress * 22)}vw, 0)`);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <section className="message" ref={ref} aria-labelledby="message-title" data-hour="evening">
      <div className="sun" aria-hidden="true" />
      <div className="shell message__inner">
        <div className="horizon" aria-hidden="true" data-reveal />
        <h2 id="message-title" className="display" data-reveal>Every new day is an <em>opportunity to begin again.</em></h2>
        <div className="message__foot" data-reveal data-delay="1">
          <p>Second Sunrise is the idea behind Radiant Hope: courage, gratitude, and the small things that bring happiness — chosen with love, quality and affordability in mind.</p>
          <a className="btn btn--primary" href="/shop">Begin with something new <ArrowIcon /></a>
        </div>
      </div>
    </section>
  );
}

function Voices({ data }: { data: HomeData }) {
  return (
    <section className="section voices" aria-labelledby="voices-title" data-hour="market">
      <div className="shell">
        <div className="section-head">
          <h2 id="voices-title" className="display display--section" data-reveal>In their <em>words.</em></h2>
          <p data-reveal data-delay="1">Approved reviews from Radiant Hope customers.</p>
        </div>
        <div className="voices__grid">
          {data.testimonials.slice(0, 3).map((review, index) => (
            <figure className="voice" key={review.id} data-reveal data-delay={String(index)}>
              <blockquote>“{review.title ? `${review.title}. ` : ""}{review.body}”</blockquote>
              <figcaption>
                {review.author}{review.verifiedPurchase ? " · verified purchase" : ""} — <a href={productPath(review.product.slug)}>{review.product.name}</a>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
