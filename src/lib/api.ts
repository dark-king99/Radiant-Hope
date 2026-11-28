export type StoreUser = {
  id: string;
  email: string;
  fullName: string;
  role: "CUSTOMER" | "SELLER" | "STAFF";
};

export type StoreCategory = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  parentId: string | null;
  active?: boolean;
};

export type ProductVariant = {
  id: string;
  label: string;
  options?: Record<string, string>;
  priceCents: number | null;
  stockQuantity: number;
  reservedQuantity: number;
  availableStock?: number;
  sku?: string | null;
};

export type StoreProduct = {
  id: string;
  name: string;
  slug: string;
  description: string;
  sku: string | null;
  brand?: string | null;
  priceCents: number;
  compareAtCents?: number | null;
  publishedAt?: string | null;
  specifications?: Record<string, string> | null;
  tags?: string[];
  rating?: { average: number; count: number } | null;
  currency: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  featured?: boolean;
  pinnedNewArrival?: boolean;
  availableStock?: number;
  category: { id?: string; name: string; slug: string; parent?: { name: string; slug: string } | null };
  images: Array<{ url: string; alt: string }>;
  variants: ProductVariant[];
};

export type CartLine = {
  id: string;
  quantity: number;
  product: StoreProduct;
  variant: ProductVariant;
};

export type StoreOrder = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  currency: string;
  totalCents: number;
  createdAt: string;
  items: Array<{
    productName: string;
    variantLabel: string | null;
    imageUrl: string | null;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents?: number;
  }>;
};

export type SpotlightSource = "AUTOMATIC" | "PINNED" | "PROMOTION";

export type Spotlight = {
  source: SpotlightSource;
  headline: string | null;
  overrideId: string | null;
  endsAt: string | null;
  product: StoreProduct;
};

export type HomeCategory = StoreCategory & { spotlight: Spotlight | null };

export type Testimonial = {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  verifiedPurchase: boolean;
  author: string;
  product: { name: string; slug: string };
};

export type HomeData = {
  spotlight: Spotlight | null;
  newArrivals: StoreProduct[];
  featured: StoreProduct[];
  bestSellers: StoreProduct[];
  specialOffers: StoreProduct[];
  testimonials: Testimonial[];
  categories: HomeCategory[];
};

export type LandingData = {
  category: { id: string; name: string; slug: string; description: string | null; imageUrl: string | null };
  subcategories: Array<{ id: string; name: string; slug: string; productCount: number }>;
  spotlight: Spotlight | null;
  newArrivals: StoreProduct[];
  featured: StoreProduct[];
  bestSellers: StoreProduct[];
  total: number;
};

export type ProductReview = {
  rating: number;
  title: string | null;
  body: string;
  verifiedPurchase: boolean;
  sellerResponse: string | null;
  createdAt: string;
  author: string;
};

export function productPrice(product: StoreProduct, variant?: ProductVariant | null): number {
  return variant?.priceCents ?? product.priceCents;
}

export function isInStock(product: StoreProduct): boolean {
  return (product.availableStock ?? product.variants.reduce((sum, v) => sum + Math.max(0, v.stockQuantity - v.reservedQuantity), 0)) > 0;
}

/** "Published today", "2 days ago" … for publication timestamps. */
export function publishedLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  if (days <= 0) return "Published today";
  if (days === 1) return "Published yesterday";
  if (days < 14) return `Published ${days} days ago`;
  return `Published ${new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
}

export function isNew(value: string | null | undefined, days = 21): boolean {
  return Boolean(value) && Date.now() - new Date(value as string).getTime() < days * 86_400_000;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The request could not be completed.";
}

export async function apiRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const response = await fetch(url, {
    ...init,
    headers,
    credentials: "same-origin",
  });
  const text = await response.text();
  let payload: unknown;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      if (response.ok) {
        throw new Error("The server returned an unreadable response.");
      }
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof payload.error === "string"
        ? payload.error
        : `The request failed (${response.status}).`;
    throw new Error(message);
  }
  return payload as T;
}

export function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

/* ---------- Stale-while-revalidate cache, so page transitions render instantly ---------- */

const responses = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

/** The last response for a GET, if any — used as the first render of a page. */
export function peek<T>(url: string): T | undefined {
  return responses.get(url) as T | undefined;
}

/** GET with the response remembered for the next visit (callers still refresh). */
export function fetchCached<T>(url: string): Promise<T> {
  const pending = inflight.get(url) as Promise<T> | undefined;
  if (pending) return pending;
  const request = apiRequest<T>(url)
    .then((value) => { responses.set(url, value); return value; })
    .finally(() => inflight.delete(url));
  inflight.set(url, request);
  return request;
}

/** Warm the cache when a visitor shows intent (hovering a link). */
export function prefetch(url: string): void {
  if (!responses.has(url) && !inflight.has(url)) void fetchCached(url).catch(() => undefined);
}

const previews = new Map<string, StoreProduct>();
/** Cards register what they show, so a product page can open on it immediately. */
export function rememberProduct(product: StoreProduct): void {
  if (!previews.has(product.slug)) previews.set(product.slug, product);
}
export function productPreview(slug: string): StoreProduct | null {
  return previews.get(slug) ?? null;
}

export const landingUrl = (slug: string) => `/api/categories/${encodeURIComponent(slug)}/landing`;
export const productUrl = (slug: string) => `/api/products/${encodeURIComponent(slug)}`;
