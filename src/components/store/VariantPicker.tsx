import { useId, useMemo } from "react";
import type { ProductVariant } from "../../lib/api";

const available = (variant: ProductVariant) => variant.stockQuantity - variant.reservedQuantity > 0;
const label = (key: string) => (key === "color" ? "Colour" : key.charAt(0).toUpperCase() + key.slice(1));

/**
 * Turns a product's variants into option groups (size, colour, scent…). Variants
 * without structured options fall back to one "Option" group of variant labels.
 * Choices that cannot be bought with the other current selections are disabled.
 */
export function useVariantGroups(variants: ProductVariant[]) {
  return useMemo(() => {
    const keys: string[] = [];
    for (const variant of variants) for (const key of Object.keys(variant.options ?? {})) if (!keys.includes(key)) keys.push(key);
    const structured = keys.length > 0 && variants.every((variant) => keys.every((key) => variant.options?.[key]));
    return { keys: structured ? keys : [], structured };
  }, [variants]);
}

export default function VariantPicker({
  variants,
  selectedId,
  onSelect,
}: {
  variants: ProductVariant[];
  selectedId: string;
  onSelect: (variantId: string) => void;
}) {
  const id = useId();
  const { keys, structured } = useVariantGroups(variants);
  const selected = variants.find((variant) => variant.id === selectedId) ?? variants[0];
  if (variants.length <= 1) return null;

  if (!structured) {
    return (
      <fieldset className="option-group">
        <legend className="meta">Option</legend>
        <div className="option-group__choices">
          {variants.map((variant) => (
            <label className="option-chip" key={variant.id}>
              <input type="radio" name={`${id}-variant`} checked={variant.id === selected?.id} disabled={!available(variant)} onChange={() => onSelect(variant.id)} />
              <span>{variant.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  function choose(key: string, value: string) {
    const wanted = { ...(selected?.options ?? {}), [key]: value };
    const exact = variants.find((variant) => keys.every((k) => variant.options?.[k] === wanted[k]));
    const fallback = variants.find((variant) => variant.options?.[key] === value && available(variant)) ?? variants.find((variant) => variant.options?.[key] === value);
    const next = exact && (available(exact) || !fallback) ? exact : fallback;
    if (next) onSelect(next.id);
  }

  return (
    <>
      {keys.map((key) => {
        const values = [...new Set(variants.map((variant) => variant.options![key]))];
        if (values.length < 2) {
          return (
            <p key={key} className="muted" style={{ fontSize: 14 }}>
              {label(key)}: <strong style={{ color: "var(--t-ink)", fontWeight: 500 }}>{values[0]}</strong>
            </p>
          );
        }
        return (
          <fieldset className="option-group" key={key}>
            <legend className="meta">
              {label(key)}: <span style={{ textTransform: "none", letterSpacing: 0 }}>{selected?.options?.[key]}</span>
            </legend>
            <div className="option-group__choices">
              {values.map((value) => {
                const purchasable = variants.some(
                  (variant) =>
                    variant.options?.[key] === value &&
                    available(variant) &&
                    keys.every((other) => other === key || variant.options?.[other] === selected?.options?.[other]),
                );
                return (
                  <label className="option-chip" key={value}>
                    <input
                      type="radio"
                      name={`${id}-${key}`}
                      checked={selected?.options?.[key] === value}
                      disabled={!purchasable}
                      onChange={() => choose(key, value)}
                    />
                    <span>{value}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </>
  );
}

export function firstAvailable(variants: ProductVariant[]): string {
  return (variants.find(available) ?? variants[0])?.id ?? "";
}

export function stockLevel(variant: ProductVariant | undefined): { level: "out" | "low" | "ok"; text: string } {
  const count = variant ? Math.max(0, variant.stockQuantity - variant.reservedQuantity) : 0;
  if (count < 1) return { level: "out", text: "Sold out in this option" };
  if (count <= 3) return { level: "low", text: `Only ${count} left` };
  return { level: "ok", text: "In stock" };
}
