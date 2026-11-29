import { useEffect, useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { apiRequest, errorMessage, formatMoney, type CartLine } from "../lib/api";
import { Frame } from "../lib/media";
import { productPath } from "../lib/router";
import { useStore } from "../lib/store";
import { ArrowIcon } from "./store/ui";

type CheckoutStatus = { available: boolean; provider?: string | null; requirements: string[] };

export default function CartPage() {
  const { refreshCart, categories } = useStore();
  const [items, setItems] = useState<CartLine[]>([]);
  const [subtotalCents, setSubtotalCents] = useState(0);
  const [currency, setCurrency] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<CheckoutStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyVariant, setBusyVariant] = useState("");
  const [startingCheckout, setStartingCheckout] = useState(false);

  async function startCheckout() {
    setStartingCheckout(true);
    setError("");
    try {
      const result = await apiRequest<{ checkoutUrl: string }>("/api/checkout", { method: "POST", body: "{}" });
      // Payment happens on Shopify's secure checkout; the order returns here once paid.
      window.location.assign(result.checkoutUrl);
    } catch (requestError) {
      setError(errorMessage(requestError));
      setStartingCheckout(false);
    }
  }

  async function loadCart() {
    try {
      const [cart, status] = await Promise.all([
        apiRequest<{ items: CartLine[]; subtotalCents: number; currency: string | null }>("/api/cart"),
        apiRequest<CheckoutStatus>("/api/checkout/status"),
      ]);
      setItems(cart.items);
      setSubtotalCents(cart.subtotalCents);
      setCurrency(cart.currency);
      setCheckout(status);
      setError("");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    document.title = "Your bag | Radiant Hope Store";
    void loadCart();
  }, []);

  async function updateQuantity(variantId: string, quantity: number) {
    setBusyVariant(variantId);
    setError("");
    try {
      if (quantity === 0) await apiRequest<void>(`/api/cart/items/${encodeURIComponent(variantId)}`, { method: "DELETE" });
      else await apiRequest(`/api/cart/items/${encodeURIComponent(variantId)}`, { method: "PATCH", body: JSON.stringify({ quantity }) });
      await loadCart();
      await refreshCart();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyVariant("");
    }
  }

  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <main id="main" className="page" data-hour="market">
      <div className="shell">
        <h1 className="page-title">Your <em>bag.</em></h1>
        {error && <p className="global-error" role="alert" style={{ margin: "0 0 24px" }}>{error}</p>}
        {loading ? (
          <div className="bag" aria-busy="true"><div className="skeleton" style={{ height: 320 }} /><div className="skeleton" style={{ height: 320 }} /></div>
        ) : items.length ? (
          <div className="bag">
            <ul className="bag__lines" aria-label={`${count} item${count === 1 ? "" : "s"} in your bag`}>
              {items.map((item) => {
                const unit = item.variant.priceCents ?? item.product.priceCents;
                const available = item.variant.stockQuantity - item.variant.reservedQuantity;
                const busy = busyVariant === item.variant.id;
                return (
                  <li className="bag-line" key={item.id} data-busy={busy}>
                    <a href={productPath(item.product.slug)} aria-label={item.product.name}>
                      {item.product.images[0] ? <Frame src={item.product.images[0].url} alt="" sizes="120px" /> : <div className="frame" />}
                    </a>
                    <div className="bag-line__body">
                      <h2><a href={productPath(item.product.slug)}>{item.product.name}</a></h2>
                      <p className="muted">{item.variant.label !== "Standard" && item.variant.label !== "Default" ? item.variant.label : item.product.category.name}</p>
                      <div className="bag-line__controls">
                        <div className="stepper" role="group" aria-label={`Quantity of ${item.product.name}`}>
                          <button type="button" aria-label="Remove one" disabled={busy} onClick={() => void updateQuantity(item.variant.id, item.quantity - 1)}><Minus size={15} aria-hidden="true" /></button>
                          <output aria-live="polite">{item.quantity}</output>
                          <button type="button" aria-label="Add one" disabled={busy || item.quantity >= available} onClick={() => void updateQuantity(item.variant.id, item.quantity + 1)}><Plus size={15} aria-hidden="true" /></button>
                        </div>
                        <button className="text-button" type="button" disabled={busy} onClick={() => void updateQuantity(item.variant.id, 0)}>
                          <Trash2 size={15} aria-hidden="true" /> Remove
                        </button>
                      </div>
                    </div>
                    <p className="price">{formatMoney(unit * item.quantity, item.product.currency)}</p>
                  </li>
                );
              })}
            </ul>
            <aside className="bag__summary" aria-labelledby="summary-title">
              <h2 id="summary-title">Summary</h2>
              <dl>
                <div><dt>Subtotal ({count} item{count === 1 ? "" : "s"})</dt><dd className="price">{currency ? formatMoney(subtotalCents, currency) : "—"}</dd></div>
                <div><dt>Delivery</dt><dd>Confirmed at checkout</dd></div>
              </dl>
              {checkout?.available ? (
                <>
                  <button className="btn btn--primary btn--block" type="button" disabled={startingCheckout} onClick={() => void startCheckout()}>
                    {startingCheckout ? "Opening secure checkout…" : <>Checkout <ArrowIcon /></>}
                  </button>
                  <p className="muted" style={{ fontSize: 13 }}>You'll pay on Shopify's secure checkout. Delivery and taxes are calculated there.</p>
                </>
              ) : (
                <>
                  <button className="btn btn--primary btn--block" type="button" disabled>Checkout opening soon</button>
                  <p className="muted" style={{ fontSize: 14 }}>
                    Online payment opens once the store's payment provider has been verified. Your bag is saved{" "}
                    — you can come back to it at any time.
                  </p>
                  {checkout && checkout.requirements.length > 0 && (
                    <details className="details" style={{ fontSize: 14 }}>
                      <summary>What's still being set up</summary>
                      <ul className="muted" style={{ paddingLeft: 18, margin: "0 0 16px" }}>{checkout.requirements.map((item) => <li key={item}>{item}</li>)}</ul>
                    </details>
                  )}
                </>
              )}
              <a className="text-link" href="/shop">Continue shopping <ArrowIcon /></a>
            </aside>
          </div>
        ) : (
          <div className="empty-state">
            <h2>Your bag is waiting for something beautiful.</h2>
            <p>Start with the newest arrivals, or step into one of the collections.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <a className="btn btn--primary" href="/#arrivals">See what's new <ArrowIcon /></a>
              {categories.filter((category) => !category.parentId).map((category) => <a key={category.id} className="chip" href={`/c/${category.slug}`}>{category.name}</a>)}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
