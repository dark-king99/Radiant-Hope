import { useCallback, useEffect, useState } from "react";
import { apiRequest, errorMessage, publishedLabel, type SpotlightSource } from "../lib/api";
import { Frame } from "../lib/media";
import { categoryPath, productPath } from "../lib/router";
import { experienceFor } from "../data/experiences";
import { SourceBadge } from "./store/ui";

type Summary = { id: string; name: string; slug: string; publishedAt: string | null; image: { url: string; alt: string } | null; category: { name: string; slug: string } };
type Scope = {
  scope: string;
  label: string;
  slug: string | null;
  current: null | { source: SpotlightSource; headline: string | null; overrideId: string | null; endsAt: string | null; product: Summary };
  automatic: Summary | null;
  overrides: Array<{ id: string; kind: "PINNED" | "PROMOTION"; headline: string | null; startsAt: string | null; endsAt: string | null; inEffect: boolean; product: { id: string; name: string; status: string } }>;
};

const why: Record<SpotlightSource, string> = {
  AUTOMATIC: "Chosen automatically: the newest published product.",
  PINNED: "Pinned by the store. Stays until you restore automatic selection.",
  PROMOTION: "A time-boxed campaign. Automatic selection returns when it ends.",
};

/** Seller view of every page's hero spotlight, with pin / campaign / restore controls and a live preview. */
export default function MerchandisingPanel() {
  const [scopes, setScopes] = useState<Scope[] | null>(null);
  const [editing, setEditing] = useState<Scope | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    apiRequest<{ scopes: Scope[] }>("/api/seller/merchandising")
      .then((result) => setScopes(result.scopes))
      .catch((error) => setMessage({ tone: "error", text: errorMessage(error) }));
  }, []);
  useEffect(load, [load]);

  async function restore(scope: Scope, kind?: "PINNED" | "PROMOTION") {
    setBusy(true);
    try {
      await apiRequest("/api/seller/merchandising/restore-automatic", { method: "POST", body: JSON.stringify({ scope: scope.scope, kind }) });
      setMessage({ tone: "ok", text: `${scope.label} is back on automatic: the newest published product leads.` });
      load();
    } catch (error) {
      setMessage({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="merch">
      <div className="merch__legend">
        <SourceBadge source="AUTOMATIC" /> newest published product
        <SourceBadge source="PINNED" /> your pin
        <SourceBadge source="PROMOTION" /> a campaign with an end date
      </div>
      {message && <p className={`form-message form-message--${message.tone === "ok" ? "success" : "error"}`} role="status">{message.text}</p>}
      {!scopes ? (
        <div className="loading-lines" role="status" aria-label="Loading spotlights"><span /><span /></div>
      ) : (
        <div className="merch__grid">
          {scopes.map((scope) => {
            const current = scope.current;
            const pending = scope.overrides.filter((override) => !override.inEffect);
            return (
              <article className="merch-card" key={scope.scope} data-selected={editing?.scope === scope.scope}>
                <div className="merch-card__head">
                  <h3>{scope.label}</h3>
                  {current && <SourceBadge source={current.source} />}
                </div>
                {current ? (
                  <div className="merch-card__product">
                    {current.product.image ? <Frame src={current.product.image.url} alt="" sizes="72px" /> : <div className="frame" />}
                    <div>
                      <a href={productPath(current.product.slug)} target="_blank" rel="noreferrer"><strong>{current.product.name}</strong></a>
                      <p className="merch-card__why">
                        {why[current.source]}
                        {current.source === "PROMOTION" && current.endsAt && ` Ends ${new Date(current.endsAt).toLocaleString()}.`}
                        {current.source !== "AUTOMATIC" && scope.automatic && scope.automatic.id !== current.product.id && ` Automatic would show: ${scope.automatic.name}.`}
                        {current.source === "AUTOMATIC" && ` ${publishedLabel(current.product.publishedAt) ?? ""}.`}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="merch-card__why">No published product with a photo yet. Publish one and it will lead this page automatically.</p>
                )}
                {pending.length > 0 && (
                  <div className="merch-history">
                    {pending.map((override) => (
                      <span key={override.id}>
                        Scheduled {override.kind === "PROMOTION" ? "campaign" : "pin"}: {override.product.name}
                        {override.product.status !== "PUBLISHED" ? " (product not published — skipped)" : override.startsAt ? ` from ${new Date(override.startsAt).toLocaleString()}` : ""}
                      </span>
                    ))}
                  </div>
                )}
                <div className="merch-card__actions">
                  <button className="btn btn--small" type="button" onClick={() => setEditing(scope)}>Pin or run a campaign</button>
                  {(current?.source !== "AUTOMATIC" || scope.overrides.length > 0) && (
                    <button className="btn btn--small btn--quiet" type="button" disabled={busy} onClick={() => void restore(scope)}>Restore automatic</button>
                  )}
                  {scope.slug && <a className="btn btn--small btn--quiet" href={categoryPath(scope.slug)} target="_blank" rel="noreferrer">View page</a>}
                  {!scope.slug && <a className="btn btn--small btn--quiet" href="/" target="_blank" rel="noreferrer">View page</a>}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {editing && (
        <OverrideEditor
          scope={editing}
          onCancel={() => setEditing(null)}
          onSaved={(text) => { setEditing(null); setMessage({ tone: "ok", text }); load(); }}
        />
      )}
    </div>
  );
}

function OverrideEditor({ scope, onCancel, onSaved }: { scope: Scope; onCancel: () => void; onSaved: (message: string) => void }) {
  const [candidates, setCandidates] = useState<Summary[] | null>(null);
  const [productId, setProductId] = useState(scope.current?.product.id ?? "");
  const [kind, setKind] = useState<"PINNED" | "PROMOTION">("PINNED");
  const [headline, setHeadline] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest<{ products: Summary[] }>(`/api/seller/merchandising/${encodeURIComponent(scope.scope)}/candidates`)
      .then((result) => setCandidates(result.products))
      .catch((requestError) => setError(errorMessage(requestError)));
  }, [scope.scope]);

  const chosen = candidates?.find((candidate) => candidate.id === productId);
  const experience = experienceFor(scope.slug ?? "home");
  const hour = scope.slug ? experience.hour : "dawn";
  const [lineOne, lineTwo] = scope.slug ? experience.headline : ["Every new day", "begins with something beautiful."];

  async function publish() {
    if (!productId) { setError("Choose a product."); return; }
    setSaving(true);
    setError("");
    try {
      await apiRequest("/api/seller/merchandising/overrides", {
        method: "POST",
        body: JSON.stringify({
          scope: scope.scope,
          productId,
          kind,
          ...(headline.trim() ? { headline: headline.trim() } : {}),
          ...(kind === "PROMOTION" && startsAt ? { startsAt: new Date(startsAt).toISOString() } : {}),
          ...(kind === "PROMOTION" && endsAt ? { endsAt: new Date(endsAt).toISOString() } : {}),
        }),
      });
      onSaved(`${chosen?.name ?? "Product"} now leads ${scope.label}${kind === "PROMOTION" ? " for the campaign" : ""}.`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="merch-editor" aria-labelledby="merch-editor-title">
      <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
        <h3 id="merch-editor-title">Spotlight for {scope.label}</h3>
        <fieldset className="work-form" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-note" style={{ marginBottom: 8 }}>Type</legend>
          <label className="check-row"><input type="radio" name="kind" checked={kind === "PINNED"} onChange={() => setKind("PINNED")} /> Featured — stays until you restore automatic</label>
          <label className="check-row"><input type="radio" name="kind" checked={kind === "PROMOTION"} onChange={() => setKind("PROMOTION")} /> Campaign — runs between two dates, then hands back</label>
        </fieldset>
        <div className="work-form work-form--compact">
          <label>Campaign line <span className="field-note">Optional, shown above the product name</span><input value={headline} maxLength={140} onChange={(event) => setHeadline(event.target.value)} placeholder="e.g. The weekend edit" /></label>
          {kind === "PROMOTION" && (
            <div className="form-row">
              <label>Starts <span className="field-note">Optional</span><input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
              <label>Ends<input type="datetime-local" required value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label>
            </div>
          )}
        </div>
        <p className="field-note">Only published products with a photo{scope.slug ? ` in ${scope.label}` : ""} can be chosen.</p>
        {candidates === null ? (
          <div className="loading-lines" role="status" aria-label="Loading products"><span /><span /></div>
        ) : candidates.length ? (
          <div className="merch-candidates" role="group" aria-label="Choose a product">
            {candidates.map((candidate) => (
              <button key={candidate.id} type="button" className="merch-candidate" aria-pressed={candidate.id === productId} onClick={() => setProductId(candidate.id)}>
                {candidate.image ? <Frame src={candidate.image.url} alt="" sizes="120px" /> : <div className="frame" />}
                <span>{candidate.name}</span>
                <small>{publishedLabel(candidate.publishedAt)}</small>
              </button>
            ))}
          </div>
        ) : (
          <p className="field-note">No eligible products yet.</p>
        )}
      </div>
      <div className="merch-preview">
        <p className="field-note">Preview — how the hero will read before you publish</p>
        <div className="merch-preview__stage" data-hour={hour}>
          <div style={{ display: "grid", gap: 10 }}>
            {chosen && <SourceBadge source={kind === "PINNED" ? "PINNED" : "PROMOTION"} />}
            <p className="display">{lineOne} <em>{lineTwo}</em></p>
            {headline && <p style={{ color: "var(--t-accent)", fontStyle: "italic" }}>{headline}</p>}
            <strong>{chosen?.name ?? "Choose a product"}</strong>
          </div>
          {chosen?.image ? <Frame src={chosen.image.url} alt="" sizes="240px" /> : <div className="frame" />}
        </div>
        {error && <p className="form-message form-message--error" role="alert">{error}</p>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn btn--primary" type="button" disabled={saving || !productId} onClick={() => void publish()}>{saving ? "Publishing…" : "Publish to storefront"}</button>
          <button className="btn btn--quiet" type="button" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </section>
  );
}
