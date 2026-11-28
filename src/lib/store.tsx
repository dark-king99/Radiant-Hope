import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { apiRequest, errorMessage, type StoreCategory, type StoreUser } from "./api";
import { Frame } from "./media";

type Toast = { id: number; message: string; image?: string; href?: string; tone?: "error" };

type StoreState = {
  categories: StoreCategory[];
  categoriesLoaded: boolean;
  user: StoreUser | null;
  setUser: (user: StoreUser | null) => void;
  cartCount: number;
  cartBump: number;
  refreshCart: () => Promise<void>;
  addToBag: (variantId: string, product: { name: string; image?: string }, quantity?: number) => Promise<boolean>;
  toast: (toast: Omit<Toast, "id">) => void;
  storefront: Record<string, unknown>;
  wishlist: Set<string>;
  toggleWishlist: (productId: string, name: string) => Promise<void>;
};

const StoreContext = createContext<StoreState | null>(null);

export function useStore(): StoreState {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useStore must be used inside <StoreProvider>.");
  return value;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [user, setUser] = useState<StoreUser | null>(null);
  const [cartCount, setCartCount] = useState(0);
  const [cartBump, setCartBump] = useState(0);
  const [storefront, setStorefront] = useState<Record<string, unknown>>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [wishlist, setWishlist] = useState<Set<string>>(new Set());
  const nextId = useRef(1);

  const toast = useCallback((item: Omit<Toast, "id">) => {
    const id = nextId.current++;
    setToasts((current) => [...current.slice(-2), { ...item, id }]);
    window.setTimeout(() => setToasts((current) => current.filter((entry) => entry.id !== id)), 4200);
  }, []);

  const refreshCart = useCallback(async () => {
    try {
      const cart = await apiRequest<{ items: Array<{ quantity: number }> }>("/api/cart");
      setCartCount(cart.items.reduce((sum, item) => sum + item.quantity, 0));
    } catch {
      // The bag count is decorative; the bag page shows its own errors.
    }
  }, []);

  useEffect(() => {
    void Promise.allSettled([
      apiRequest<{ categories: StoreCategory[] }>("/api/categories").then((result) => setCategories(result.categories)),
      apiRequest<{ user: StoreUser | null }>("/api/auth/me").then((result) => setUser(result.user)),
      apiRequest<{ settings: Record<string, unknown> }>("/api/storefront").then((result) => setStorefront(result.settings)),
      refreshCart(),
    ]).finally(() => setCategoriesLoaded(true));
  }, [refreshCart]);

  useEffect(() => {
    if (!user || user.role !== "CUSTOMER") {
      setWishlist(new Set());
      return;
    }
    void apiRequest<{ wishlist: Array<{ product: { id: string } }> }>("/api/customer/wishlist")
      .then((result) => setWishlist(new Set(result.wishlist.map((item) => item.product.id))))
      .catch(() => undefined);
  }, [user]);

  const addToBag = useCallback(
    async (variantId: string, product: { name: string; image?: string }, quantity = 1) => {
      try {
        await apiRequest("/api/cart/items", { method: "POST", body: JSON.stringify({ variantId, quantity }) });
        await refreshCart();
        setCartBump((value) => value + 1);
        toast({ message: `${product.name} is in your bag.`, image: product.image, href: "/bag" });
        return true;
      } catch (error) {
        toast({ message: errorMessage(error), tone: "error" });
        return false;
      }
    },
    [refreshCart, toast],
  );

  const toggleWishlist = useCallback(
    async (productId: string, name: string) => {
      if (!user) {
        toast({ message: "Sign in to save products for later.", href: "/account" });
        return;
      }
      const saved = wishlist.has(productId);
      try {
        await apiRequest(`/api/customer/wishlist/${productId}`, { method: saved ? "DELETE" : "POST" });
        setWishlist((current) => {
          const next = new Set(current);
          if (saved) next.delete(productId);
          else next.add(productId);
          return next;
        });
        toast({ message: saved ? `${name} removed from saved items.` : `${name} saved for later.`, href: saved ? undefined : "/account/wishlist" });
      } catch (error) {
        toast({ message: errorMessage(error), tone: "error" });
      }
    },
    [toast, user, wishlist],
  );

  const value = useMemo<StoreState>(
    () => ({ categories, categoriesLoaded, user, setUser, cartCount, cartBump, refreshCart, addToBag, toast, storefront, wishlist, toggleWishlist }),
    [addToBag, cartBump, cartCount, categories, categoriesLoaded, refreshCart, storefront, toast, toggleWishlist, user, wishlist],
  );

  return (
    <StoreContext.Provider value={value}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((item) => (
          <div className="toast" key={item.id} data-tone={item.tone}>
            {item.image ? <Frame src={item.image} alt="" sizes="52px" /> : <span aria-hidden="true" />}
            <p>{item.message}</p>
            {item.href ? <a href={item.href}>{item.href === "/bag" ? "View bag" : item.href === "/account" ? "Sign in" : "View"}</a> : <span />}
          </div>
        ))}
      </div>
    </StoreContext.Provider>
  );
}

/** Reveals [data-reveal] elements once as they enter the viewport. */
export function useRevealObserver(key: unknown): void {
  useEffect(() => {
    const reveal = (element: Element) => element.setAttribute("data-shown", "true");
    if (!("IntersectionObserver" in window)) {
      document.querySelectorAll("[data-reveal]").forEach(reveal);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            reveal(entry.target);
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    const observeAll = () => document.querySelectorAll("[data-reveal]:not([data-shown])").forEach((element) => observer.observe(element));
    observeAll();
    const mutations = new MutationObserver(observeAll);
    mutations.observe(document.getElementById("root") ?? document.body, { childList: true, subtree: true });
    // Safety net: never leave content hidden.
    const safety = window.setTimeout(() => document.querySelectorAll("[data-reveal]:not([data-shown])").forEach((element) => {
      const rect = element.getBoundingClientRect();
      if (rect.top < window.innerHeight) reveal(element);
    }), 1800);
    return () => {
      observer.disconnect();
      mutations.disconnect();
      window.clearTimeout(safety);
    };
  }, [key]);
}

/** Subtle transform-only parallax for hero photographs. Writes a CSS variable on one element. */
export function useParallax(ref: React.RefObject<HTMLElement | null>, strength = 0.08): void {
  useEffect(() => {
    const element = ref.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = element.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) return;
      element.style.setProperty("--parallax", `${Math.round(-rect.top * strength)}px`);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref, strength]);
}
