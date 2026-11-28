import { lazy, Suspense, useEffect } from "react";
import { rotationCredits } from "./data/homeRotations";
import { experienceFor } from "./data/experiences";
import { useLinkInterception, useRoute, type Route } from "./lib/router";
import { StoreProvider, useRevealObserver, useStore } from "./lib/store";
import { CinemaLayer } from "./lib/cinema";
import { SiteFooter, SiteHeader } from "./components/store/Chrome";
import HomePage from "./components/store/HomePage";
import CategoryLandingPage from "./components/store/CategoryLandingPage";

const pages = {
  shop: () => import("./components/store/ShopPage"),
  product: () => import("./components/store/ProductDetail"),
  bag: () => import("./components/CartPage"),
  account: () => import("./components/AccountPage"),
  about: () => import("./components/AboutPage"),
  policy: () => import("./components/PoliciesPage"),
};
const ShopPage = lazy(pages.shop);
const ProductDetail = lazy(pages.product);
const CartPage = lazy(pages.bag);
const AccountPage = lazy(pages.account);
const AboutPage = lazy(pages.about);
const PoliciesPage = lazy(pages.policy);
const SellerDashboard = lazy(() => import("./components/SellerDashboard"));

/** Pages whose first screen is dark or full-bleed photography get a light, transparent header. */
function headerTone(route: Route): "light" | "dark" {
  if (route.name === "home" || route.name === "about") return "light";
  if (route.name === "category") {
    const layout = experienceFor(route.slug).layout;
    return layout === "room" || layout === "evening" ? "light" : "dark";
  }
  return "dark";
}

function title(route: Route): string | null {
  switch (route.name) {
    case "home": return "Radiant Hope Store — every new day begins with something beautiful";
    case "about": return "Our story | Radiant Hope Store";
    case "policy": return "Store policies | Radiant Hope Store";
    case "credits": return "Photo credits | Radiant Hope Store";
    case "seller": return "Seller workspace | Radiant Hope Store";
    case "not-found": return "Page not found | Radiant Hope Store";
    default: return null; // pages set their own title once their data loads
  }
}

function Shell() {
  useLinkInterception();
  const { route, revision } = useRoute();
  const { user } = useStore();
  useRevealObserver(revision);

  useEffect(() => {
    const next = title(route);
    if (next) document.title = next;
  }, [route]);

  // Load the other storefront pages while the browser is idle, so a page transition
  // never lands on a loading fallback.
  useEffect(() => {
    const load = () => Object.values(pages).forEach((page) => void page().catch(() => undefined));
    const idle = (window as Window & { requestIdleCallback?: (callback: () => void) => number }).requestIdleCallback;
    const handle = idle ? idle(load) : window.setTimeout(load, 1500);
    return () => { if (!idle) window.clearTimeout(handle); };
  }, []);

  if (route.name === "seller") {
    return (
      <Suspense fallback={<div className="page shell skeleton" style={{ height: "60vh" }} />}>
        <SellerDashboard user={user} />
      </Suspense>
    );
  }

  return (
    <>
      <CinemaLayer />
      <SiteHeader tone={headerTone(route)} activeCategory={route.name === "category" ? route.slug : undefined} revision={revision} />
      <Suspense fallback={<main id="main" className="page shell"><div className="skeleton" style={{ height: "60vh" }} aria-busy="true" /></main>}>
        {route.name === "home" && <HomePage />}
        {route.name === "category" && <CategoryLandingPage key={route.slug} slug={route.slug} query={route.query} />}
        {route.name === "shop" && <ShopPage query={route.query} />}
        {route.name === "product" && <ProductDetail key={route.slug} slug={route.slug} />}
        {route.name === "bag" && <CartPage />}
        {route.name === "account" && <AccountPage tab={route.tab} />}
        {route.name === "about" && <AboutPage />}
        {route.name === "policy" && <PoliciesPage slug={route.slug} />}
        {route.name === "credits" && <CreditsPage />}
        {route.name === "not-found" && <NotFound />}
      </Suspense>
      <SiteFooter />
    </>
  );
}

function NotFound() {
  return (
    <main id="main" className="page" data-hour="noon">
      <div className="shell empty-state">
        <h1 className="page-title">This page <em>has moved on.</em></h1>
        <p>Every new day is an opportunity to begin again — perhaps from the homepage.</p>
        <a className="btn btn--primary" href="/">Return home</a>
      </div>
    </main>
  );
}

const stockImages = [
  { label: "Storefront hero", id: "1551232864-3f0890e580d9" },
  { label: "Clothing", id: "1490481651871-ab68de25d43d" },
  { label: "Food and groceries", id: "1542838132-92c53300491e" },
  { label: "Bodycare", id: "1608571423902-eed4a5ad8108" },
  { label: "Household", id: "1556911220-bff31c812dba" },
  { label: "Footwear", id: "1543163521-1bf539c55dd2" },
  { label: "Clothing hero — Polina Kuzovkova", id: "1767968037382-8eb9c564339f" },
  { label: "Bodycare hero — Ela De Pure", id: "1777840347880-747242e0db00" },
  { label: "Household hero", id: "1772453609632-2f4aa857f56e" },
  { label: "Food and groceries hero — jcambass", id: "1793474083552-45d51cdeecda" },
  { label: "Footwear hero — Sou Jest", id: "1786122296395-9b4aa3d4a88e" },
  { label: "Store introduction: fruit market", id: "1793148272903-d430300585d3" },
  { label: "Our story: living room — Evgeniya Pron", id: "1742729361966-169ab0df8f21" },
  ...rotationCredits,
];

function CreditsPage() {
  return (
    <main id="main" className="page" data-hour="noon">
      <div className="shell">
        <h1 className="page-title">Photo <em>credits.</em></h1>
        <p className="lead" style={{ marginBottom: 32 }}>The photographs on this storefront are temporary Unsplash stand-ins. They are not photographs of Radiant Hope Store products.</p>
        <ul className="credits-list">
          {stockImages.map((image) => (
            <li key={image.id}>
              <span>{image.label}</span>
              <a href={`https://images.unsplash.com/photo-${image.id}`} target="_blank" rel="noreferrer">View source</a>
            </li>
          ))}
        </ul>
        <p style={{ marginTop: 24 }}><a className="text-link" href="https://unsplash.com/license" target="_blank" rel="noreferrer">Unsplash license</a></p>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
