import { useState } from "react";
import { Heart, Plus } from "lucide-react";
import { isInStock, isNew, productUrl, prefetch, rememberProduct, type StoreProduct } from "../../lib/api";
import { Picture } from "../../lib/media";
import { productPath } from "../../lib/router";
import { useStore } from "../../lib/store";
import QuickView from "./QuickView";
import { optionSummary, Price, Stars } from "./ui";

type Props = {
  product: StoreProduct;
  sizes?: string;
  priority?: boolean;
  showCategory?: boolean;
};

export default function ProductCard({ product, sizes = "(max-width: 640px) 50vw, (max-width: 1100px) 33vw, 25vw", priority, showCategory = true }: Props) {
  const { addToBag, wishlist, toggleWishlist, user } = useStore();
  const [quickOpen, setQuickOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const image = product.images[0];
  const inStock = isInStock(product);
  const onSale = Boolean(product.compareAtCents && product.compareAtCents > product.priceCents);
  const options = optionSummary(product);
  const singleVariant = product.variants.length === 1 ? product.variants[0] : null;
  const saved = wishlist.has(product.id);
  const second = product.images[1];
  rememberProduct(product);

  async function quickAdd() {
    if (singleVariant) {
      setAdding(true);
      await addToBag(singleVariant.id, { name: product.name, image: image?.url });
      setAdding(false);
    } else {
      setQuickOpen(true);
    }
  }

  return (
    <article className="product-card zoom-host" data-reveal data-vt data-cursor="View" onPointerEnter={() => prefetch(productUrl(product.slug))}>
      <div style={{ position: "relative" }}>
        {image ? (
          <div className="frame frame--zoom product-card__media" data-lens="" data-cursor="View" data-vt-media data-has-second={second ? "true" : undefined}>
            <Picture src={image.url} alt={image.alt} sizes={sizes} priority={priority} />
            {second && <div className="product-card__second" aria-hidden="true"><Picture src={second.url} alt="" sizes={sizes} /></div>}
          </div>
        ) : (
          <div className="frame product-card__media" aria-hidden="true" />
        )}
        <div className="product-card__badges">
          {isNew(product.publishedAt) && <span className="tag">New</span>}
          {onSale && <span className="tag tag--sale">Offer</span>}
          {!inStock && <span className="tag tag--muted">Sold out</span>}
        </div>
        {user?.role === "CUSTOMER" && (
          <button
            type="button"
            className="icon-button"
            style={{ position: "absolute", top: 8, right: 8, zIndex: 3, background: "var(--paper)", color: "var(--ink)" }}
            aria-pressed={saved}
            aria-label={saved ? `Remove ${product.name} from saved items` : `Save ${product.name}`}
            onClick={() => void toggleWishlist(product.id, product.name)}
          >
            <Heart size={17} aria-hidden="true" fill={saved ? "currentColor" : "none"} />
          </button>
        )}
        {inStock && (
          <div className="product-card__quick">
            <button className="btn btn--small" type="button" disabled={adding} onClick={() => void quickAdd()} aria-label={singleVariant ? `Add ${product.name} to bag` : `Choose options for ${product.name}`}>
              <Plus size={16} aria-hidden="true" />
              <span>{adding ? "Adding…" : singleVariant ? "Add to bag" : "Quick view"}</span>
            </button>
          </div>
        )}
      </div>
      <div className="product-card__meta">
        {showCategory ? <span className="meta">{product.category.name}</span> : <span />}
        <Price product={product} />
      </div>
      <h3><a href={productPath(product.slug)}>{product.name}</a></h3>
      {(options || product.rating) && (
        <p className="product-card__sub">
          {options && <span>{options}</span>}
          {product.rating && product.rating.count > 0 && <Stars average={product.rating.average} count={product.rating.count} />}
        </p>
      )}
      {quickOpen && <QuickView product={product} onClose={() => setQuickOpen(false)} />}
    </article>
  );
}
