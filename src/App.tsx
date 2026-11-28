import { lazy, Suspense, type CSSProperties, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, Menu, ShoppingBag, UserRound, X } from "lucide-react";
import { categories as localCategories } from "./data/categories";
import { categoryRotations, offerRotation, storyRotation, rotationCredits } from "./data/homeRotations";
import {
  apiRequest,
  errorMessage,
  formatMoney,
  type StoreCategory,
  type StoreProduct,
  type StoreUser,
} from "./lib/api";
import { Cursor } from "./lib/cursor";
import HeroGallery from "./components/HeroGallery";
import ImageRotation from "./components/ImageRotation";
import { introActive, ScrollWords, SplitWords, useGlobalMotion, useHomeMotion } from "./lib/motion";

const AccountPage = lazy(() => import("./components/AccountPage"));
const AboutPage = lazy(() => import("./components/AboutPage"));
const ProductPage = lazy(() => import("./components/ProductPage"));
const PoliciesPage = lazy(() => import("./components/PoliciesPage"));
const CartPage = lazy(() => import("./components/CartPage"));
const SellerDashboard = lazy(() => import("./components/SellerDashboard"));

type View = "home" | "shop" | "credits" | "account" | "seller" | "cart" | "about" | "product" | "policy";

type RouteState = {
  pathname: string;
  search: string;
  hash: string;
  revision: number;
};

function readRoute(revision = 0): RouteState {
  return {
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash,
    revision,
  };
}

function currentView(search: string): { view: View; categorySlug: string | null; productSlug: string | null } {
  const params = new URLSearchParams(search);
  const requestedView = params.get("view");
  const availableViews: View[] = ["home", "shop", "credits", "account", "seller", "cart", "about", "product", "policy"];
  const view = availableViews.includes(requestedView as View) ? (requestedView as View) : "home";
  return { view, categorySlug: params.get("category"), productSlug: params.get("slug") };
}

function categoryHref(slug: string): string {
  return `/?view=shop&category=${encodeURIComponent(slug)}`;
}

function categoryImage(category: StoreCategory): string {
  const local = localCategories.find((item) => item.slug === category.slug);
  return category.imageUrl || local?.image || "/images/hero-clothing-rack.jpg";
}

function Header({
  categories,
  activeCategory,
  user,
  cartCount,
}: {
  categories: StoreCategory[];
  activeCategory?: string;
  user: StoreUser | null;
  cartCount: number;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  return (
    <header className="site-header">
      <div className="shell mx-auto site-header__inner">
        <a className="skip-link" href="#main">Skip to content</a>
        <a className="wordmark" href="/" aria-label="Radiant Hope Store home">Radiant Hope</a>
        <button
          className="menu-toggle"
          type="button"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          aria-label={menuOpen ? "Close category menu" : "Open category menu"}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Menu aria-hidden="true" className="menu-toggle__menu-icon" size={20} />
          <X aria-hidden="true" className="menu-toggle__close-icon" size={20} />
        </button>
        <nav className="category-nav" id={menuId} aria-label="Product categories" data-open={menuOpen}>
          {categories.map((category, index) => (
            <a
              className="nav-link"
              href={categoryHref(category.slug)}
              aria-current={activeCategory === category.slug ? "page" : undefined}
              key={category.id}
              style={{ transitionDelay: menuOpen ? `${index * 24}ms` : "0ms" }}
              onClick={() => setMenuOpen(false)}
            >
              {category.name}
            </a>
          ))}
        </nav>
        <nav className="header-actions" aria-label="Your store">
          <a className="header-icon-link" href="/?view=account" aria-label={user ? "Your account" : "Sign in"}>
            <UserRound aria-hidden="true" size={18} />
            <span>Account</span>
          </a>
          <a className="header-icon-link header-bag" href="/?view=cart" aria-label={`Shopping bag, ${cartCount} items`}>
            <ShoppingBag aria-hidden="true" size={18} />
            <span>Bag</span>
            <span className="bag-count">{cartCount}</span>
          </a>
          <a className="btn btn--primary header-cta" href="/?view=shop">Shop products</a>
        </nav>
      </div>
    </header>
  );
}

function Footer({ categories, galleryPlaying, onToggleGallery, showGalleryControl }: {
  categories: StoreCategory[];
  galleryPlaying: boolean;
  onToggleGallery: () => void;
  showGalleryControl: boolean;
}) {
  return (
    <footer className="site-footer">
      <div className="shell mx-auto">
        <div className="site-footer__main">
          <div>
            <a className="site-footer__wordmark" href="/">Radiant Hope Store</a>
            <p className="site-footer__description">
              Clothing, food and groceries, bodycare, household goods, and footwear.
            </p>
          </div>
          <nav className="footer-nav" aria-label="Store">
            {categories.map((category) => <a href={categoryHref(category.slug)} key={category.id}>{category.name}</a>)}
            <a href="/?view=about">Our story</a>
          </nav>
          <nav className="footer-nav footer-nav--policies" aria-label="Policies">
            <a href="/?view=policy&slug=terms">Terms of use</a>
            <a href="/?view=policy&slug=privacy">Privacy</a>
            <a href="/?view=policy&slug=shipping">Shipping</a>
            <a href="/?view=policy&slug=returns">Returns</a>
            <a href="/?view=policy&slug=warranty">Warranty</a>
            <a href="/?view=policy&slug=security">Security</a>
            <a href="/?view=policy">All policies</a>
          </nav>
        </div>
        <div className="site-footer__bottom">
          <span>© {new Date().getFullYear()} Radiant Hope Store</span>
          <a href="/?view=credits">Temporary stock photography via Unsplash</a>
          {showGalleryControl && (
            <button type="button" className="footer-motion-control" onClick={onToggleGallery}>
              {galleryPlaying ? "Pause rotating images" : "Resume rotating images"}
            </button>
          )}
        </div>
      </div>
    </footer>
  );
}

function HomePage({
  categories,
  categoriesLoading,
  headline,
  description,
  layout,
  galleryPlaying,
}: {
  categories: StoreCategory[];
  categoriesLoading: boolean;
  headline: string;
  description: string;
  layout: unknown;
  galleryPlaying: boolean;
}) {
  const sectionStyle = (id: string): CSSProperties | undefined => {
    if (!Array.isArray(layout)) return undefined;
    const index = layout.findIndex((item) => item && item.id === id);
    if (index === -1) return undefined;
    return layout[index].visible === false ? { display: "none" } : { order: index };
  };
  const homeRef = useRef<HTMLElement>(null);
  const intro = useMemo(() => introActive(), []);
  useHomeMotion(homeRef, intro ? 1500 : 250);
  const ticker = categories.length ? categories.map((category) => category.name) : localCategories.map((category) => category.name);
  return (
    <main id="main" className="home" data-tone="paper" ref={homeRef} style={{ display: "flex", flexDirection: "column" }}>
      <section className="hero" style={sectionStyle("hero")} data-tone="paper" aria-labelledby="hero-title">
        <div className="shell mx-auto hero__grid">
          <div className="hero__copy">
            <h1 id="hero-title"><SplitWords text={headline} step={1} /></h1>
            <p className="hero__lead">
              {description || "Shop five everyday categories: clothing, food and groceries, bodycare, household goods, and footwear."}
            </p>
            <a className="btn btn--primary hero__cta" data-magnetic href="/?view=shop">
              Shop products <ArrowRight aria-hidden="true" className="m-arrow" size={17} />
            </a>
          </div>
          <div className="hero__media" data-tilt>
            <HeroGallery playing={galleryPlaying} />
            <svg className="hero__ring" viewBox="0 0 200 200" aria-hidden="true">
              <defs><path id="ring-path" d="M100,100 m-76,0 a76,76 0 1,1 152,0 a76,76 0 1,1 -152,0" /></defs>
              <circle cx="100" cy="100" r="98" className="hero__ring-disc" />
              <text><textPath href="#ring-path" startOffset="0">Begin again · Begin again · Begin again · </textPath></text>
              <path d="M84 116 L116 84 M92 84 H116 V108" className="hero__ring-arrow" />
            </svg>
          </div>
        </div>
      </section>
      <section className="category-section" style={sectionStyle("categories")} id="categories" data-tone="forest" aria-labelledby="categories-title">
        <div className="marquee" aria-hidden="true">
          <div className="marquee__track">
            {[0, 1].map((group) => (
              <div className="marquee__group" key={group}>
                {ticker.map((name) => (
                  <span key={`${group}-${name}`}>{name}<i /></span>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="shell mx-auto">
          <h2 id="categories-title" data-reveal="heading"><SplitWords text="Everyday categories" step={1} /></h2>
          {categories.length ? (
            <div className="category-list">
              {categories.map((category, index) => {
                return (
                  <a
                    className="category-row"
                    data-cursor="Open"
                    data-reveal="row"
                    style={{ "--i": index } as CSSProperties}
                    href={categoryHref(category.slug)}
                    key={category.id}
                  >
                    <span className="category-row__index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                    <span className="category-row__image m-zoom">
                      <ImageRotation
                        images={[categoryImage(category), ...(categoryRotations[category.slug] ?? []).map((image) => image.src)]}
                        playing={galleryPlaying}
                        width={440}
                        height={312}
                      />
                    </span>
                    <span className="category-row__name"><span>{category.name}</span></span>
                    <ArrowRight aria-hidden="true" className="category-row__arrow" size={22} />
                  </a>
                );
              })}
            </div>
          ) : categoriesLoading ? (
            <div className="loading-lines" role="status" aria-label="Loading categories"><span /><span /></div>
          ) : (
            <p className="store-empty-note">Categories will appear here once they are added to the store.</p>
          )}
        </div>
        <section className="offer-intro shell mx-auto" aria-labelledby="offer-title">
          <div className="offer-intro__copy">
            <h2 id="offer-title">Everyday finds, from Liberia and beyond</h2>
            <p>
              Based in Liberia, Radiant Hope Store brings together Liberian and international food and groceries,
              alongside international clothing, bodycare, household goods and footwear.
            </p>
            <a className="offer-intro__link" href="/?view=shop">
              Explore the store <ArrowRight aria-hidden="true" size={18} />
            </a>
          </div>
          <div className="offer-intro__image">
            <ImageRotation images={["/images/store-offer.jpg", ...offerRotation.map((image) => image.src)]} playing={galleryPlaying} width={1400} height={1050} />
          </div>
        </section>
      </section>
      <section className="story-section" style={sectionStyle("story")} id="story" data-tone="cream" aria-labelledby="story-title">
        <div className="shell mx-auto story-grid">
          <div className="story-grid__lead" data-reveal="heading">
            <h2 id="story-title"><SplitWords text="A store built on a new beginning" step={1} /></h2>
            <ScrollWords
              className="story-quote"
              parts={[
                { text: "My journey of overcoming and beginning life again with renewed hope. Each new day is an opportunity to" },
                { text: "begin again.", strong: true },
              ]}
            />
          </div>
          <div className="story-grid__body" data-reveal="line">
            <p>
              Radiant Hope Store grew from its founder's journey of overcoming challenges and starting again with
              renewed hope. That spirit is at the heart of this business in Liberia.
            </p>
            <p>
              We bring together everyday goods with the hope that the things you choose for yourself and your home
              help you feel confident, comfortable, valued and special.
            </p>
            <a className="text-link story-grid__link" href="/?view=about">
              Read our story <ArrowRight aria-hidden="true" size={17} />
            </a>
            <div className="story-grid__image">
              <ImageRotation images={["/images/store-story.jpg", ...storyRotation.map((image) => image.src)]} playing={galleryPlaying} width={1400} height={839} />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function ShopPage({
  categories,
  categorySlug,
  onCartChange,
}: {
  categories: StoreCategory[];
  categorySlug: string | null;
  onCartChange: () => void;
}) {
  const selectedCategory = categories.find((category) => category.slug === categorySlug);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [inStock, setInStock] = useState(false);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page), pageSize: "24", sort });
    if (selectedCategory) params.set("category", selectedCategory.slug);
    if (search.trim()) params.set("search", search.trim());
    if (inStock) params.set("inStock", "true");
    void apiRequest<{ products: StoreProduct[]; total: number }>(`/api/products?${params}`)
      .then((result) => {
        if (!active) return;
        setProducts((current) => page === 1 ? result.products : [...current, ...result.products]);
        setTotal(result.total);
      })
      .catch((requestError: unknown) => {
        if (active) setError(errorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [inStock, page, search, selectedCategory, sort]);

  async function addItem(variantId: string, productName: string) {
    setError("");
    setNotice("");
    try {
      await apiRequest("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({ variantId, quantity: 1 }),
      });
      setNotice(`${productName} added to your bag.`);
      onCartChange();
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  const heading = selectedCategory?.name ?? "All products";
  return (
    <main id="main" className="shop-page shell mx-auto">
      <section className="shop-page__intro" aria-labelledby="shop-title">
        <a className="back-link" href="/#categories">
          <ArrowRight aria-hidden="true" className="back-link__icon" size={16} /> Browse categories
        </a>
        <h1 id="shop-title">{heading}</h1>
        <p>Products from Radiant Hope Store.</p>
      </section>
      <nav className="shop-filters" aria-label="Filter products by category">
        <a href="/?view=shop" aria-current={!selectedCategory ? "page" : undefined}>All products</a>
        {categories.map((category) => (
          <a
            href={categoryHref(category.slug)}
            aria-current={selectedCategory?.slug === category.slug ? "page" : undefined}
            key={category.id}
          >
            {category.name}
          </a>
        ))}
      </nav>
      <form className="catalog-controls" onSubmit={(event) => { event.preventDefault(); setPage(1); }}>
        <label>
          <span>Search products</span>
          <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} maxLength={120} />
        </label>
        <label>
          <span>Sort by</span>
          <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
            <option value="newest">Newest</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="name">Name</option>
          </select>
        </label>
        <label className="check-row catalog-stock-filter">
          <input type="checkbox" checked={inStock} onChange={(event) => { setInStock(event.target.checked); setPage(1); }} />
          In stock
        </label>
      </form>
      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
      {notice && <p className="form-message form-message--success" role="status">{notice}</p>}
      {products.length ? (
        <>
          <div className="product-list">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} onAdd={addItem} />
            ))}
          </div>
          {products.length < total && (
            <button className="btn btn--quiet catalog-more" type="button" disabled={loading} onClick={() => setPage((value) => value + 1)}>
              {loading ? "Loading…" : "Load more products"}
            </button>
          )}
        </>
      ) : loading ? (
        <div className="loading-lines" role="status" aria-label="Loading products"><span /><span /><span /></div>
      ) : (
        <div className="empty-catalog" role="status">
          <h2>No products are listed here</h2>
          <p>The catalog is waiting for products from the store team.</p>
          <a className="btn btn--primary" href="/#categories">Browse categories</a>
        </div>
      )}
    </main>
  );
}

function ProductCard({
  product,
  onAdd,
}: {
  product: StoreProduct;
  onAdd: (variantId: string, productName: string) => Promise<void>;
}) {
  const [variantId, setVariantId] = useState(product.variants[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const selected = product.variants.find((variant) => variant.id === variantId);
  const available = selected ? Math.max(0, selected.stockQuantity - selected.reservedQuantity) : 0;
  const price = selected?.priceCents ?? product.priceCents;
  return (
    <article className="product-item" data-reveal="rise" data-cursor="View">
      {product.images[0] && (
        <div className="product-item__image m-zoom">
          <img src={product.images[0].url} alt={product.images[0].alt} loading="lazy" decoding="async" />
        </div>
      )}
      <div className="product-item__body">
        <p className="product-item__category">{product.category.name}</p>
        <h2><a href={`/?view=product&slug=${encodeURIComponent(product.slug)}`}>{product.name}</a></h2>
        <p className="product-item__price">{formatMoney(price, product.currency)}</p>
        {product.variants.length > 1 && (
          <label className="product-option">
            <span>Option</span>
            <select value={variantId} onChange={(event) => setVariantId(event.target.value)}>
              {product.variants.map((variant) => (
                <option key={variant.id} value={variant.id} disabled={variant.stockQuantity <= variant.reservedQuantity}>
                  {variant.label}{variant.stockQuantity <= variant.reservedQuantity ? " · out of stock" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          className="btn btn--primary product-add"
          type="button"
          disabled={!selected || available < 1 || saving}
          onClick={async () => {
            if (!selected) return;
            setSaving(true);
            await onAdd(selected.id, product.name);
            setSaving(false);
          }}
        >
          {saving ? "Adding…" : available < 1 ? "Out of stock" : "Add to bag"}
        </button>
      </div>
    </article>
  );
}

const stockImages = [
  { label: "Storefront hero", id: "1551232864-3f0890e580d9" },
  { label: "Clothing", id: "1490481651871-ab68de25d43d" },
  { label: "Food and groceries", id: "1542838132-92c53300491e" },
  { label: "Bodycare", id: "1608571423902-eed4a5ad8108" },
  { label: "Household", id: "1556911220-bff31c812dba" },
  { label: "Footwear", id: "1543163521-1bf539c55dd2" },
  { label: "Hero: clothing — Polina Kuzovkova", id: "1767968037382-8eb9c564339f" },
  { label: "Hero: bodycare — Ela De Pure", id: "1777840347880-747242e0db00" },
  { label: "Hero: household", id: "1772453609632-2f4aa857f56e" },
  { label: "Hero: food and groceries — jcambass", id: "1793474083552-45d51cdeecda" },
  { label: "Hero: footwear — Sou Jest", id: "1786122296395-9b4aa3d4a88e" },
  { label: "Store introduction: fruit market", id: "1793148272903-d430300585d3" },
  { label: "Our story: living room — Evgeniya Pron", id: "1742729361966-169ab0df8f21" },
  ...rotationCredits,
];

function CreditsPage() {
  return (
    <main id="main" className="credits-page shell mx-auto">
      <a className="back-link" href="/">
        <ArrowRight aria-hidden="true" className="back-link__icon" size={16} /> Return to the store
      </a>
      <h1>Photo credits</h1>
      <p>The photographs on this storefront are temporary Unsplash stock stand-ins. They are not photographs of Radiant Hope Store products.</p>
      <ul className="credits-list">
        {stockImages.map((image) => (
          <li key={image.id}>
            <span>{image.label}</span>
            <a href={`https://images.unsplash.com/photo-${image.id}`} target="_blank" rel="noreferrer">View source image</a>
          </li>
        ))}
      </ul>
      <a className="text-link" href="https://unsplash.com/license" target="_blank" rel="noreferrer">Unsplash license</a>
    </main>
  );
}

export default function App() {
  const [route, setRoute] = useState(() => readRoute());
  const [galleryPlaying, setGalleryPlaying] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setGalleryPlaying(false);
    };
    preference.addEventListener("change", onChange);
    return () => preference.removeEventListener("change", onChange);
  }, []);
  const { view, categorySlug, productSlug } = currentView(route.search);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [user, setUser] = useState<StoreUser | null>(null);
  const [cartCount, setCartCount] = useState(0);
  const [storefront, setStorefront] = useState<Record<string, unknown>>({});
  const [appError, setAppError] = useState("");

  useEffect(() => {
    function syncRoute() {
      const next = readRoute();
      setRoute((current) => ({ ...next, revision: current.revision + 1 }));
      if (next.hash) {
        requestAnimationFrame(() => {
          document.getElementById(decodeURIComponent(next.hash.slice(1)))?.scrollIntoView();
        });
      } else {
        window.scrollTo(0, 0);
      }
    }

    function navigate(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) return;

      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a");
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download")) return;
      const targetName = link.getAttribute("target");
      if (targetName && targetName.toLowerCase() !== "_self") return;

      const destination = new URL(link.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      if (
        destination.pathname === window.location.pathname &&
        destination.search === window.location.search
      ) return;

      event.preventDefault();
      window.history.pushState(null, "", destination);
      setRoute((current) => ({
        pathname: destination.pathname,
        search: destination.search,
        hash: destination.hash,
        revision: current.revision + 1,
      }));

      if (destination.hash) {
        requestAnimationFrame(() => {
          document.getElementById(decodeURIComponent(destination.hash.slice(1)))?.scrollIntoView();
        });
      } else {
        window.scrollTo(0, 0);
      }
    }

    window.addEventListener("popstate", syncRoute);
    document.addEventListener("click", navigate);
    return () => {
      window.removeEventListener("popstate", syncRoute);
      document.removeEventListener("click", navigate);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadInitialData = async () => {
      const results = await Promise.allSettled([
        apiRequest<{ categories: StoreCategory[] }>("/api/categories"),
        apiRequest<{ user: StoreUser | null }>("/api/auth/me"),
        apiRequest<{ items: Array<{ quantity: number }> }>("/api/cart"),
        apiRequest<{ settings: Record<string, unknown> }>("/api/storefront"),
      ]);
      if (!active) return;
      const errors: string[] = [];
      if (results[0].status === "fulfilled") setCategories(results[0].value.categories);
      else errors.push(errorMessage(results[0].reason));
      setCategoriesLoading(false);
      if (results[1].status === "fulfilled") setUser(results[1].value.user);
      else errors.push(errorMessage(results[1].reason));
      if (results[2].status === "fulfilled") {
        setCartCount(results[2].value.items.reduce((sum, item) => sum + item.quantity, 0));
      } else errors.push(errorMessage(results[2].reason));
      if (results[3].status === "fulfilled") setStorefront(results[3].value.settings);
      else errors.push(errorMessage(results[3].reason));
      if (errors.length) setAppError(errors.join(" "));
    };
    void loadInitialData();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (view === "credits") document.title = "Photo credits | Radiant Hope Store";
    else if (view === "shop") {
      const selectedCategory = categories.find((category) => category.slug === categorySlug);
      document.title = `${selectedCategory?.name ?? "All products"} | Radiant Hope Store`;
    } else if (view === "account") document.title = "Your account | Radiant Hope Store";
    else if (view === "seller") document.title = "Seller workspace | Radiant Hope Store";
    else if (view === "policy") document.title = "Store policies | Radiant Hope Store";
    else if (view === "about") document.title = "About us | Radiant Hope Store";
    else if (view === "cart") document.title = "Your bag | Radiant Hope Store";
    else document.title = "Radiant Hope Store: lifestyle goods for daily life";
  }, [categories, categorySlug, view]);

  async function refreshCart() {
    try {
      const cart = await apiRequest<{ items: Array<{ quantity: number }> }>("/api/cart");
      setCartCount(cart.items.reduce((sum, item) => sum + item.quantity, 0));
    } catch (requestError) {
      setAppError(errorMessage(requestError));
    }
  }

  async function addProductToBag(variantId: string) {
    try {
      await apiRequest("/api/cart/items", { method: "POST", body: JSON.stringify({ variantId, quantity: 1 }) });
      await refreshCart();
      setAppError("");
      window.history.pushState(null, "", "/?view=cart");
      setRoute((current) => ({ ...readRoute(), revision: current.revision + 1 }));
      window.scrollTo(0, 0);
    } catch (requestError) {
      setAppError(errorMessage(requestError));
    }
  }

  const headline = typeof storefront.heroHeadline === "string" ? storefront.heroHeadline : "Lifestyle goods for daily life";
  const description = typeof storefront.heroDescription === "string" ? storefront.heroDescription : "";
  const showStoreHeader = view !== "seller";
  useGlobalMotion();
  const [curtainIntro] = useState(() => introActive());

  return (
    <>
      {showStoreHeader && <Cursor />}
      {showStoreHeader && <Header categories={categories} activeCategory={categorySlug ?? undefined} user={user} cartCount={cartCount} />}
      {(route.revision > 0 || curtainIntro) && (
        <div className="curtain" key={`curtain-${route.pathname}${route.search}:${route.revision}`} data-variant={route.revision === 0 ? "intro" : "route"} aria-hidden="true">
          <span>Radiant Hope</span>
        </div>
      )}
      <div
        className="page-transition"
        data-transitioned={route.revision > 0 ? "true" : undefined}
        key={`${route.pathname}${route.search}:${route.revision}`}
      >
        {appError && showStoreHeader && <p className="global-error shell mx-auto" role="alert">{appError}</p>}
        {view === "home" && <HomePage categories={categories} categoriesLoading={categoriesLoading} headline={headline} description={description} layout={storefront.homepageSections} galleryPlaying={galleryPlaying} />}
        {view === "shop" && <ShopPage categories={categories} categorySlug={categorySlug} onCartChange={refreshCart} />}
        {view === "credits" && <CreditsPage />}
        <Suspense fallback={<div className="shell mx-auto loading-lines" role="status" aria-label="Loading page"><span /><span /></div>}>
          {view === "account" && (
            <AccountPage
              user={user}
              onAuthChange={(nextUser) => {
                setUser(nextUser);
                void refreshCart();
              }}
            />
          )}
          {view === "seller" && <SellerDashboard user={user} />}
          {view === "about" && <AboutPage />}
          {view === "policy" && <PoliciesPage slug={productSlug} />}
          {view === "product" && <ProductPage slug={productSlug} onAdd={addProductToBag} />}
          {view === "cart" && <CartPage onCartChange={refreshCart} />}
        </Suspense>
      </div>
      {showStoreHeader && <Footer categories={categories} galleryPlaying={galleryPlaying} onToggleGallery={() => setGalleryPlaying((playing) => !playing)} showGalleryControl={view === "home"} />}
    </>
  );
}
