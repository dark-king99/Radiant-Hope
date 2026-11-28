import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Heart, LogOut, Package } from "lucide-react";
import {
  apiRequest,
  errorMessage,
  formatMoney,
  type StoreOrder,
  type StoreProduct,
  type StoreUser,
} from "../lib/api";

type Props = {
  user: StoreUser | null;
  onAuthChange: (user: StoreUser | null) => void;
};

type WishlistEntry = {
  id: string;
  product: StoreProduct;
};

export default function AccountPage({ user, onAuthChange }: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [tab, setTab] = useState<"orders" | "saved">("orders");
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [wishlist, setWishlist] = useState<WishlistEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    setError("");
    const load = async () => {
      try {
        if (tab === "orders") {
          const result = await apiRequest<{ orders: StoreOrder[] }>("/api/customer/orders");
          if (active) setOrders(result.orders);
        } else {
          const result = await apiRequest<{ wishlist: WishlistEntry[] }>("/api/customer/wishlist");
          if (active) setWishlist(result.wishlist);
        }
      } catch (requestError) {
        if (active) setError(errorMessage(requestError));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [tab, user]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      ...(mode === "register" ? { fullName: String(form.get("fullName") ?? "") } : {}),
    };
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest<{ user: StoreUser }>(`/api/auth/${mode === "register" ? "register" : "login"}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      onAuthChange(result.user);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    setSaving(true);
    setError("");
    try {
      await apiRequest<void>("/api/auth/logout", { method: "POST", body: "{}" });
      onAuthChange(null);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function removeSavedProduct(productId: string) {
    setError("");
    try {
      await apiRequest<void>(`/api/customer/wishlist/${encodeURIComponent(productId)}`, {
        method: "DELETE",
      });
      setWishlist((current) => current.filter((entry) => entry.product.id !== productId));
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  if (!user) {
    return (
      <main id="main" className="account-page shell mx-auto">
        <section className="account-auth">
          <div className="account-auth__intro">
            <h1>{mode === "register" ? "Create your account" : "Welcome back"}</h1>
            <p>
              {mode === "register"
                ? "Keep your orders and saved products together."
                : "Sign in to see orders and saved products."}
            </p>
          </div>
          <form className="work-form" onSubmit={submitAuth}>
            {mode === "register" && (
              <label>
                Full name
                <input name="fullName" autoComplete="name" minLength={2} maxLength={120} required />
              </label>
            )}
            <label>
              Email address
              <input name="email" type="email" autoComplete="email" maxLength={254} required />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                minLength={mode === "register" ? 12 : 1}
                maxLength={128}
                required
              />
              {mode === "register" && <span className="field-note">Use at least 12 characters.</span>}
            </label>
            {error && <p className="form-message form-message--error" role="alert">{error}</p>}
            <button className="btn btn--primary" type="submit" disabled={saving}>
              {saving ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"}
              <ArrowRight aria-hidden="true" size={16} />
            </button>
          </form>
          <p className="account-auth__switch">
            {mode === "register" ? "Already have an account?" : "New to Radiant Hope Store?"}{" "}
            <button
              className="inline-action"
              type="button"
              onClick={() => {
                setError("");
                setMode(mode === "register" ? "login" : "register");
              }}
            >
              {mode === "register" ? "Sign in" : "Create an account"}
            </button>
          </p>
          <p className="field-note">Seller access is created by the store owner.</p>
        </section>
      </main>
    );
  }

  return (
    <main id="main" className="account-page shell mx-auto">
      <div className="account-heading">
        <div>
          <h1>Your account</h1>
          <p>{user.fullName} · {user.email}</p>
        </div>
        <button className="btn btn--quiet" type="button" onClick={signOut} disabled={saving}>
          <LogOut aria-hidden="true" size={16} /> Sign out
        </button>
      </div>
      {user.role === "SELLER" && (
        <a className="account-seller-link" href="/?view=seller">
          Open seller workspace <ArrowRight aria-hidden="true" size={16} />
        </a>
      )}
      <nav className="account-tabs" aria-label="Account sections">
        <button type="button" aria-pressed={tab === "orders"} onClick={() => setTab("orders")}>
          <Package aria-hidden="true" size={16} /> Orders
        </button>
        <button type="button" aria-pressed={tab === "saved"} onClick={() => setTab("saved")}>
          <Heart aria-hidden="true" size={16} /> Saved products
        </button>
      </nav>
      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
      {loading ? (
        <div className="loading-lines" role="status" aria-label="Loading account details">
          <span /><span /><span />
        </div>
      ) : tab === "orders" ? (
        orders.length ? (
          <div className="account-order-list">
            {orders.map((order) => (
              <article className="account-order" key={order.id}>
                <div className="account-order__heading">
                  <div>
                    <h2>{order.orderNumber}</h2>
                    <p>{new Date(order.createdAt).toLocaleDateString()}</p>
                  </div>
                  <span className="status-pill">{order.status.replaceAll("_", " ")}</span>
                </div>
                <ul>
                  {order.items.map((item, index) => (
                    <li key={`${order.id}-${index}`}>
                      <span>{item.productName}{item.variantLabel ? ` · ${item.variantLabel}` : ""} × {item.quantity}</span>
                      <span>{formatMoney(item.lineTotalCents ?? item.unitPriceCents * item.quantity, order.currency)}</span>
                    </li>
                  ))}
                </ul>
                <p className="account-order__total">
                  <span>Payment · {order.paymentStatus.toLowerCase()}</span>
                  <strong>{formatMoney(order.totalCents, order.currency)}</strong>
                </p>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-workspace">
            <h2>No orders yet</h2>
            <p>When you place an order, its status and details will appear here.</p>
            <a className="btn btn--primary" href="/?view=shop">Browse products</a>
          </div>
        )
      ) : wishlist.length ? (
        <div className="saved-product-list">
          {wishlist.map(({ id, product }) => (
            <article key={id}>
              <img src={product.images[0]?.url} alt={product.images[0]?.alt ?? product.name} />
              <div>
                <h2>{product.name}</h2>
                <p>{formatMoney(product.priceCents, product.currency)}</p>
              </div>
              <button className="inline-action" type="button" onClick={() => removeSavedProduct(product.id)}>
                Remove
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-workspace">
          <h2>No saved products</h2>
          <p>Save products as you browse to keep them close at hand.</p>
          <a className="btn btn--primary" href="/?view=shop">Browse products</a>
        </div>
      )}
    </main>
  );
}
