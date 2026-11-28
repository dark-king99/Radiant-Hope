import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { LogOut } from "lucide-react";
import { apiRequest, errorMessage, formatMoney, type StoreOrder, type StoreProduct, type StoreUser } from "../lib/api";
import { Frame } from "../lib/media";
import { navigate, productPath } from "../lib/router";
import { useStore } from "../lib/store";
import ProductCard from "./store/ProductCard";
import Slideshow from "./store/Slideshow";
import { imageSets } from "../data/imageSets";
import { ArrowIcon } from "./store/ui";

const tabs = [
  { id: "overview", label: "Overview" },
  { id: "orders", label: "Orders" },
  { id: "wishlist", label: "Saved" },
  { id: "reviews", label: "Reviews" },
  { id: "notifications", label: "Notifications" },
  { id: "addresses", label: "Addresses" },
  { id: "profile", label: "Profile & security" },
] as const;
type Tab = (typeof tabs)[number]["id"];

const journey = ["PAYMENT_CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"];
const statusText: Record<string, string> = {
  PAYMENT_PENDING: "Awaiting payment", PAYMENT_CONFIRMED: "Paid", PROCESSING: "Being prepared", READY_FOR_DISPATCH: "Packed",
  SHIPPED: "Shipped", OUT_FOR_DELIVERY: "Out for delivery", DELIVERED: "Delivered", CANCELLED: "Cancelled", REFUNDED: "Refunded",
};

type OrderDetail = Omit<StoreOrder, "items"> & {
  trackingNumber: string | null;
  shippingAddress: Record<string, string>;
  items: Array<StoreOrder["items"][number] & { productId: string | null }>;
  events: Array<{ status: string; note: string | null; createdAt: string }>;
};
type Review = { id: string; rating: number; title: string | null; body: string; status: string; createdAt: string; product: { name: string; slug: string } };
type Note = { id: string; title: string; body: string; href: string | null; readAt: string | null; createdAt: string };
type Address = { id: string; label: string | null; fullName: string; phone: string | null; country: string; countryCode: string; city: string; addressLine1: string; addressLine2: string | null; isDefault: boolean };

export default function AccountPage({ tab: requested }: { tab: string | null }) {
  const { user, setUser, refreshCart } = useStore();
  const tab: Tab = (tabs.find((item) => item.id === requested)?.id ?? "overview") as Tab;
  useEffect(() => { document.title = "Your account | Radiant Hope Store"; }, []);

  if (!user) return <AuthPanel onSignedIn={(next) => { setUser(next); void refreshCart(); }} />;

  async function signOut() {
    await apiRequest<void>("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => undefined);
    setUser(null);
    void refreshCart();
    navigate("/");
  }

  const greeting = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 18 ? "Good afternoon" : "Good evening";
  return (
    <main id="main" className="page account" data-hour="noon">
      <div className="shell">
        <div className="account__head">
          <h1 className="page-title" style={{ marginBottom: 0 }}>{greeting}, <em>{user.fullName.split(" ")[0]}.</em></h1>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {(user.role === "SELLER" || user.role === "STAFF") && <a className="btn btn--primary" href="/seller">Seller workspace <ArrowIcon /></a>}
            <button className="btn btn--quiet" type="button" onClick={() => void signOut()}><LogOut size={16} aria-hidden="true" /> Sign out</button>
          </div>
        </div>
        <nav className="account__tabs chip-row" aria-label="Account sections">
          {tabs.map((item) => (
            <a className="chip" key={item.id} href={item.id === "overview" ? "/account" : `/account/${item.id}`} aria-current={tab === item.id ? "page" : undefined}>{item.label}</a>
          ))}
        </nav>
        <div className="account__panel">
          {tab === "overview" && <Overview user={user} />}
          {tab === "orders" && <Orders />}
          {tab === "wishlist" && <Wishlist />}
          {tab === "reviews" && <Reviews />}
          {tab === "notifications" && <Notifications />}
          {tab === "addresses" && <Addresses />}
          {tab === "profile" && <Profile />}
        </div>
      </div>
    </main>
  );
}

function useLoad<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => {
    apiRequest<T>(url).then((result) => { setData(result); setError(""); }).catch((requestError) => setError(errorMessage(requestError)));
  }, [url]);
  useEffect(reload, [reload]);
  return { data, error, reload, setData };
}

function Loading() { return <div className="skeleton" style={{ height: 160 }} aria-busy="true" aria-label="Loading" />; }
function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="empty-state"><h2>{title}</h2><p>{children}</p>{action}</div>;
}

function Overview({ user }: { user: StoreUser }) {
  const orders = useLoad<{ orders: StoreOrder[] }>("/api/customer/orders");
  const notes = useLoad<{ notifications: Note[] }>("/api/customer/notifications");
  const latest = orders.data?.orders[0];
  const unread = notes.data?.notifications.filter((note) => !note.readAt).length ?? 0;
  return (
    <div className="account__overview">
      <section className="account-card account-card--wide" aria-labelledby="latest-order">
        <h2 id="latest-order">Latest order</h2>
        {!orders.data ? <Loading /> : latest ? <OrderSummary order={latest} /> : (
          <Empty title="No orders yet." action={<a className="btn btn--primary" href="/#arrivals">See what's new <ArrowIcon /></a>}>When you place an order, you can follow every step of it here.</Empty>
        )}
      </section>
      <section className="account-card">
        <h2>Notifications</h2>
        <p className="muted">{unread ? `${unread} unread update${unread === 1 ? "" : "s"}.` : "You're all caught up."}</p>
        <a className="text-link" href="/account/notifications">Open notifications <ArrowIcon /></a>
      </section>
      <section className="account-card">
        <h2>Your details</h2>
        <p className="muted">{user.fullName}<br />{user.email}</p>
        <a className="text-link" href="/account/profile">Profile & security <ArrowIcon /></a>
      </section>
    </div>
  );
}

function Tracker({ status }: { status: string }) {
  if (status === "CANCELLED" || status === "REFUNDED" || status === "PAYMENT_PENDING") {
    return <p className="status-pill">{statusText[status]}</p>;
  }
  const reached = journey.indexOf(status);
  return (
    <ol className="tracker" aria-label={`Order status: ${statusText[status] ?? status}`}>
      {journey.map((step, index) => (
        <li key={step} data-done={index <= reached} aria-current={index === reached ? "step" : undefined}>{statusText[step]}</li>
      ))}
    </ol>
  );
}

function OrderSummary({ order }: { order: StoreOrder }) {
  return (
    <div className="order-summary">
      <div className="order-summary__head">
        <div>
          <strong>{order.orderNumber}</strong>
          <span className="muted"> · {new Date(order.createdAt).toLocaleDateString()} · {formatMoney(order.totalCents, order.currency)}</span>
        </div>
        <a className="text-link" href={`/account/orders?order=${encodeURIComponent(order.orderNumber)}`}>Details <ArrowIcon /></a>
      </div>
      <Tracker status={order.status} />
      <div className="order-summary__thumbs">
        {order.items.slice(0, 5).map((item, index) => item.imageUrl ? <Frame key={index} src={item.imageUrl} alt={item.productName} sizes="64px" /> : null)}
      </div>
    </div>
  );
}

function Orders() {
  const selected = new URLSearchParams(window.location.search).get("order");
  const { data, error } = useLoad<{ orders: StoreOrder[] }>("/api/customer/orders");
  if (selected) return <OrderView orderNumber={selected} />;
  if (error) return <p className="global-error" role="alert">{error}</p>;
  if (!data) return <Loading />;
  if (!data.orders.length) return <Empty title="No orders yet." action={<a className="btn btn--primary" href="/shop">Browse products</a>}>Your orders and their delivery progress will appear here.</Empty>;
  return <div className="account-list">{data.orders.map((order) => <article className="account-card" key={order.id}><OrderSummary order={order} /></article>)}</div>;
}

function OrderView({ orderNumber }: { orderNumber: string }) {
  const { data, error } = useLoad<{ order: OrderDetail }>(`/api/customer/orders/${encodeURIComponent(orderNumber)}`);
  const [reviewing, setReviewing] = useState<string | null>(null);
  if (error) return <p className="global-error" role="alert">{error}</p>;
  if (!data) return <Loading />;
  const { order } = data;
  return (
    <div className="account-list">
      <a className="back-link" href="/account/orders"><span className="back-link__icon"><ArrowIcon /></span> All orders</a>
      <article className="account-card">
        <h2>Order {order.orderNumber}</h2>
        <p className="muted">Placed {new Date(order.createdAt).toLocaleDateString()} · Payment {order.paymentStatus.toLowerCase()}{order.trackingNumber ? ` · Tracking ${order.trackingNumber}` : ""}</p>
        <Tracker status={order.status} />
        <ul className="order-lines">
          {order.items.map((item, index) => (
            <li key={index}>
              {item.imageUrl ? <Frame src={item.imageUrl} alt="" sizes="64px" /> : <span />}
              <span>{item.productName}{item.variantLabel ? ` · ${item.variantLabel}` : ""} × {item.quantity}</span>
              <span className="price">{formatMoney(item.lineTotalCents ?? item.unitPriceCents * item.quantity, order.currency)}</span>
              {order.status === "DELIVERED" && item.productId && (
                <button className="btn btn--small btn--quiet" type="button" onClick={() => setReviewing(item.productId)}>Write a review</button>
              )}
            </li>
          ))}
        </ul>
        <p className="order-total"><span>Total</span><strong className="price">{formatMoney(order.totalCents, order.currency)}</strong></p>
        {reviewing && <ReviewForm productId={reviewing} orderNumber={order.orderNumber} onDone={() => setReviewing(null)} />}
      </article>
      {order.events.length > 0 && (
        <article className="account-card">
          <h2>History</h2>
          <ol className="timeline">{order.events.map((event, index) => <li key={index}><strong>{statusText[event.status] ?? event.status}</strong> <span className="muted">· {new Date(event.createdAt).toLocaleString()}</span>{event.note && <p className="muted">{event.note}</p>}</li>)}</ol>
        </article>
      )}
    </div>
  );
}

function ReviewForm({ productId, orderNumber, onDone }: { productId: string; orderNumber: string; onDone: () => void }) {
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await apiRequest("/api/customer/reviews", { method: "POST", body: JSON.stringify({ productId, orderNumber, rating: Number(form.get("rating")), title: String(form.get("title") || "") || undefined, body: String(form.get("body")) }) });
      setMessage("Thank you — your review will appear once the store has approved it.");
      window.setTimeout(onDone, 2200);
    } catch (error) { setMessage(errorMessage(error)); }
  }
  return (
    <form className="work-form" onSubmit={submit}>
      <label>Rating<select name="rating" defaultValue="5">{[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} of 5</option>)}</select></label>
      <label>Title (optional)<input name="title" maxLength={120} /></label>
      <label>Your review<textarea name="body" minLength={10} maxLength={2000} required rows={4} /></label>
      <button className="btn btn--primary" type="submit">Submit review</button>
      {message && <p role="status" className="muted">{message}</p>}
    </form>
  );
}

function Wishlist() {
  const { data, error } = useLoad<{ wishlist: Array<{ id: string; product: StoreProduct }> }>("/api/customer/wishlist");
  const { wishlist } = useStore();
  if (error) return <p className="global-error" role="alert">{error}</p>;
  if (!data) return <Loading />;
  const items = data.wishlist.filter((item) => wishlist.has(item.product.id) && item.product.status === "PUBLISHED");
  if (!items.length) return <Empty title="Nothing saved yet." action={<a className="btn btn--primary" href="/shop">Browse products</a>}>Tap the heart on any product to keep it close at hand.</Empty>;
  return <div className="product-grid">{items.map((item) => <ProductCard key={item.id} product={item.product} />)}</div>;
}

function Reviews() {
  const { data, error } = useLoad<{ reviews: Review[] }>("/api/customer/reviews");
  if (error) return <p className="global-error" role="alert">{error}</p>;
  if (!data) return <Loading />;
  if (!data.reviews.length) return <Empty title="No reviews yet.">After an order is delivered you can review its products from the order's details.</Empty>;
  return (
    <div className="account-list">
      {data.reviews.map((review) => (
        <article className="account-card" key={review.id}>
          <p className="meta muted">{review.status === "PENDING" ? "Awaiting approval" : review.status === "APPROVED" ? "Published" : "Not published"}</p>
          <h2><a href={productPath(review.product.slug)}>{review.product.name}</a></h2>
          <p>{"★".repeat(review.rating)} {review.title}</p>
          <p className="muted">{review.body}</p>
        </article>
      ))}
    </div>
  );
}

function Notifications() {
  const { data, error, setData } = useLoad<{ notifications: Note[] }>("/api/customer/notifications");
  if (error) return <p className="global-error" role="alert">{error}</p>;
  if (!data) return <Loading />;
  if (!data.notifications.length) return <Empty title="No notifications.">Order updates and messages from the store will appear here.</Empty>;
  async function markRead(id: string) {
    await apiRequest(`/api/customer/notifications/${id}/read`, { method: "PATCH", body: "{}" }).catch(() => undefined);
    setData((current) => current && { notifications: current.notifications.map((note) => note.id === id ? { ...note, readAt: new Date().toISOString() } : note) });
  }
  return (
    <div className="account-list">
      {data.notifications.map((note) => (
        <article className="account-card" key={note.id} data-unread={!note.readAt}>
          <h2>{note.title}</h2>
          <p className="muted">{note.body}</p>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <small className="muted">{new Date(note.createdAt).toLocaleString()}</small>
            {note.href && <a className="text-link" href={note.href}>Open</a>}
            {!note.readAt && <button className="text-button" type="button" onClick={() => void markRead(note.id)}>Mark as read</button>}
          </div>
        </article>
      ))}
    </div>
  );
}

function Addresses() {
  const { data, error, reload } = useLoad<{ addresses: Address[] }>("/api/customer/addresses");
  const [message, setMessage] = useState("");
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = Object.fromEntries(new FormData(formElement)) as Record<string, string>;
    try {
      await apiRequest("/api/customer/addresses", { method: "POST", body: JSON.stringify({ ...form, countryCode: form.countryCode.toUpperCase(), isDefault: form.isDefault === "on", addressLine2: form.addressLine2 || undefined, label: form.label || undefined, phone: form.phone || undefined }) });
      formElement.reset();
      setMessage("Address saved.");
      reload();
    } catch (requestError) { setMessage(errorMessage(requestError)); }
  }
  async function remove(id: string) {
    await apiRequest(`/api/customer/addresses/${id}`, { method: "DELETE" }).catch((requestError) => setMessage(errorMessage(requestError)));
    reload();
  }
  return (
    <div className="account__split">
      <div className="account-list">
        {error && <p className="global-error" role="alert">{error}</p>}
        {!data ? <Loading /> : data.addresses.length ? data.addresses.map((address) => (
          <article className="account-card" key={address.id}>
            <h2>{address.label || address.fullName}{address.isDefault && <span className="status-pill" style={{ marginLeft: 10 }}>Default</span>}</h2>
            <p className="muted">{address.fullName}<br />{address.addressLine1}{address.addressLine2 ? `, ${address.addressLine2}` : ""}<br />{address.city}, {address.country}</p>
            <button className="text-button" type="button" onClick={() => void remove(address.id)}>Remove</button>
          </article>
        )) : <Empty title="No saved addresses.">Add a delivery address to speed up checkout.</Empty>}
      </div>
      <form className="work-form account-card" onSubmit={add}>
        <h2>Add an address</h2>
        <label>Label (optional)<input name="label" placeholder="Home, work…" maxLength={60} /></label>
        <label>Full name<input name="fullName" required minLength={2} maxLength={120} autoComplete="name" /></label>
        <label>Phone (optional)<input name="phone" maxLength={40} autoComplete="tel" /></label>
        <label>Street address<input name="addressLine1" required minLength={2} maxLength={200} autoComplete="address-line1" /></label>
        <label>Apartment, building (optional)<input name="addressLine2" maxLength={200} autoComplete="address-line2" /></label>
        <label>City<input name="city" required maxLength={100} autoComplete="address-level2" /></label>
        <div className="form-row">
          <label>Country<input name="country" required defaultValue="Liberia" maxLength={100} autoComplete="country-name" /></label>
          <label>Code<input name="countryCode" required defaultValue="LR" minLength={2} maxLength={2} /></label>
        </div>
        <label className="check-row"><input type="checkbox" name="isDefault" /> Use as default</label>
        <button className="btn btn--primary" type="submit">Save address</button>
        {message && <p role="status" className="muted">{message}</p>}
      </form>
    </div>
  );
}

function Profile() {
  const { setUser, user } = useStore();
  const { data } = useLoad<{ profile: { email: string; fullName: string; phone: string | null; createdAt: string } }>("/api/customer/profile");
  const [profileMessage, setProfileMessage] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const result = await apiRequest<{ profile: { fullName: string } }>("/api/customer/profile", { method: "PATCH", body: JSON.stringify({ fullName: form.get("fullName"), phone: form.get("phone") || undefined }) });
      if (user) setUser({ ...user, fullName: result.profile.fullName });
      setProfileMessage("Profile saved.");
    } catch (error) { setProfileMessage(errorMessage(error)); }
  }
  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (form.get("newPassword") !== form.get("confirm")) { setPasswordMessage("The new passwords do not match."); return; }
    try {
      await apiRequest("/api/customer/password", { method: "POST", body: JSON.stringify({ currentPassword: form.get("currentPassword"), newPassword: form.get("newPassword") }) });
      formElement.reset();
      setPasswordMessage("Password changed. Other devices have been signed out.");
    } catch (error) { setPasswordMessage(errorMessage(error)); }
  }
  if (!data) return <Loading />;
  return (
    <div className="account__split">
      <form className="work-form account-card" onSubmit={saveProfile}>
        <h2>Profile</h2>
        <label>Email<input value={data.profile.email} readOnly aria-readonly="true" /></label>
        <label>Full name<input name="fullName" defaultValue={data.profile.fullName} required minLength={2} maxLength={120} autoComplete="name" /></label>
        <label>Phone (optional)<input name="phone" defaultValue={data.profile.phone ?? ""} maxLength={40} autoComplete="tel" /></label>
        <button className="btn btn--primary" type="submit">Save profile</button>
        {profileMessage && <p role="status" className="muted">{profileMessage}</p>}
        <p className="field-note">Member since {new Date(data.profile.createdAt).toLocaleDateString(undefined, { month: "long", year: "numeric" })}.</p>
      </form>
      <form className="work-form account-card" onSubmit={changePassword}>
        <h2>Password</h2>
        <label>Current password<input name="currentPassword" type="password" required autoComplete="current-password" /></label>
        <label>New password<input name="newPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /><span className="field-note">At least 12 characters.</span></label>
        <label>Confirm new password<input name="confirm" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
        <button className="btn btn--primary" type="submit">Change password</button>
        {passwordMessage && <p role="status" className="muted">{passwordMessage}</p>}
      </form>
    </div>
  );
}

function AuthPanel({ onSignedIn }: { onSignedIn: (user: StoreUser) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest<{ user: StoreUser }>(`/api/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify({ email: form.get("email"), password: form.get("password"), ...(mode === "register" ? { fullName: form.get("fullName") } : {}) }),
      });
      onSignedIn(result.user);
      if (result.user.role !== "CUSTOMER") navigate("/seller");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }
  return (
    <main id="main" className="auth" data-hour="dawn">
      <div className="auth__media sunrise">
        <Slideshow slides={[{ src: "/images/rotations/story-4.jpg", alt: "Soft morning light in a calm room." }, ...imageSets.story.filter((slide) => !slide.src.endsWith("story-4.jpg"))]} label="Scenes from home" sizes="(max-width: 900px) 100vw, 50vw" priority lens={false} className="sunrise__media" style={{ height: "100%", borderRadius: 0 }} />
      </div>
      <section className="auth__panel" aria-labelledby="auth-title" data-hour="noon">
        <h1 id="auth-title" className="page-title">{mode === "register" ? <>Begin <em>here.</em></> : <>Welcome <em>back.</em></>}</h1>
        <p className="muted">{mode === "register" ? "Create an account to follow your orders and keep the pieces you love." : "Sign in to follow your orders and see what you've saved."}</p>
        <form className="work-form" onSubmit={submit}>
          {mode === "register" && <label>Full name<input name="fullName" autoComplete="name" minLength={2} maxLength={120} required /></label>}
          <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
          <label>Password<input name="password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={mode === "register" ? 12 : 1} maxLength={128} required />{mode === "register" && <span className="field-note">At least 12 characters.</span>}</label>
          {error && <p className="form-message form-message--error" role="alert">{error}</p>}
          <button className="btn btn--primary btn--block" type="submit" disabled={saving} style={{ ["--t-action" as string]: "var(--forest)", ["--t-action-ink" as string]: "var(--paper)" }}>
            {saving ? "One moment…" : mode === "register" ? "Create account" : "Sign in"} <ArrowIcon />
          </button>
        </form>
        <p className="muted">
          {mode === "register" ? "Already have an account?" : "New to Radiant Hope?"}{" "}
          <button className="text-button" type="button" onClick={() => { setError(""); setMode(mode === "register" ? "login" : "register"); }}>
            {mode === "register" ? "Sign in" : "Create an account"}
          </button>
        </p>
      </section>
    </main>
  );
}
