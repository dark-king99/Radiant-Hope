import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { apiRequest, errorMessage, formatMoney, type StoreProduct } from "../lib/api";

type Review = {
  rating: number;
  title: string | null;
  body: string;
  verifiedPurchase: boolean;
  createdAt: string;
  user: { fullName: string };
};

type DetailProduct = StoreProduct & { reviews: Review[]; lowStockThreshold: number };

export default function ProductPage({
  slug,
  onAdd,
}: {
  slug: string | null;
  onAdd: (variantId: string, productName: string) => Promise<void>;
}) {
  const [product, setProduct] = useState<DetailProduct | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [variantId, setVariantId] = useState("");
  const [imageIndex, setImageIndex] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!slug) {
      setError("Choose a product to view.");
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    setImageIndex(0);
    apiRequest<{ product: DetailProduct }>(`/api/products/${encodeURIComponent(slug)}`)
      .then((result) => {
        if (!active) return;
        setProduct(result.product);
        setVariantId(result.product.variants[0]?.id ?? "");
        document.title = `${result.product.name} | Radiant Hope Store`;
      })
      .catch((requestError) => active && setError(errorMessage(requestError)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <main id="main" className="shop-page shell mx-auto">
        <div className="loading-lines" role="status" aria-label="Loading product"><span /><span /><span /></div>
      </main>
    );
  }
  if (error || !product) {
    return (
      <main id="main" className="shop-page shell mx-auto">
        <a className="back-link" href="/?view=shop"><ArrowRight aria-hidden="true" className="back-link__icon" size={16} /> All products</a>
        <p className="form-message form-message--error" role="alert">{error || "Product not found."}</p>
      </main>
    );
  }

  const selected = product.variants.find((variant) => variant.id === variantId);
  const available = selected ? Math.max(0, selected.stockQuantity - selected.reservedQuantity) : 0;
  const price = selected?.priceCents ?? product.priceCents;
  const image = product.images[imageIndex] ?? product.images[0];
  const average = product.reviews.length
    ? product.reviews.reduce((sum, review) => sum + review.rating, 0) / product.reviews.length
    : null;

  return (
    <main id="main" className="shop-page shell mx-auto product-page">
      <a className="back-link" href={`/?view=shop&category=${encodeURIComponent(product.category.slug)}`}>
        <ArrowRight aria-hidden="true" className="back-link__icon" size={16} /> {product.category.name}
      </a>
      <div className="product-page__grid">
        <div className="product-page__gallery">
          {image && <img src={image.url} alt={image.alt} />}
          {product.images.length > 1 && (
            <div className="product-page__thumbs">
              {product.images.map((item, index) => (
                <button
                  type="button"
                  key={item.url}
                  aria-label={`Show image ${index + 1}`}
                  aria-current={index === imageIndex ? "true" : undefined}
                  onClick={() => setImageIndex(index)}
                >
                  <img src={item.url} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="product-page__info">
          <p className="product-item__category">{product.category.name}</p>
          <h1>{product.name}</h1>
          <p className="product-item__price">{formatMoney(price, product.currency)}</p>
          {average !== null && <p className="product-page__rating">{average.toFixed(1)} out of 5 · {product.reviews.length} review{product.reviews.length === 1 ? "" : "s"}</p>}
          <p>{product.description}</p>
          {product.variants.length > 1 && (
            <label className="product-option">
              <span>Option</span>
              <select value={variantId} onChange={(event) => setVariantId(event.target.value)}>
                {product.variants.map((variant) => (
                  <option key={variant.id} value={variant.id} disabled={variant.stockQuantity <= variant.reservedQuantity}>
                    {variant.label}{variant.stockQuantity <= variant.reservedQuantity ? " · out of stock" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            className="btn btn--primary product-add"
            type="button"
            disabled={!selected || available < 1 || saving}
            onClick={async () => {
              if (!selected) return;
              setSaving(true);
              await onAdd(selected.id, product.name);
              setSaving(false);
            }}
          >
            {saving ? "Adding…" : available < 1 ? "Out of stock" : "Add to bag"}
          </button>
          {available > 0 && available <= product.lowStockThreshold && (
            <p className="field-note">Only {available} left.</p>
          )}
        </div>
      </div>
      <section className="product-page__reviews" aria-labelledby="reviews-title">
        <h2 id="reviews-title">Reviews</h2>
        {product.reviews.length ? (
          product.reviews.map((review) => (
            <article key={`${review.user.fullName}-${review.createdAt}`}>
              <p><strong>{review.title || `${review.rating} out of 5`}</strong> · {review.rating}/5{review.verifiedPurchase ? " · Verified purchase" : ""}</p>
              <p>{review.body}</p>
              <small>{review.user.fullName}</small>
            </article>
          ))
        ) : (
          <p className="store-empty-note">No reviews yet.</p>
        )}
      </section>
    </main>
  );
}
