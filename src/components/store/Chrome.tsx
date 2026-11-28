import { useEffect, useRef, useState, type FormEvent } from "react";
import { Menu, Search, ShoppingBag, UserRound, X } from "lucide-react";
import { apiRequest, errorMessage, landingUrl, peek, prefetch, type LandingData } from "../../lib/api";
import { Frame } from "../../lib/media";
import { categorySet } from "../../data/imageSets";
import { ArrowIcon } from "./ui";
import { categoryPath, navigate } from "../../lib/router";
import { useStore } from "../../lib/store";
import { experienceFor } from "../../data/experiences";

/**
 * Header: transparent over a dark hero (`tone="light"`), solid paper once the
 * visitor scrolls past the first screen. It tucks away while scrolling down and
 * returns on any upward scroll, so it never competes with the photography.
 */
export function SiteHeader({ tone, activeCategory, revision }: { tone: "light" | "dark"; activeCategory?: string; revision: number }) {
  const { categories, cartCount, cartBump, user } = useStore();
  const [solid, setSolid] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const closeTimer = useRef(0);
  // After a click, the browser re-sends hover to the link under a still cursor once the
  // page transition ends; ignore that until the cursor genuinely leaves the link.
  const suppressed = useRef<string | null>(null);
  const topLevel = categories.filter((category) => !category.parentId);

  const openPreview = (slug: string) => {
    window.clearTimeout(closeTimer.current);
    if (suppressed.current === slug) return;
    suppressed.current = null;
    prefetch(landingUrl(slug));
    if (window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 901px)").matches) setPreview(slug);
  };
  const closePreview = (delay = 140) => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setPreview(null), delay);
  };

  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      setSolid(y > Math.min(window.innerHeight * 0.6, 520) || tone === "dark");
      setHidden(y > 640 && y > last + 4);
      if (y < last - 4 || y < 640) setHidden(false);
      last = y;
    };
    update();
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [tone]);

  // Any route change closes the preview.
  useEffect(() => {
    setPreview(null);
  }, [activeCategory, revision]);

  useEffect(() => {
    document.body.style.overflow = menuOpen || searchOpen ? "hidden" : "";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setMenuOpen(false); setSearchOpen(false); setPreview(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [menuOpen, searchOpen]);

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header
        className="site-header"
        data-tone={tone}
        data-solid={solid || menuOpen ? "true" : "false"}
        data-hidden={hidden && !menuOpen && !preview ? "true" : "false"}
        data-preview={preview ? "true" : "false"}
        onPointerLeave={() => { if (!document.documentElement.dataset.vt) closePreview(); }}
      >
        <div className="shell site-header__inner">
          <a className="wordmark" href="/" aria-label="Radiant Hope Store, home">Radiant Hope</a>
          <nav className="category-nav" aria-label="Shop by category">
            {topLevel.map((category) => (
              <a
                className="nav-link"
                key={category.id}
                href={categoryPath(category.slug)}
                aria-current={activeCategory === category.slug ? "page" : undefined}
                data-preview-active={preview === category.slug ? "true" : undefined}
                // Real pointer movement only: browsers re-send enter/leave after a page
                // transition, which must not reopen the panel under a resting cursor.
                onPointerMove={(event) => { if (event.pointerType === "mouse" && preview !== category.slug) openPreview(category.slug); }}
                onFocus={() => prefetch(landingUrl(category.slug))}
                onPointerLeave={() => {
                  if (document.documentElement.dataset.vt) return;
                  if (suppressed.current === category.slug) suppressed.current = null;
                }}
                onClick={() => { suppressed.current = category.slug; setPreview(null); }}
              >
                {category.name}
              </a>
            ))}
          </nav>
          <div className="header-actions">
            <button className="icon-button" type="button" aria-label="Search products" onClick={() => setSearchOpen(true)}>
              <Search size={19} aria-hidden="true" />
            </button>
            <a className="icon-button hide-mobile" href={user?.role === "SELLER" || user?.role === "STAFF" ? "/seller" : "/account"} aria-label={user ? "Your account" : "Sign in"}>
              <UserRound size={19} aria-hidden="true" />
            </a>
            <a className="icon-button" href="/bag" aria-label={`Bag, ${cartCount} item${cartCount === 1 ? "" : "s"}`}>
              <ShoppingBag size={19} aria-hidden="true" />
              {cartCount > 0 && <span className="bag-count" key={cartBump} data-bump={cartBump > 0 ? "true" : "false"}>{cartCount}</span>}
            </a>
            <button className="icon-button menu-button" type="button" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="menu-sheet" onClick={() => setMenuOpen(true)}>
              <Menu size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="nav-preview" data-open={preview ? "true" : "false"} aria-hidden="true" onPointerEnter={() => window.clearTimeout(closeTimer.current)}>
          {topLevel.map((category) => {
            const experience = experienceFor(category.slug, category.name, category.description);
            const latest = peek<LandingData>(landingUrl(category.slug))?.spotlight?.product;
            return (
              <div className="nav-preview__layer shell" key={category.id} data-active={preview === category.slug ? "true" : "false"}>
                <a className="nav-preview__copy" href={categoryPath(category.slug)} tabIndex={-1} onClick={() => setPreview(null)}>
                  <span className="meta">{experience.hourLabel}</span>
                  <span className="nav-preview__title">{experience.headline[0]} <em>{experience.headline[1]}</em></span>
                  <span className="nav-preview__cta">Explore {category.name.toLowerCase()} <ArrowIcon /></span>
                  {latest && <span className="nav-preview__latest">New: {latest.name}</span>}
                </a>
                <div className="nav-preview__images">
                  {categorySet(category.slug).slice(0, 3).map((slide, index) => (
                    <a key={slide.src} href={categoryPath(category.slug)} tabIndex={-1} onClick={() => setPreview(null)} style={{ "--i": index } as React.CSSProperties}>
                      <Frame src={slide.src} alt="" sizes="220px" zoom />
                    </a>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </header>
      <div className="nav-preview-scrim" data-open={preview ? "true" : "false"} aria-hidden="true" />

      <div className="menu-sheet" id="menu-sheet" data-open={menuOpen} aria-hidden={!menuOpen} {...(!menuOpen ? { inert: true } : {})}>
        <div className="menu-sheet__top">
          <a className="wordmark" href="/" onClick={() => setMenuOpen(false)}>Radiant Hope</a>
          <button className="icon-button" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label="Menu">
          {topLevel.map((category, index) => (
            <a key={category.id} href={categoryPath(category.slug)} style={{ "--i": index } as React.CSSProperties} onClick={() => setMenuOpen(false)}>
              {category.name} <em style={{ fontSize: "0.45em" }}>{experienceFor(category.slug).hourLabel.toLowerCase()}</em>
            </a>
          ))}
        </nav>
        <div className="menu-sheet__links">
          <a href="/shop" onClick={() => setMenuOpen(false)}>All products</a>
          <a href="/about" onClick={() => setMenuOpen(false)}>Our story</a>
          <a href="/account" onClick={() => setMenuOpen(false)}>{user ? "Your account" : "Sign in"}</a>
          <a href="/bag" onClick={() => setMenuOpen(false)}>Bag ({cartCount})</a>
        </div>
      </div>

      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) window.setTimeout(() => input.current?.focus(), 60);
  }, [open]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = input.current?.value.trim() ?? "";
    onClose();
    navigate(query ? `/shop?q=${encodeURIComponent(query)}` : "/shop");
  }
  return (
    <div className="search-overlay" data-open={open} role="dialog" aria-modal="true" aria-label="Search products" {...(!open ? { inert: true } : {})}>
      <button className="icon-button search-overlay__close" type="button" aria-label="Close search" onClick={onClose}>
        <X size={22} aria-hidden="true" />
      </button>
      <form onSubmit={submit} role="search">
        <label htmlFor="site-search" className="meta">Search the store</label>
        <input ref={input} id="site-search" name="q" type="search" placeholder="Linen, rice, sandals…" maxLength={120} autoComplete="off" />
        <div><button className="btn btn--primary" type="submit" style={{ ["--t-action" as string]: "var(--forest)", ["--t-action-ink" as string]: "var(--paper)" }}>Search</button></div>
      </form>
    </div>
  );
}

export function SiteFooter() {
  const { categories } = useStore();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setState(null);
    try {
      await apiRequest("/api/newsletter", { method: "POST", body: JSON.stringify({ email }) });
      setEmail("");
      setState({ tone: "ok", text: "Thank you — you're on the list." });
    } catch (error) {
      setState({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <footer className="site-footer" data-hour="dawn">
      <div className="shell">
        <section className="newsletter" aria-labelledby="newsletter-title">
          <h2 id="newsletter-title">Letters from the store — <em>new arrivals and quiet good news.</em></h2>
          <form onSubmit={subscribe}>
            <label className="sr-only" htmlFor="newsletter-email">Email address</label>
            <div className="newsletter__field">
              <input id="newsletter-email" type="email" required autoComplete="email" placeholder="Your email address" value={email} onChange={(event) => setEmail(event.target.value)} />
              <button className="btn" type="submit" disabled={busy}>{busy ? "Joining…" : "Subscribe"}</button>
            </div>
            <p className="newsletter__note" role="status">{state ? state.text : "Occasional letters only. Unsubscribe at any time."}</p>
          </form>
        </section>
        <div className="site-footer__grid">
          <div className="site-footer__brand">
            <a className="wordmark" href="/">Radiant Hope Store</a>
            <p>Every new day is an opportunity to begin again. Carefully selected everyday goods, based in Liberia.</p>
          </div>
          <nav aria-label="Shop">
            <h3 className="meta">Shop</h3>
            <ul>
              {categories.filter((category) => !category.parentId).map((category) => <li key={category.id}><a href={categoryPath(category.slug)}>{category.name}</a></li>)}
              <li><a href="/shop">All products</a></li>
            </ul>
          </nav>
          <nav aria-label="Your store">
            <h3 className="meta">Your store</h3>
            <ul>
              <li><a href="/account">Account</a></li>
              <li><a href="/account/orders">Order tracking</a></li>
              <li><a href="/account/wishlist">Saved items</a></li>
              <li><a href="/bag">Bag</a></li>
            </ul>
          </nav>
          <nav aria-label="About and policies">
            <h3 className="meta">About</h3>
            <ul>
              <li><a href="/about">Our story</a></li>
              <li><a href="/policies/shipping">Shipping</a></li>
              <li><a href="/policies/returns">Returns</a></li>
              <li><a href="/policies/privacy">Privacy</a></li>
              <li><a href="/policies">All policies</a></li>
            </ul>
          </nav>
        </div>
        <div className="site-footer__bottom">
          <span>© {new Date().getFullYear()} Radiant Hope Store</span>
          <a href="/credits">Photographs are temporary Unsplash stand-ins — credits</a>
        </div>
      </div>
    </footer>
  );
}
