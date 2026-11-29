import { useCallback, useEffect, useState } from "react";
import { apiRequest, errorMessage } from "../lib/api";

type Status = {
  storefront: { configured: boolean; problem: string | null };
  admin: { configured: boolean; problem: string | null; shop: string | null; auth: string | null; publicUrl: string | null; webhooksSigned: boolean };
  checkout: { provider: string; available: boolean; requirements: string[] };
  products: { total: number; synced: number; failed: number; pending: number };
  failures: Array<{ id: string; name: string; shopifySyncError: string }>;
  webhookUrl: string | null;
};

function Check({ ok, label, detail }: { ok: boolean; label: string; detail?: string | null }) {
  return (
    <li style={{ display: "grid", gridTemplateColumns: "22px 1fr", gap: 8, alignItems: "start" }}>
      <span aria-hidden="true" style={{ color: ok ? "var(--forest)" : "#8a3b2e", fontWeight: 600 }}>{ok ? "✓" : "!"}</span>
      <span>
        <strong style={{ fontWeight: 500 }}>{label}</strong>
        {detail && <span className="field-note" style={{ display: "block" }}>{detail}</span>}
      </span>
    </li>
  );
}

/** Seller view of the Shopify connection: catalogue sync, checkout readiness and webhooks. */
export default function ShopifyPanel({ isOwner }: { isOwner: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    apiRequest<Status>("/api/seller/shopify").then(setStatus).catch((error) => setMessage({ tone: "error", text: errorMessage(error) }));
  }, []);
  useEffect(load, [load]);

  async function run(action: string, url: string, describe: (result: never) => string) {
    setBusy(action);
    setMessage(null);
    try {
      const result = await apiRequest<never>(url, { method: "POST", body: "{}" });
      setMessage({ tone: "success", text: describe(result) });
    } catch (error) {
      setMessage({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusy("");
      load();
    }
  }

  if (!status) return <div className="loading-lines" role="status" aria-label="Loading Shopify status"><span /><span /></div>;
  const { products } = status;
  return (
    <div className="seller-columns">
      <section className="seller-panel">
        <h2>Connection</h2>
        <p className="panel-intro">
          Products you manage here are copied to Shopify, shoppers pay on Shopify's checkout (Shopify Payments), and paid orders
          come back here automatically.
        </p>
        <ul style={{ display: "grid", gap: 12, listStyle: "none", padding: 0, margin: "0 0 20px" }}>
          <Check ok={status.storefront.configured} label="Storefront API (checkout carts)" detail={status.storefront.problem} />
          <Check ok={status.admin.configured} label={`Admin API (product sync)${status.admin.shop ? ` — ${status.admin.shop}` : ""}`} detail={status.admin.problem ?? status.admin.auth} />
          <Check ok={status.checkout.available && status.checkout.provider === "shopify"} label="Shopify checkout switched on" detail={status.checkout.provider !== "shopify" ? "Set PAYMENT_PROVIDER=shopify on the server." : status.checkout.requirements.join(" ") || null} />
          <Check ok={Boolean(status.admin.publicUrl)} label="Public address (photos and webhooks)" detail={status.admin.publicUrl ?? "Set PUBLIC_URL to the site's address, e.g. https://radiant-hope.up.railway.app"} />
          <Check ok={status.admin.webhooksSigned} label="Webhook signing secret" detail={status.admin.webhooksSigned ? null : "Comes from SHOPIFY_CLIENT_SECRET (or SHOPIFY_WEBHOOK_SECRET)."} />
        </ul>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button className="btn btn--secondary" type="button" disabled={Boolean(busy) || !status.admin.configured}
            onClick={() => void run("test", "/api/seller/shopify/test", (result: { shop: string; currency: string; publications: string[] }) => `Connected to ${result.shop} (${result.currency}); publishing to ${result.publications.length} Headless channel${result.publications.length === 1 ? "" : "s"}.`)}>
            {busy === "test" ? "Testing…" : "Test connection"}
          </button>
          {isOwner && (
            <button className="btn btn--secondary" type="button" disabled={Boolean(busy) || !status.admin.configured || !status.admin.publicUrl}
              onClick={() => void run("webhooks", "/api/seller/shopify/webhooks", (result: { webhooks: Array<{ topic: string; status: string; message?: string }> }) => result.webhooks.map((hook) => `${hook.topic}: ${hook.status}${hook.message ? ` (${hook.message})` : ""}`).join(" · "))}>
              {busy === "webhooks" ? "Registering…" : "Register order webhooks"}
            </button>
          )}
        </div>
        {status.webhookUrl && <p className="field-note" style={{ marginTop: 12 }}>Webhook address: {status.webhookUrl}</p>}
      </section>
      <section className="seller-panel">
        <h2>Catalogue sync</h2>
        <p className="panel-intro">Every change you save is sent to Shopify within a few seconds. Demo products are never sent.</p>
        <div className="seller-metrics" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))", marginBottom: 18 }}>
          <div className="seller-metric"><span>In Shopify</span><strong>{products.synced}</strong></div>
          <div className="seller-metric"><span>Not yet sent</span><strong>{products.pending}</strong></div>
          <div className="seller-metric"><span>Need attention</span><strong>{products.failed}</strong></div>
        </div>
        <button className="btn btn--primary" type="button" disabled={Boolean(busy) || !status.admin.configured}
          onClick={() => void run("sync", "/api/seller/shopify/sync", (result: { synced: number; failed: number }) => `${result.synced} product${result.synced === 1 ? "" : "s"} sent to Shopify${result.failed ? `, ${result.failed} need attention` : ""}.`)}>
          {busy === "sync" ? "Sending to Shopify…" : "Sync all products now"}
        </button>
        {message && <p className={`form-message form-message--${message.tone}`} role="status" style={{ marginTop: 14 }}>{message.text}</p>}
        {status.failures.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <h3 style={{ fontSize: 15, marginBottom: 8 }}>Needs attention</h3>
            <ul style={{ display: "grid", gap: 10, padding: 0, margin: 0, listStyle: "none", fontSize: 14 }}>
              {status.failures.map((failure) => (
                <li key={failure.id}>
                  <strong style={{ fontWeight: 500 }}>{failure.name}</strong>
                  <span className="field-note" style={{ display: "block" }}>{failure.shopifySyncError}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="field-note" style={{ marginTop: 18 }}>
          Cancel or refund Shopify-paid orders in Shopify admin — the change is copied here automatically.
        </p>
      </section>
    </div>
  );
}
