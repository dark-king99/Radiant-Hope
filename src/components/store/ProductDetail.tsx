import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { errorMessage, fetchCached, peek, productPreview, productUrl, publishedLabel, type ProductReview, type StoreProduct } from "../../lib/api";
import Slideshow from "./Slideshow";
import { Picture } from "../../lib/media";
import { categoryPath } from "../../lib/router";
import { useStore } from "../../lib/store";
import { experienceFor } from "../../data/experiences";
import ProductCard from "./ProductCard";
import { Price, Stars } from "./ui";
import VariantPicker, { firstAvailable, stockLevel } from "./VariantPicker";

type Detail = StoreProduct & { reviews: ProductReview[] };

export default function ProductDetail({ slug }: { slug: string }) {
  const { addToBag, wishlist, toggleWishlist } = useStore();
  // Opens on what the previous page already knew (cached detail, or the card's preview),
  // so the photograph can fly straight into place; full details refresh underneath.
  const cached = peek<{ product: Detail; related: StoreProduct[] }>(productUrl(slug));
  const preview = productPreview(slug);
  const [product, setProduct] = useState<Detail | null>(() => cached?.product ?? (preview ? { ...preview, reviews: [] } : null));
  const [related, setRelated] = useState<StoreProduct[]>(() => cached?.related ?? []);
  const [error, setError] = useState("");
  const [variantId, setVariantId] = useState(() => (product ? firstAvailable(product.variants) : ""));
  const [imageIndex, setImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let active = true;
    setError("");
    fetchCached<{ product: Detail; related: StoreProduct[] }>(productUrl(slug))
      .then((result) => {
        if (!active) return;
        setProduct(result.product);
        setRelated(result.related);
        setVariantId((current) => (result.product.variants.some((variant) => variant.id === current) ? current : firstAvailable(result.product.variants)));
        document.title = `${result.product.name} | Radiant Hope Store`;
      })
      .catch((requestError) => active && setError(errorMessage(requestError)));
    return () => { active = false; };
  }, [slug]);

  if (error) {
    return (
      <main id="main" className="page" data-hour="noon">
        <div className="shell empty-state">
          <h1 className="page-title">This piece is no longer here.</h1>
          <p>{error} It may have been sold out or retired from the collection.</p>
          <a className="btn btn--primary" href="/shop">Browse all products</a>
        </div>
      </main>
    );
  }
  if (!product) {
    return (
      <main id="main" className="pdp" data-hour="noon">
        <div className="shell pdp__grid" aria-busy="true" aria-label="Loading product">
          <div className="skeleton skeleton--card" />
          <div style={{ display: "grid", gap: 16 }}><div className="skeleton" style={{ height: 80 }} /><div className="skeleton" style={{ height: 240 }} /></div>
        </div>
      </main>
    );
  }

  const top = product.category.parent ?? product.category;
  const experience = experienceFor(top.slug);
  const variant = product.variants.find((item) => item.id === variantId);
  const stock = stockLevel(variant);
  const maxQuantity = variant ? Math.max(1, variant.stockQuantity - variant.reservedQuantity) : 1;
  const specs = Object.entries(product.specifications ?? {}).filter(([, value]) => typeof value === "string" && value.trim());
  const saved = wishlist.has(product.id);

  return (
    <main id="main" className="pdp" data-hour={experience.hour === "dawn" || experience.hour === "evening" ? "noon" : experience.hour}>
      <div className="shell">
        <nav className="crumbs" aria-label="Breadcrumb">
          <a href="/">Home</a><span aria-hidden="true">/</span>
          <a href={categoryPath(top.slug)}>{top.name}</a>
          {product.category.parent && (<><span aria-hidden="true">/</span><a href={`${categoryPath(top.slug)}?sub=${product.category.slug}#collection`}>{product.category.name}</a></>)}
        </nav>
        <div className="pdp__grid">
          <div className="gallery">
            {product.images.length > 1 && (
              <div className="gallery__thumbs" role="group" aria-label="Product images">
                {product.images.map((item, index) => (
                  <button type="button" key={`${item.url}-${index}`} aria-label={`Show image ${index + 1} of ${product.images.length}`} aria-current={index === imageIndex ? "true" : undefined} onClick={() => setImageIndex(index)}>
                    <Picture src={item.url} alt="" sizes="76px" />
                  </button>
                ))}
              </div>
            )}
            <div className="gallery__main" style={{ gridColumn: product.images.length > 1 ? undefined : "1 / -1" }} data-vt-target>
              <Slideshow
                slides={product.images.map((item) => ({ src: item.url, alt: item.alt }))}
                label={`${product.name} photographs`}
                sizes="(max-width: 900px) 100vw, 55vw"
                priority
                index={imageIndex}
                onIndexChange={setImageIndex}
                holdOnInteract
                hoverAdvance={false}
                controls={product.images.length > 1 ? "full" : "none"}
                cursor={product.images.length > 1 ? "Look closer" : undefined}
                style={{ height: "100%" }}
              />
            </div>
          </div>

          <div className="pdp__info">
            <span className="meta muted">{product.brand ? `${product.brand} · ` : ""}{publishedLabel(product.publishedAt)}</span>
            <h1>{product.name}</h1>
            <p className="pdp__price"><Price product={product} variant={variant} /></p>
            {product.rating && product.rating.count > 0 && <a href="#reviews" style={{ textDecoration: "none" }}><Stars average={product.rating.average} count={product.rating.count} /></a>}
            <p className="pdp__desc">{product.description}</p>
            <VariantPicker variants={product.variants} selectedId={variantId} onSelect={(id) => { setVariantId(id); setQuantity(1); }} />
            <p className="stock-note" data-level={stock.level} aria-live="polite">{stock.text}</p>
            <div className="pdp__buy">
              <label className="field-inline" style={{ minHeight: 48 }}>
                <span className="muted">Qty</span>
                <select value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} disabled={stock.level === "out"}>
                  {Array.from({ length: Math.min(maxQuantity, 10) }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <button
                className="btn btn--primary"
                type="button"
                style={{ ["--t-action" as string]: "var(--forest)", ["--t-action-ink" as string]: "var(--paper)" }}
                disabled={!variant || stock.level === "out" || adding}
                onClick={async () => {
                  if (!variant) return;
                  setAdding(true);
                  await addToBag(variant.id, { name: product.name, image: product.images[0]?.url }, quantity);
                  setAdding(false);
                }}
              >
                {adding ? "Adding…" : stock.level === "out" ? "Sold out" : "Add to bag"}
              </button>
              <button className="btn btn--ghost" type="button" aria-pressed={saved} onClick={() => void toggleWishlist(product.id, product.name)}>
                <Heart size={16} aria-hidden="true" fill={saved ? "currentColor" : "none"} /> {saved ? "Saved" : "Save"}
              </button>
            </div>

            <div className="details">
              {specs.length > 0 && (
                <details open>
                  <summary>{experience.detailLabel}</summary>
                  <dl>{specs.map(([key, value]) => (<div key={key} style={{ display: "contents" }}><dt>{key}</dt><dd>{value}</dd></div>))}</dl>
                </details>
              )}
              <details>
                <summary>Delivery & returns</summary>
                <p className="details__body">Delivery options are confirmed at checkout. See our <a href="/policies/shipping">shipping</a> and <a href="/policies/returns">returns</a> policies.</p>
              </details>
              <details id="reviews" open={product.reviews.length > 0}>
                <summary>Reviews ({product.reviews.length})</summary>
                <div className="details__body">
                  {product.reviews.length ? product.reviews.map((review) => (
                    <article className="review" key={`${review.author}-${review.createdAt}`}>
                      <Stars average={review.rating} count={1} />
                      {review.title && <strong style={{ color: "var(--t-ink)" }}>{review.title}</strong>}
                      <p style={{ color: "var(--t-ink)" }}>{review.body}</p>
                      <small>{review.author}{review.verifiedPurchase ? " · verified purchase" : ""} · {new Date(review.createdAt).toLocaleDateString()}</small>
                      {review.sellerResponse && <p><em>Radiant Hope:</em> {review.sellerResponse}</p>}
                    </article>
                  )) : <p>No reviews yet. Customers can review products from their account after an order is delivered.</p>}
                </div>
              </details>
            </div>
          </div>
        </div>

        {related.length > 0 && (
          <section className="related" aria-labelledby="related-title">
            <div className="section-head">
              <h2 id="related-title" className="display display--section">More from <em>{top.name.toLowerCase()}.</em></h2>
              <a className="text-link" href={categoryPath(top.slug)}>See the collection</a>
            </div>
            <div className="product-grid">{related.map((item) => <ProductCard key={item.id} product={item} showCategory={false} />)}</div>
          </section>
        )}
      </div>
    </main>
  );
}
