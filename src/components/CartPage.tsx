import { useEffect, useState } from "react";
import { ArrowRight, Minus, Plus, Trash2 } from "lucide-react";
import { apiRequest, errorMessage, formatMoney, type CartLine } from "../lib/api";

type Props = { onCartChange: () => void };

export default function CartPage({ onCartChange }: Props) {
  const [items, setItems] = useState<CartLine[]>([]);
  const [subtotalCents, setSubtotalCents] = useState(0);
  const [currency, setCurrency] = useState<string | null>(null);
  const [requirements, setRequirements] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyVariant, setBusyVariant] = useState("");

  async function loadCart() {
    setLoading(true);
    setError("");
    try {
      const [cart, checkout] = await Promise.all([
        apiRequest<{ items: CartLine[]; subtotalCents: number; currency: string | null }>("/api/cart"),
        apiRequest<{ requirements: string[] }>("/api/checkout/status"),
      ]);
      setItems(cart.items);
      setSubtotalCents(cart.subtotalCents);
      setCurrency(cart.currency);
      setRequirements(checkout.requirements);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCart();
  }, []);

  async function updateQuantity(variantId: string, quantity: number) {
    setBusyVariant(variantId);
    setError("");
    try {
      if (quantity === 0) {
        await apiRequest<void>(`/api/cart/items/${encodeURIComponent(variantId)}`, { method: "DELETE" });
      } else {
        await apiRequest<{ item: CartLine }>(`/api/cart/items/${encodeURIComponent(variantId)}`, {
          method: "PATCH",
          body: JSON.stringify({ quantity }),
        });
      }
      await loadCart();
      onCartChange();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyVariant("");
    }
  }

  return (
    <main id="main" className="cart-page shell mx-auto">
      <div className="shop-page__intro">
        <a className="back-link" href="/?view=shop">
          <ArrowRight aria-hidden="true" className="back-link__icon" size={16} />
          Continue shopping
        </a>
        <h1>Your bag</h1>
      </div>
      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
      {loading ? (
        <div className="loading-lines" role="status" aria-label="Loading your bag"><span /><span /><span /></div>
      ) : items.length ? (
        <div className="cart-layout">
          <div className="cart-lines">
            {items.map((item) => {
              const price = item.variant.priceCents ?? item.product.priceCents;
              return (
                <article className="cart-line" key={item.id}>
                  <img
                    src={item.product.images[0]?.url}
                    alt={item.product.images[0]?.alt ?? item.product.name}
                  />
                  <div className="cart-line__details">
                    <h2>{item.product.name}</h2>
                    <p>{item.variant.label}</p>
                    <strong>{formatMoney(price, item.product.currency)}</strong>
                  </div>
                  <div className="quantity-control" aria-label={`Quantity of ${item.product.name}`}>
                    <button
                      type="button"
                      aria-label="Remove one"
                      disabled={busyVariant === item.variant.id}
                      onClick={() => void updateQuantity(item.variant.id, item.quantity - 1)}
                    >
                      <Minus aria-hidden="true" size={15} />
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      aria-label="Add one"
                      disabled={busyVariant === item.variant.id || item.quantity >= item.variant.stockQuantity - item.variant.reservedQuantity}
                      onClick={() => void updateQuantity(item.variant.id, item.quantity + 1)}
                    >
                      <Plus aria-hidden="true" size={15} />
                    </button>
                  </div>
                  <button
                    className="icon-action"
                    type="button"
                    aria-label={`Remove ${item.product.name}`}
                    disabled={busyVariant === item.variant.id}
                    onClick={() => void updateQuantity(item.variant.id, 0)}
                  >
                    <Trash2 aria-hidden="true" size={17} />
                  </button>
                </article>
              );
            })}
          </div>
          <aside className="cart-summary">
            <h2>Order summary</h2>
            <p><span>Subtotal</span><strong>{currency ? formatMoney(subtotalCents, currency) : "—"}</strong></p>
            <p className="field-note">Delivery and taxes are not configured yet.</p>
            <button className="btn btn--primary" type="button" disabled>
              Checkout unavailable
            </button>
            <div className="checkout-requirements">
              <h3>Before checkout can open</h3>
              <ul>{requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul>
            </div>
          </aside>
        </div>
      ) : (
        <div className="empty-workspace">
          <h2>Your bag is empty</h2>
          <p>Browse the catalog and add an available product option.</p>
          <a className="btn btn--primary" href="/?view=shop">Browse products</a>
        </div>
      )}
    </main>
  );
}
