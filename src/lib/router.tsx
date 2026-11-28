import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

/**
 * A small history router for clean URLs:
 *   /                    home
 *   /shop?q=&sort=       all products
 *   /c/:slug?sub=        category landing (subcollection filter in `sub`)
 *   /p/:slug             product
 *   /bag                 bag & checkout
 *   /account/:tab?       customer account
 *   /seller              seller workspace
 *   /about  /policies/:slug?  /credits
 * Old `/?view=…` links are redirected to their new address.
 */

export type Route =
  | { name: "home" }
  | { name: "shop"; query: URLSearchParams }
  | { name: "category"; slug: string; query: URLSearchParams }
  | { name: "product"; slug: string }
  | { name: "bag" }
  | { name: "account"; tab: string | null }
  | { name: "seller" }
  | { name: "about" }
  | { name: "policy"; slug: string | null }
  | { name: "credits" }
  | { name: "not-found" };

export function categoryPath(slug: string): string {
  return `/c/${encodeURIComponent(slug)}`;
}
export function productPath(slug: string): string {
  return `/p/${encodeURIComponent(slug)}`;
}

function legacyRedirect(url: URL): string | null {
  const view = url.searchParams.get("view");
  if (!view) return null;
  const slug = url.searchParams.get("slug");
  const category = url.searchParams.get("category");
  switch (view) {
    case "shop": return category ? categoryPath(category) : "/shop";
    case "product": return slug ? productPath(slug) : "/shop";
    case "cart": return "/bag";
    case "account": return "/account";
    case "seller": return "/seller";
    case "about": return "/about";
    case "policy": return slug ? `/policies/${slug}` : "/policies";
    case "credits": return "/credits";
    default: return "/";
  }
}

export function parseRoute(location: Location | URL): Route {
  const url = new URL(location.href);
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const [first, second] = parts;
  if (!first) return { name: "home" };
  switch (first) {
    case "shop": return { name: "shop", query: url.searchParams };
    case "c": return second ? { name: "category", slug: second, query: url.searchParams } : { name: "shop", query: url.searchParams };
    case "p": return second ? { name: "product", slug: second } : { name: "not-found" };
    case "bag": return { name: "bag" };
    case "account": return { name: "account", tab: second ?? null };
    case "seller": return { name: "seller" };
    case "about": return { name: "about" };
    case "policies": return { name: "policy", slug: second ?? null };
    case "credits": return { name: "credits" };
    default: return { name: "not-found" };
  }
}

type Listener = () => void;
const listeners = new Set<Listener>();
let revision = 0;

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Transition = { finished: Promise<void> };

/**
 * Applies a route change inside a View Transition: the old page sinks back while the
 * new one rises over it (see `::view-transition-*` in styles.css). React renders
 * synchronously inside the transition so the "after" frame is the real new page.
 * When the link holds a product photograph, that photograph becomes a shared element
 * and flies into the product page's gallery.
 */
function commit(update: () => void, scroll: { hash: string } | null, source?: Element | null) {
  const media = source?.closest("[data-vt]")?.querySelector<HTMLElement>("[data-vt-media]") ?? source?.querySelector<HTMLElement>("[data-vt-media]") ?? null;
  const root = document.documentElement;
  const apply = () => {
    update();
    revision += 1;
    root.classList.remove("vt-shared-source");
    flushSync(() => listeners.forEach((listener) => listener()));
    if (!scroll) return;
    if (scroll.hash) requestAnimationFrame(() => document.getElementById(decodeURIComponent(scroll.hash.slice(1)))?.scrollIntoView());
    else window.scrollTo(0, 0);
  };
  const doc = document as Document & { startViewTransition?: (callback: () => void) => Transition };
  if (!doc.startViewTransition || reducedMotion()) {
    apply();
    return;
  }
  if (media) {
    // The current page's own gallery gives up the name for this one transition.
    root.classList.add("vt-shared-source");
    media.style.viewTransitionName = "product-media";
  }
  root.dataset.vt = media ? "product" : "page";
  const transition = doc.startViewTransition(apply);
  void transition.finished.finally(() => {
    delete root.dataset.vt;
    if (media) media.style.removeProperty("view-transition-name");
    root.classList.remove("vt-shared-source");
  });
}

export function navigate(to: string, options: { replace?: boolean; scroll?: boolean; source?: Element | null } = {}): void {
  const destination = new URL(to, window.location.href);
  commit(
    () => window.history[options.replace ? "replaceState" : "pushState"](null, "", destination),
    options.scroll === false ? null : { hash: destination.hash },
    options.source,
  );
}

/** Updates the query string without a page transition or scroll jump (filters, sorting). */
export function setQuery(params: URLSearchParams): void {
  const url = new URL(window.location.href);
  url.search = params.toString();
  window.history.replaceState(null, "", url);
  revision += 1;
  listeners.forEach((listener) => listener());
}

export function useRoute(): { route: Route; revision: number } {
  const [, force] = useState(0);
  useEffect(() => {
    const listener = () => force((value) => value + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  return { route: parseRoute(window.location), revision };
}

/** Intercepts same-origin link clicks and history navigation. Call once at the app root. */
export function useLinkInterception(): void {
  useEffect(() => {
    const legacy = legacyRedirect(new URL(window.location.href));
    if (legacy) window.history.replaceState(null, "", legacy);

    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a");
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download")) return;
      const target = link.getAttribute("target");
      if (target && target !== "_self") return;
      const destination = new URL(link.href, window.location.href);
      if (destination.origin !== window.location.origin || destination.pathname.startsWith("/api/")) return;
      event.preventDefault();
      const redirect = legacyRedirect(destination);
      if (destination.pathname === window.location.pathname && destination.search === window.location.search && destination.hash) {
        window.history.pushState(null, "", destination);
        document.getElementById(decodeURIComponent(destination.hash.slice(1)))?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth" });
        return;
      }
      navigate(redirect ?? destination.href, { source: link });
    }
    function onPop() {
      commit(() => undefined, null); // the browser restores the scroll position
    }
    document.addEventListener("click", onClick);
    window.addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("popstate", onPop);
    };
  }, []);
}
