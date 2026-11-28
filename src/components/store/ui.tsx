import { formatMoney, type SpotlightSource, type StoreProduct, type ProductVariant } from "../../lib/api";

export const sourceLabel: Record<SpotlightSource, string> = {
  AUTOMATIC: "Latest arrival",
  PINNED: "Featured by the store",
  PROMOTION: "Limited campaign",
};

export function SourceBadge({ source }: { source: SpotlightSource }) {
  return <span className="source-badge" data-source={source}>{sourceLabel[source]}</span>;
}

export function Price({ product, variant }: { product: StoreProduct; variant?: ProductVariant | null }) {
  const cents = variant?.priceCents ?? product.priceCents;
  const compare = product.compareAtCents && product.compareAtCents > cents ? product.compareAtCents : null;
  return (
    <span className="price">
      {formatMoney(cents, product.currency)}
      {compare && <s aria-label={`was ${formatMoney(compare, product.currency)}`}>{formatMoney(compare, product.currency)}</s>}
    </span>
  );
}

export function Stars({ average, count }: { average: number; count: number }) {
  const full = Math.round(average);
  return (
    <span className="stars" aria-label={`${average.toFixed(1)} out of 5 from ${count} review${count === 1 ? "" : "s"}`}>
      {"★".repeat(full)}{"☆".repeat(5 - full)} <span className="muted">({count})</span>
    </span>
  );
}

/** Splits a two-part headline into rising lines for the sunrise entrance. */
export function RisingLines({ lines, accentFrom = 1 }: { lines: string[]; accentFrom?: number }) {
  return (
    <>
      {lines.map((line, index) => (
        <span className="sunrise__line" key={line} style={{ "--i": index } as React.CSSProperties}>
          <span>{index >= accentFrom ? <em>{line}</em> : line}</span>
          {index < lines.length - 1 ? " " : null}
        </span>
      ))}
    </>
  );
}

/** Options summary for a card: "5 sizes · 2 colours". */
export function optionSummary(product: StoreProduct): string | null {
  const keys = new Map<string, Set<string>>();
  for (const variant of product.variants) {
    for (const [key, value] of Object.entries(variant.options ?? {})) {
      if (!keys.has(key)) keys.set(key, new Set());
      keys.get(key)!.add(value);
    }
  }
  const parts = [...keys.entries()]
    .filter(([, values]) => values.size > 1)
    .map(([key, values]) => `${values.size} ${key === "size" ? "sizes" : key === "color" || key === "colour" ? "colours" : key === "scent" ? "scents" : `${key}s`}`);
  return parts.length ? parts.join(" · ") : null;
}

export function ArrowIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
