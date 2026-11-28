import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { StoreProduct } from "../../lib/api";
import { Frame } from "../../lib/media";
import { productPath } from "../../lib/router";
import { useStore } from "../../lib/store";
import { ArrowIcon, Price } from "./ui";
import VariantPicker, { firstAvailable, stockLevel } from "./VariantPicker";

/** Quick view: choose options and add to bag without leaving the collection. */
export default function QuickView({ product, onClose }: { product: StoreProduct; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { addToBag } = useStore();
  const [variantId, setVariantId] = useState(() => firstAvailable(product.variants));
  const [adding, setAdding] = useState(false);
  const variant = product.variants.find((item) => item.id === variantId);
  const stock = stockLevel(variant);
  const image = product.images[0];

  useEffect(() => {
    // No cleanup: unmounting removes the dialog, and calling close() here would fire
    // onClose during React's development double-mount.
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="quick-view"
      aria-label={`${product.name} quick view`}
      onClose={onClose}
      onClick={(event) => { if (event.target === dialog.current) dialog.current?.close(); }}
    >
      <button className="icon-button quick-view__close" type="button" aria-label="Close quick view" onClick={() => dialog.current?.close()}>
        <X size={18} aria-hidden="true" />
      </button>
      <div className="quick-view__grid" data-hour="noon">
        {image ? <Frame src={image.url} alt={image.alt} sizes="(max-width: 900px) 100vw, 480px" /> : <div className="frame" />}
        <div className="quick-view__body">
          <span className="meta muted">{product.category.name}</span>
          <h2>{product.name}</h2>
          <Price product={product} variant={variant} />
          <VariantPicker variants={product.variants} selectedId={variantId} onSelect={setVariantId} />
          <p className="stock-note" data-level={stock.level}>{stock.text}</p>
          <button
            className="btn btn--primary btn--block"
            type="button"
            disabled={!variant || stock.level === "out" || adding}
            onClick={async () => {
              if (!variant) return;
              setAdding(true);
              const ok = await addToBag(variant.id, { name: product.name, image: image?.url });
              setAdding(false);
              if (ok) dialog.current?.close();
            }}
          >
            {adding ? "Adding…" : "Add to bag"}
          </button>
          <a className="text-link" href={productPath(product.slug)} onClick={() => dialog.current?.close()}>
            Full details <ArrowIcon />
          </a>
        </div>
      </div>
    </dialog>
  );
}
