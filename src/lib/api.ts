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
  priceCents: number;
  currency: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  featured?: boolean;
  pinnedNewArrival?: boolean;
  availableStock?: number;
  category: { name: string; slug: string };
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
