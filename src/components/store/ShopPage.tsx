import { useEffect, useState } from "react";
import { apiRequest, errorMessage, type StoreProduct } from "../../lib/api";
import { categoryPath, setQuery } from "../../lib/router";
import { useStore } from "../../lib/store";
import ProductCard from "./ProductCard";

/** All products: search, category, availability and sort — every filter lives in the URL. */
export default function ShopPage({ query }: { query: URLSearchParams }) {
  const { categories } = useStore();
  const search = query.get("q") ?? "";
  const sort = query.get("sort") ?? "newest";
  const inStock = query.get("stock") === "1";
  const category = query.get("category");
  const [draft, setDraft] = useState(search);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => { setDraft(search); }, [search]);
  useEffect(() => { setPage(1); }, [search, sort, inStock, category]);
  useEffect(() => {
    document.title = search ? `“${search}” | Radiant Hope Store` : "All products | Radiant Hope Store";
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({ sort, page: String(page), pageSize: "16" });
    if (search) params.set("search", search);
    if (inStock) params.set("inStock", "true");
    if (category) params.set("category", category);
    apiRequest<{ products: StoreProduct[]; total: number }>(`/api/products?${params}`)
      .then((result) => {
        if (!active) return;
        setProducts((current) => (page === 1 ? result.products : [...current, ...result.products]));
        setTotal(result.total);
        setError("");
      })
      .catch((requestError) => active && setError(errorMessage(requestError)))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [category, inStock, page, search, sort]);

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(query);
    if (value) next.set(key, value); else next.delete(key);
    setQuery(next);
  };

  return (
    <main id="main" className="page" data-hour="noon">
      <div className="shell">
        <h1 className="page-title">{search ? <>Results for <em>“{search}”</em></> : <>Everything, <em>newest first.</em></>}</h1>
        <form className="collection__bar" role="search" onSubmit={(event) => { event.preventDefault(); update("q", draft.trim() || null); }}>
          <nav className="chip-row" aria-label="Filter by category">
            <button type="button" className="chip" aria-pressed={!category} onClick={() => update("category", null)}>All</button>
            {categories.filter((item) => !item.parentId).map((item) => (
              <button type="button" className="chip" key={item.id} aria-pressed={category === item.slug} onClick={() => update("category", item.slug)}>{item.name}</button>
            ))}
          </nav>
          <div className="collection__tools">
            <label className="field-inline">
              <span className="sr-only">Search products</span>
              <input type="search" name="q" placeholder="Search products" value={draft} maxLength={120} onChange={(event) => setDraft(event.target.value)} />
            </label>
            <label className="field-inline">
              <span className="muted">Sort</span>
              <select value={sort} onChange={(event) => update("sort", event.target.value === "newest" ? null : event.target.value)}>
                <option value="newest">Newest</option>
                <option value="price-asc">Price: low to high</option>
                <option value="price-desc">Price: high to low</option>
                <option value="name">Name</option>
              </select>
            </label>
            <label className="field-inline">
              <input type="checkbox" checked={inStock} onChange={(event) => update("stock", event.target.checked ? "1" : null)} /> In stock
            </label>
            <button className="btn btn--small" type="submit">Search</button>
          </div>
        </form>
        <p className="collection__count" aria-live="polite" style={{ marginBottom: 24 }}>{loading && page === 1 ? "Loading…" : `${total} product${total === 1 ? "" : "s"}`}</p>
        {error && <p className="empty-state" role="alert">{error}</p>}
        {products.length > 0 ? (
          <>
            <div className="product-grid">{products.map((product) => <ProductCard key={product.id} product={product} />)}</div>
            {products.length < total && (
              <div className="load-more"><button className="btn btn--quiet" type="button" disabled={loading} onClick={() => setPage((value) => value + 1)}>{loading ? "Loading…" : "Show more"}</button></div>
            )}
          </>
        ) : loading ? (
          <div className="product-grid" aria-busy="true">{[0, 1, 2, 3].map((key) => <div className="skeleton skeleton--card" key={key} />)}</div>
        ) : (
          <div className="empty-state">
            <h2>Nothing found{search ? ` for “${search}”` : ""}.</h2>
            <p>Try a different word, or explore a collection.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {categories.filter((item) => !item.parentId).map((item) => <a className="chip" key={item.id} href={categoryPath(item.slug)}>{item.name}</a>)}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
