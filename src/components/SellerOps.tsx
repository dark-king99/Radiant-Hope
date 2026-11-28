import { useEffect, useState, type FormEvent } from "react";
import { apiRequest, errorMessage, formatMoney } from "../lib/api";

function useAction(onChanged: () => void) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run(task: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage("");
    try {
      await task();
      setMessage(success);
      onChanged();
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return { busy, message, run };
}

const post = (url: string, body: unknown, method = "POST") =>
  apiRequest(url, { method, body: JSON.stringify(body) });

type OrderDetailData = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  trackingNumber: string | null;
  customerName: string;
  customerEmail: string;
  items: Array<{ id: string; productName: string; variantLabel: string | null; quantity: number; unitPriceCents: number; lineTotalCents: number }>;
  events: Array<{ id: string; status: string; note: string | null; createdAt: string }>;
  refunds: Array<{ id: string; amountCents: number; reason: string | null; createdAt: string }>;
  payment: { provider: string; providerReference: string | null } | null;
};

export function OrderDetail({ orderId, onChanged }: { orderId: string; onChanged: () => void }) {
  const [order, setOrder] = useState<OrderDetailData | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const action = useAction(() => {
    setRevision((value) => value + 1);
    onChanged();
  });

  useEffect(() => {
    let active = true;
    apiRequest<{ order: OrderDetailData }>(`/api/seller/orders/${orderId}`)
      .then((result) => active && setOrder(result.order))
      .catch((requestError) => active && setError(errorMessage(requestError)));
    return () => {
      active = false;
    };
  }, [orderId, revision]);

  if (error) return <p className="form-message" role="alert">{error}</p>;
  if (!order) return <p className="field-note">Loading order…</p>;

  const paid = ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(order.paymentStatus);
  const refunded = order.refunds.reduce((sum, refund) => sum + refund.amountCents, 0);
  const money = (cents: number) => formatMoney(cents, order.currency);
  const form = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    return new FormData(event.currentTarget);
  };

  return (
    <div className="order-detail">
      <div className="table-scroll">
        <table>
          <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id}>
                <td>{item.productName}{item.variantLabel ? <span>{item.variantLabel}</span> : null}</td>
                <td>{item.quantity}</td><td>{money(item.unitPriceCents)}</td><td>{money(item.lineTotalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="settings-list">
        <div><dt>Subtotal</dt><dd>{money(order.subtotalCents)}</dd></div>
        <div><dt>Delivery</dt><dd>{money(order.shippingCents)}</dd></div>
        <div><dt>Discounts</dt><dd>−{money(order.discountCents)}</dd></div>
        <div><dt>Tax</dt><dd>{money(order.taxCents)}</dd></div>
        <div><dt>Total</dt><dd><strong>{money(order.totalCents)}</strong></dd></div>
        {refunded > 0 && <div><dt>Refunded</dt><dd>{money(refunded)}</dd></div>}
        <div><dt>Payment</dt><dd>{order.paymentStatus.replaceAll("_", " ").toLowerCase()}{order.payment?.providerReference ? ` · ${order.payment.providerReference}` : ""}</dd></div>
        <div><dt>Tracking</dt><dd>{order.trackingNumber ?? "—"}</dd></div>
      </dl>

      <div className="order-detail__actions">
        <a className="table-action" href={`/api/seller/orders/${order.id}/invoice`} target="_blank" rel="noreferrer">Print invoice</a>
        <a className="table-action" href={`/api/seller/orders/${order.id}/packing-slip`} target="_blank" rel="noreferrer">Print packing slip</a>
      </div>
      <p className="field-note">Payment confirmation and refunds are unavailable until an approved provider can verify them.</p>

      {paid && !["DELIVERED", "CANCELLED", "REFUNDED"].includes(order.status) && (
        <form className="order-update-form" onSubmit={(event) => {
          const values = form(event);
          void action.run(() => post(`/api/seller/orders/${order.id}/tracking`, { trackingNumber: String(values.get("tracking") ?? "") }, "PATCH"), "Tracking saved.");
        }}>
          <input name="tracking" placeholder="Tracking number" aria-label="Tracking number" required maxLength={120} />
          <button className="table-action" type="submit" disabled={action.busy}>Save tracking</button>
        </form>
      )}

      {["PAYMENT_PENDING", "PAYMENT_CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH"].includes(order.status) && !paid && (
        <form className="order-update-form" onSubmit={(event) => {
          const values = form(event);
          void action.run(() => post(`/api/seller/orders/${order.id}/cancel`, { reason: String(values.get("reason") ?? "") }), "Order cancelled and stock released.");
        }}>
          <input name="reason" placeholder="Reason for cancelling" aria-label="Cancellation reason" required minLength={3} />
          <button className="table-action" type="submit" disabled={action.busy}>Cancel order</button>
        </form>
      )}

      {action.message && <p className="field-note" role="status">{action.message}</p>}

      <ol className="order-timeline">
        {order.events.map((event) => (
          <li key={event.id}><strong>{event.status.replaceAll("_", " ").toLowerCase()}</strong> {event.note ?? ""} <small>{new Date(event.createdAt).toLocaleString()}</small></li>
        ))}
      </ol>
    </div>
  );
}

export function OrderExportLink() {
  return <a className="table-action" href="/api/seller/exports/orders.csv">Export orders (CSV)</a>;
}

type CustomerProfileData = {
  fullName: string;
  email: string;
  phone: string | null;
  status: string;
  createdAt: string;
  lastPurchaseAt: string | null;
  totalSpentByCurrency: Record<string, number>;
  orders: Array<{ id: string; orderNumber: string; totalCents: number; currency: string; status: string; createdAt: string }>;
  purchaseHistory: Array<{ orderNumber: string; productName: string; variantLabel: string | null; quantity: number; unitPriceCents: number; currency: string; date: string }>;
  reviews: Array<{ id: string; rating: number; body: string; product: { name: string } }>;
  communications: Array<{ id: string; title: string; createdAt: string }>;
};

export function CustomerProfile({ customerId }: { customerId: string }) {
  const [customer, setCustomer] = useState<CustomerProfileData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    apiRequest<{ customer: CustomerProfileData }>(`/api/seller/customers/${customerId}`)
      .then((result) => active && setCustomer(result.customer))
      .catch((requestError) => active && setError(errorMessage(requestError)));
    return () => {
      active = false;
    };
  }, [customerId]);
  if (error) return <p className="form-message" role="alert">{error}</p>;
  if (!customer) return <p className="field-note">Loading profile…</p>;
  return (
    <div className="order-detail">
      <dl className="settings-list">
        <div><dt>Status</dt><dd>{customer.status.toLowerCase()}</dd></div>
        <div><dt>Phone</dt><dd>{customer.phone ?? "—"}</dd></div>
        <div><dt>Total spent</dt><dd>{Object.entries(customer.totalSpentByCurrency).map(([currency, cents]) => formatMoney(cents, currency)).join(" · ") || "—"}</dd></div>
        <div><dt>Last purchase</dt><dd>{customer.lastPurchaseAt ? new Date(customer.lastPurchaseAt).toLocaleDateString() : "—"}</dd></div>
      </dl>
      <h3>Purchase history</h3>
      {customer.purchaseHistory.length === 0 ? <p className="field-note">No paid purchases yet.</p> : (
        <ul className="order-timeline">
          {customer.purchaseHistory.map((line, index) => (
            <li key={`${line.orderNumber}-${index}`}>{line.quantity} × {line.productName}{line.variantLabel ? ` (${line.variantLabel})` : ""} at {formatMoney(line.unitPriceCents, line.currency)} <small>{line.orderNumber} · {new Date(line.date).toLocaleDateString()}</small></li>
          ))}
        </ul>
      )}
      <h3>Orders</h3>
      <ul className="order-timeline">
        {customer.orders.map((order) => <li key={order.id}>{order.orderNumber} · {order.status.replaceAll("_", " ").toLowerCase()} · {formatMoney(order.totalCents, order.currency)}</li>)}
        {customer.orders.length === 0 && <li>No orders.</li>}
      </ul>
      <h3>Reviews</h3>
      <ul className="order-timeline">
        {customer.reviews.map((review) => <li key={review.id}>{review.product.name} · {review.rating}/5 — {review.body}</li>)}
        {customer.reviews.length === 0 && <li>No reviews.</li>}
      </ul>
      <h3>Communication history</h3>
      <ul className="order-timeline">
        {customer.communications.map((item) => <li key={item.id}>{item.title} <small>{new Date(item.createdAt).toLocaleDateString()}</small></li>)}
        {customer.communications.length === 0 && <li>No messages sent.</li>}
      </ul>
    </div>
  );
}

export function ReviewReply({ reviewId, current, onChanged }: { reviewId: string; current: string | null; onChanged: () => void }) {
  const action = useAction(onChanged);
  return (
    <form className="order-update-form" onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      void action.run(() => post(`/api/seller/reviews/${reviewId}`, { sellerResponse: String(values.get("reply") ?? "") }, "PATCH"), "Reply saved.");
    }}>
      <input name="reply" defaultValue={current ?? ""} placeholder="Reply to this customer" aria-label="Reply to review" maxLength={2000} required />
      <button className="table-action" type="submit" disabled={action.busy}>{current ? "Update reply" : "Reply"}</button>
      {action.message && <span className="field-note" role="status">{action.message}</span>}
    </form>
  );
}

export function ProductMerchandising({ product, onChanged }: { product: { id: string; status: string; pinnedNewArrival?: boolean }; onChanged: () => void }) {
  const action = useAction(onChanged);
  if (product.status === "ARCHIVED") return null;
  const patch = (body: unknown, success: string) => void action.run(() => post(`/api/seller/products/${product.id}`, body, "PATCH"), success);
  return (
    <>
      <button className="table-action" type="button" disabled={action.busy} onClick={() => patch({ pinnedNewArrival: !product.pinnedNewArrival }, "Updated.")}>
        {product.pinnedNewArrival ? "Unpin" : "Pin to top"}
      </button>
      <button className="table-action" type="button" disabled={action.busy} onClick={() => patch({ status: product.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED" }, "Updated.")}>
        {product.status === "PUBLISHED" ? "Unpublish" : "Publish"}
      </button>
      {action.message && action.message !== "Updated." && <span className="field-note" role="alert">{action.message}</span>}
    </>
  );
}

type Alert = { variantId: string; productName: string; label: string; sku: string | null; available: number; threshold: number; level: string };
type Movement = { id: string; type: string; quantity: number; note: string | null; createdAt: string; variant: { label: string; product: { name: string } }; actor: { fullName: string } | null };

export function InventoryInsights({ revision }: { revision: number }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ alerts: Alert[] }>("/api/seller/inventory/alerts"),
      apiRequest<{ movements: Movement[] }>("/api/seller/inventory/movements"),
    ]).then(([a, m]) => {
      if (!active) return;
      setAlerts(a.alerts);
      setMovements(m.movements.slice(0, 25));
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [revision]);
  return (
    <div className="seller-columns seller-columns--categories">
      <section className="seller-panel">
        <h2>Stock alerts</h2>
        {alerts.length === 0 && <p className="store-empty-note">Nothing is low or out of stock.</p>}
        <div className="category-admin-list">
          {alerts.map((alert) => (
            <div key={alert.variantId}>
              <span><strong>{alert.productName} · {alert.label}</strong><small>{alert.sku ?? "No SKU"} · alert at {alert.threshold}</small></span>
              <span className="status-pill">{alert.level === "OUT_OF_STOCK" ? "out of stock" : `${alert.available} left`}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="seller-panel">
        <h2>Stock movement history</h2>
        {movements.length === 0 && <p className="store-empty-note">No stock movements yet.</p>}
        <div className="category-admin-list">
          {movements.map((movement) => (
            <div key={movement.id}>
              <span><strong>{movement.variant.product.name} · {movement.variant.label}</strong><small>{movement.type.replaceAll("_", " ").toLowerCase()}{movement.note ? ` — ${movement.note}` : ""} · {movement.actor?.fullName ?? "System"} · {new Date(movement.createdAt).toLocaleDateString()}</small></span>
              <span>{movement.quantity > 0 ? `+${movement.quantity}` : movement.quantity}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

type FinanceData = {
  overview: Record<string, Record<string, number>>;
  reports: { products: Array<{ product: string; currency: string; units: number; revenue: number }>; categories: Array<{ category: string; currency: string; units: number; revenue: number }> };
};

const financeLabels: Record<string, string> = {
  grossSales: "Gross sales", completedSales: "Completed (delivered) sales", pendingOrders: "Pending orders", pendingAmount: "Pending amount",
  cancelledOrders: "Cancelled orders", refundedOrders: "Refunded orders", refundedAmount: "Refunded amount", discounts: "Discounts",
  taxes: "Taxes", processingFees: "Processing fees", netProceeds: "Net proceeds", payoutsReceived: "Payouts received", payoutsOutstanding: "Payouts outstanding",
};
const countKeys = new Set(["pendingOrders", "cancelledOrders", "refundedOrders"]);
const reportNames = ["daily", "weekly", "monthly", "annual", "products", "categories", "orders", "payouts"] as const;

export function FinancePanel() {
  const [data, setData] = useState<FinanceData | null>(null);
  const [error, setError] = useState("");
  const [days, setDays] = useState(30);
  const from = new Date(Date.now() - days * 86_400_000).toISOString();
  const to = new Date().toISOString();
  useEffect(() => {
    let active = true;
    const start = new Date(Date.now() - days * 86_400_000).toISOString();
    apiRequest<FinanceData>(`/api/seller/finance?from=${encodeURIComponent(start)}&to=${encodeURIComponent(new Date().toISOString())}`)
      .then((result) => active && setData(result))
      .catch((requestError) => active && setError(errorMessage(requestError)));
    return () => {
      active = false;
    };
  }, [days]);
  const query = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  return (
    <section className="seller-panel seller-panel--wide">
      <div className="seller-panel__heading">
        <div><h2>Financial overview</h2><p>Amounts stay in the currency each order was paid in.</p></div>
        <select value={days} onChange={(event) => setDays(Number(event.target.value))} aria-label="Report period">
          <option value={1}>Today</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={365}>Last year</option>
        </select>
      </div>
      {error && <p className="form-message" role="alert">{error}</p>}
      {data && Object.keys(data.overview).length === 0 && <p className="store-empty-note">No orders in this period.</p>}
      {data && Object.entries(data.overview).map(([currency, values]) => (
        <dl className="settings-list" key={currency}>
          <div><dt>Currency</dt><dd>{currency}</dd></div>
          {Object.entries(values).map(([key, value]) => (
            <div key={key}><dt>{financeLabels[key] ?? key}</dt><dd>{countKeys.has(key) ? value : formatMoney(value, currency)}</dd></div>
          ))}
        </dl>
      ))}
      <div className="order-detail__actions">
        {reportNames.map((name) => (
          <a className="table-action" key={name} href={`/api/seller/exports/finance.csv?report=${name}&${query}`}>{name} CSV</a>
        ))}
        <a className="table-action" href={`/api/seller/exports/finance.pdf?${query}`} target="_blank" rel="noreferrer">PDF (print)</a>
      </div>
      {data && data.reports.categories.length > 0 && (
        <div className="category-admin-list">
          {data.reports.categories.map((row) => (
            <div key={`${row.category}-${row.currency}`}><span><strong>{row.category}</strong><small>{row.units} units</small></span><span>{formatMoney(row.revenue, row.currency)}</span></div>
          ))}
        </div>
      )}
    </section>
  );
}
