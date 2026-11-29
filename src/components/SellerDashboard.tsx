import { Fragment, useEffect, useState, type FormEvent } from "react";
import {
  Archive,
  Boxes,
  ClipboardList,
  LayoutDashboard,
  BarChart3,
  Home,
  MessageSquare,
  PackagePlus,
  Tag,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
} from "lucide-react";
import {
  apiRequest,
  errorMessage,
  formatMoney,
  type StoreCategory,
  type StoreOrder,
  type StoreProduct,
  type StoreUser,
} from "../lib/api";
import MerchandisingPanel from "./MerchandisingPanel";
import ShopifyPanel from "./ShopifyPanel";
import { CustomerProfile, FinancePanel, InventoryInsights, OrderDetail, OrderExportLink, ProductMerchandising, ReviewReply } from "./SellerOps";

type Props = { user: StoreUser | null };
type Section = "overview" | "products" | "merchandising" | "shopify" | "inventory" | "orders" | "customers" | "categories" | "reviews" | "promotions" | "homepage" | "reports" | "settings" | "team";

type Overview = {
  counts: {
    totalProducts: number;
    activeProducts: number;
    outOfStockProducts: number;
    totalOrders: number;
    pendingOrders: number;
    totalCustomers: number;
  };
  finance: null | {
    pendingPaymentCents: number;
    confirmedGrossSalesCents: number;
    estimatedProcessingFeesCents: number | null;
    estimatedTaxesCents: number | null;
    estimatedNetProceedsCents: number | null;
    actualReceivedProceedsCents: number;
    currency: string | null;
  };
};

type InventoryItem = {
  id: string;
  label: string;
  sku: string | null;
  stockQuantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  lowStock: boolean;
  product: { id: string; name: string; slug: string; lowStockThreshold: number };
};

type SellerOrder = StoreOrder & {
  customerName: string;
  customerEmail: string;
  payment?: { status: string; provider: string } | null;
};

type SellerCustomer = {
  id: string;
  fullName: string;
  email: string;
  createdAt: string;
  _count: { orders: number };
  totalSpentCents: number;
  lastPurchaseAt: string | null;
};

type SellerReview = {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  sellerResponse?: string | null;
  verifiedPurchase?: boolean;
  status: "PENDING" | "APPROVED" | "REJECTED";
  product: { name: string };
  user: { fullName: string };
};

type Promotion = {
  id: string;
  name: string;
  code: string | null;
  discountType: string;
  discountValue: number;
  active: boolean;
  startsAt: string | null;
  expiresAt: string | null;
  usageCount: number;
};

type Report = {
  periodDays: number;
  paidOrders: number;
  grossCents: number;
  averageOrderCents: number | null;
  topProducts: Array<{ name: string; quantity: number }>;
};

type HomepageSection = { id: string; title: string; visible: boolean };

const defaultHomepageSections: HomepageSection[] = [
  { id: "hero", title: "Cinematic hero & newest-arrival spotlight", visible: true },
  { id: "story", title: "Brand story", visible: true },
  { id: "categories", title: "Five categories", visible: true },
  { id: "newArrivals", title: "Just arrived (newest published)", visible: true },
  { id: "featured", title: "Featured products", visible: true },
  { id: "message", title: "“Begin again” brand message", visible: true },
  { id: "bestSellers", title: "Best sellers", visible: true },
  { id: "offers", title: "Special offers", visible: true },
  { id: "testimonials", title: "Customer reviews", visible: true },
];

const sections: Array<{ id: Section; label: string; icon: typeof LayoutDashboard; ownerOnly?: boolean }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "products", label: "Products", icon: PackagePlus },
  { id: "merchandising", label: "Spotlight & merchandising", icon: Sparkles },
  { id: "shopify", label: "Shopify", icon: ShoppingBag },
  { id: "inventory", label: "Inventory", icon: Boxes },
  { id: "orders", label: "Orders", icon: ClipboardList },
  { id: "customers", label: "Customers", icon: Users },
  { id: "categories", label: "Categories", icon: Archive },
  { id: "reviews", label: "Reviews", icon: MessageSquare },
  { id: "promotions", label: "Promotions", icon: Tag, ownerOnly: true },
  { id: "homepage", label: "Homepage", icon: Home },
  { id: "reports", label: "Reports", icon: BarChart3, ownerOnly: true },
  { id: "team", label: "Team", icon: ShieldCheck, ownerOnly: true },
  { id: "settings", label: "Store settings", icon: Settings, ownerOnly: true },
];

const nextOrderStatus: Record<string, string[]> = {
  PAYMENT_CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["READY_FOR_DISPATCH", "CANCELLED"],
  READY_FOR_DISPATCH: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
};

export default function SellerDashboard({ user }: Props) {
  const [section, setSection] = useState<Section>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [customers, setCustomers] = useState<SellerCustomer[]>([]);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [reviews, setReviews] = useState<SellerReview[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!user || (user.role !== "SELLER" && user.role !== "STAFF")) return;
    let active = true;
    setLoading(true);
    setError("");
    const loadSection = async () => {
      try {
        switch (section) {
          case "overview": {
            const result = await apiRequest<Overview>("/api/seller/overview");
            if (active) setOverview(result);
            break;
          }
          case "products": {
            const [productResult, categoryResult] = await Promise.all([
              apiRequest<{ products: StoreProduct[] }>("/api/seller/products?pageSize=100"),
              apiRequest<{ categories: StoreCategory[] }>("/api/seller/categories"),
            ]);
            if (active) {
              setProducts(productResult.products);
              setCategories(categoryResult.categories);
            }
            break;
          }
          case "inventory": {
            const result = await apiRequest<{ items: InventoryItem[] }>("/api/seller/inventory");
            if (active) setInventory(result.items);
            break;
          }
          case "orders": {
            const result = await apiRequest<{ orders: SellerOrder[] }>("/api/seller/orders?pageSize=100");
            if (active) setOrders(result.orders);
            break;
          }
          case "customers": {
            const result = await apiRequest<{ customers: SellerCustomer[] }>("/api/seller/customers?pageSize=100");
            if (active) setCustomers(result.customers);
            break;
          }
          case "categories": {
            const result = await apiRequest<{ categories: StoreCategory[] }>("/api/seller/categories");
            if (active) setCategories(result.categories);
            break;
          }
          case "reviews": {
            const result = await apiRequest<{ reviews: SellerReview[] }>("/api/seller/reviews");
            if (active) setReviews(result.reviews);
            break;
          }
          case "promotions": {
            const result = await apiRequest<{ promotions: Promotion[] }>("/api/seller/promotions");
            if (active) setPromotions(result.promotions);
            break;
          }
          case "reports": {
            const [result, overviewResult] = await Promise.all([
              apiRequest<Report>("/api/seller/reports"),
              apiRequest<Overview>("/api/seller/overview"),
            ]);
            if (active) {
              setReport(result);
              setOverview(overviewResult);
            }
            break;
          }
          case "team": {
            const result = await apiRequest<{ members: TeamMember[] }>("/api/seller/team");
            if (active) setTeam(result.members);
            break;
          }
          case "homepage":
          case "settings": {
            const result = await apiRequest<{ settings: Record<string, unknown> }>("/api/seller/settings");
            if (active) setSettings(result.settings);
            break;
          }
        }
      } catch (requestError) {
        if (active) setError(errorMessage(requestError));
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadSection();
    return () => {
      active = false;
    };
  }, [revision, section, user]);

  function refresh() {
    setRevision((value) => value + 1);
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const name = String(values.get("name") ?? "").trim();
    const imageUrl = String(values.get("imageUrl") ?? "").trim();
    const imageAlt = String(values.get("imageAlt") ?? "").trim();
    const price = Number(values.get("price"));
    const stockQuantity = Number(values.get("stockQuantity"));
    const status = String(values.get("status"));
    const optionName = String(values.get("optionName") ?? "");
    const optionValues = String(values.get("optionValues") ?? "").split(",").map((value) => value.trim()).filter(Boolean);
    const extraImages = String(values.get("extraImages") ?? "").split("\n").map((value) => value.trim()).filter(Boolean);
    const specifications = Object.fromEntries(
      String(values.get("details") ?? "")
        .split("\n")
        .map((line) => line.split(":"))
        .filter((parts) => parts.length >= 2 && parts[0].trim() && parts.slice(1).join(":").trim())
        .map((parts) => [parts[0].trim(), parts.slice(1).join(":").trim()]),
    );
    const compareAt = Number(values.get("compareAt"));
    const variants = optionName && optionValues.length
      ? optionValues.map((value) => ({ label: value, options: { [optionName]: value }, stockQuantity }))
      : [{ label: String(values.get("variantLabel") ?? "").trim() || "Standard", options: {}, stockQuantity }];
    const input = {
      name,
      sku: String(values.get("sku") ?? "").trim() || undefined,
      categoryId: String(values.get("categoryId") ?? ""),
      description: String(values.get("description") ?? "").trim(),
      priceCents: Math.round(price * 100),
      ...(Number.isFinite(compareAt) && compareAt > price ? { compareAtCents: Math.round(compareAt * 100) } : {}),
      currency: String(values.get("currency") ?? "").trim().toUpperCase(),
      status,
      featured: values.get("featured") === "on",
      pinnedNewArrival: values.get("newArrival") === "on",
      tags: String(values.get("tags") ?? "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      images: [...(imageUrl ? [imageUrl] : []), ...extraImages].map((url) => ({ url, alt: imageAlt || name })),
      ...(Object.keys(specifications).length ? { specifications } : {}),
      variants,
    };
    if (!Number.isFinite(price) || price <= 0 || !Number.isInteger(stockQuantity) || stockQuantity < 0) {
      setError("Enter a positive price and a whole-number stock quantity.");
      return;
    }
    if (status === "PUBLISHED" && !imageUrl) {
      setError("Add a product image before publishing. You can save the product as a draft without one.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/api/seller/products", { method: "POST", body: JSON.stringify(input) });
      form.reset();
      setNotice("Product saved to the catalog.");
      refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function archiveProduct(productId: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest<void>(`/api/seller/products/${encodeURIComponent(productId)}/archive`, {
        method: "POST",
        body: "{}",
      });
      setNotice("Product archived. Existing order history is unchanged.");
      refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function adjustInventory(event: FormEvent<HTMLFormElement>, variantId: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const quantity = Number(values.get("quantity"));
    const note = String(values.get("note") ?? "").trim();
    if (!Number.isInteger(quantity) || quantity === 0 || note.length < 3) {
      setError("Enter a non-zero whole-number adjustment and a reason.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/seller/inventory/${encodeURIComponent(variantId)}/adjust`, {
        method: "POST",
        body: JSON.stringify({ quantity, note }),
      });
      form.reset();
      setNotice("Inventory adjustment recorded.");
      refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function updateOrder(event: FormEvent<HTMLFormElement>, orderId: string) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const status = String(values.get("status") ?? "");
    const trackingNumber = String(values.get("trackingNumber") ?? "").trim();
    if (!status) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/seller/orders/${encodeURIComponent(orderId)}/fulfillment`, {
        method: "PATCH",
        body: JSON.stringify({ status, trackingNumber }),
      });
      setNotice("Order status updated.");
      refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function addTeamMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    return runAction(async () => {
      await apiRequest("/api/seller/team", {
        method: "POST",
        body: JSON.stringify({ fullName: data.get("fullName"), email: data.get("email"), password: data.get("password") }),
      });
      form.reset();
    }, "Team member added. Share the temporary password with them privately.");
  }

  async function runAction(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(message);
      refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function reviewDecision(id: string, status: "APPROVED" | "REJECTED") {
    return runAction(
      () => apiRequest(`/api/seller/reviews/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
      status === "APPROVED" ? "Review approved." : "Review rejected.",
    );
  }

  function togglePromotion(id: string, active: boolean) {
    return runAction(
      () => apiRequest(`/api/seller/promotions/${id}`, { method: "PATCH", body: JSON.stringify({ active }) }),
      active ? "Promotion activated." : "Promotion paused.",
    );
  }

  function createPromotion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const optionalNumber = (key: string) => {
      const raw = String(values.get(key) ?? "").trim();
      return raw ? Number(raw) : undefined;
    };
    const optionalText = (key: string) => String(values.get(key) ?? "").trim() || undefined;
    return runAction(async () => {
      await apiRequest("/api/seller/promotions", {
        method: "POST",
        body: JSON.stringify({
          name: String(values.get("name") ?? "").trim(),
          code: optionalText("code"),
          discountType: String(values.get("discountType")),
          discountValue: Number(values.get("discountValue")),
          startsAt: optionalText("startsAt"),
          expiresAt: optionalText("expiresAt"),
          usageLimit: optionalNumber("usageLimit"),
        }),
      });
      form.reset();
    }, "Promotion saved as paused. Activate it when you are ready.");
  }

  function saveHomepage(next: HomepageSection[]) {
    return runAction(
      () => apiRequest("/api/seller/settings", { method: "PATCH", body: JSON.stringify({ homepageSections: next }) }),
      "Homepage sections saved.",
    );
  }

  async function createCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const input = {
      name: String(values.get("name") ?? "").trim(),
      description: String(values.get("description") ?? "").trim(),
      ...(values.get("parentId") ? { parentId: String(values.get("parentId")) } : {}),
    };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/api/seller/categories", { method: "POST", body: JSON.stringify(input) });
      form.reset();
      setNotice("Category added.");
      refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function saveStoreCopy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const input = {
      storeName: String(values.get("storeName") ?? "").trim(),
      heroHeadline: String(values.get("heroHeadline") ?? "").trim(),
      heroDescription: String(values.get("heroDescription") ?? "").trim(),
    };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/api/seller/settings", { method: "PATCH", body: JSON.stringify(input) });
      setNotice("Store copy saved.");
      refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <main id="main" className="seller-gate shell mx-auto">
        <h1>Seller workspace</h1>
        <p>Sign in with a seller account to manage the catalog, stock, and orders.</p>
        <a className="btn btn--primary" href="/account">Go to sign in</a>
      </main>
    );
  }
  if (user.role !== "SELLER" && user.role !== "STAFF") {
    return (
      <main id="main" className="seller-gate shell mx-auto">
        <h1>Seller access required</h1>
        <p>This workspace is for the store owner and the team they add. Ask the owner for a team account.</p>
        <a className="btn btn--primary" href="/account">Return to your account</a>
      </main>
    );
  }

  const isOwner = user.role === "SELLER";
  const visibleSections = sections.filter((item) => isOwner || !item.ownerOnly);
  const selected = visibleSections.find((item) => item.id === section) ?? visibleSections[0];
  const SectionIcon = selected.icon;

  return (
    <main id="main" className="seller-workspace">
      <aside className="seller-sidebar">
        <a className="seller-brand" href="/" aria-label="Radiant Hope Store home">Radiant Hope</a>
        <p className="seller-sidebar__label">Seller workspace</p>
        <nav aria-label="Seller workspace">
          {visibleSections.map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              aria-current={section === id ? "page" : undefined}
              onClick={() => {
                // Enter the loading state in the same render as the switch, so the new
                // panel never mounts with stale data and then remounts (losing typed input).
                if (id !== section) setLoading(true);
                setSection(id);
                setError("");
                setNotice("");
              }}
            >
              <Icon aria-hidden="true" size={18} />
              {label}
            </button>
          ))}
        </nav>
        <div className="seller-sidebar__bottom">
          <span>{user.fullName}<small>{isOwner ? "Owner" : "Team member"}</small></span>
          <a href="/">View storefront</a>
        </div>
      </aside>
      <section className="seller-main">
        <header className="seller-topbar">
          <a href="/account">Account</a>
          <span>{user.email}</span>
        </header>
        <div className="seller-content">
          <div className="seller-page-heading">
            <div className="seller-page-heading__icon"><SectionIcon aria-hidden="true" size={21} /></div>
            <div>
              <h1>{selected.label}</h1>
              <p>{section === "overview" ? "A clear view of your store today." : section === "products" ? "Manage what shoppers can discover." : section === "shopify" ? "Sell through Shopify: catalogue sync, checkout and orders." : section === "merchandising" ? "See which product leads the homepage and each category — and override it when a campaign needs to." : section === "inventory" ? "Keep available quantities accurate." : section === "orders" ? "Review payment and fulfillment status." : section === "customers" ? "See customer accounts and order activity." : section === "categories" ? "Organize the storefront catalog." : section === "reviews" ? "Approve or reject customer reviews." : section === "promotions" ? "Create and control discounts." : section === "homepage" ? "Choose which homepage sections are shown." : section === "reports" ? "Confirmed sales for the last 30 days." : section === "team" ? "Add the people who help run the store and control what they can do." : "Update the store's public information."}</p>
            </div>
          </div>
          {error && <p className="form-message form-message--error" role="alert">{error}</p>}
          {notice && <p className="form-message form-message--success" role="status">{notice}</p>}
          {loading ? (
            <div className="loading-lines" role="status" aria-label="Loading workspace"><span /><span /><span /></div>
          ) : (
            <>
              {section === "overview" && overview && <OverviewPanel overview={overview} onNavigate={(id) => { if (id !== section) setLoading(true); setSection(id); }} />}
              {section === "products" && (
                <ProductsPanel
                  products={products}
                  categories={categories}
                  busy={busy}
                  onCreate={createProduct}
                  onArchive={archiveProduct}
                  onChanged={refresh}
                />
              )}
              {section === "merchandising" && <MerchandisingPanel />}
              {section === "shopify" && <ShopifyPanel isOwner={isOwner} />}
              {section === "inventory" && (
                <>
                  <InventoryPanel inventory={inventory} busy={busy} onAdjust={adjustInventory} />
                  <InventoryInsights revision={revision} />
                </>
              )}
              {section === "orders" && <OrdersPanel orders={orders} busy={busy} onUpdate={updateOrder} onChanged={refresh} />}
              {section === "customers" && <CustomersPanel customers={customers} />}
              {section === "categories" && (
                <CategoriesPanel categories={categories} busy={busy} onCreate={createCategory} />
              )}
              {section === "reviews" && <ReviewsPanel reviews={reviews} busy={busy} onDecide={reviewDecision} onChanged={refresh} />}
              {section === "promotions" && (
                <PromotionsPanel promotions={promotions} busy={busy} onCreate={createPromotion} onToggle={togglePromotion} />
              )}
              {section === "homepage" && <HomepagePanel settings={settings} busy={busy} onSave={saveHomepage} />}
              {section === "reports" && report && (
                <>
                  <ReportsPanel report={report} overview={overview} />
                  {isOwner && <FinancePanel />}
                </>
              )}
              {section === "team" && isOwner && (
                <TeamPanel
                  members={team}
                  currentUserId={user.id}
                  busy={busy}
                  onAdd={addTeamMember}
                  onToggle={(id, disabled) => runAction(() => apiRequest(`/api/seller/team/${id}`, { method: "PATCH", body: JSON.stringify({ disabled }) }), disabled ? "Account disabled." : "Account enabled.")}
                />
              )}
              {section === "settings" && (
                <SettingsPanel settings={settings} busy={busy} onSave={saveStoreCopy} />
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}

function OverviewPanel({ overview, onNavigate }: { overview: Overview; onNavigate: (section: Section) => void }) {
  const items = [
    { label: "Published products", value: overview.counts.activeProducts, section: "products" as const },
    { label: "Orders", value: overview.counts.totalOrders, section: "orders" as const },
    { label: "Customers", value: overview.counts.totalCustomers, section: "customers" as const },
    { label: "Out of stock", value: overview.counts.outOfStockProducts, section: "inventory" as const },
  ];
  return (
    <>
      <div className="seller-metrics">
        {items.map((item) => (
          <button type="button" className="seller-metric" key={item.label} onClick={() => onNavigate(item.section)}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <span className="seller-metric__link">View details</span>
          </button>
        ))}
      </div>
      <section className="seller-panel seller-finance">
        <div>
          <h2>Financial reporting</h2>
          <p>Paid sales, estimated proceeds, and received payouts are tracked separately.</p>
        </div>
        {overview.finance?.currency ? (
          <div className="seller-finance__values">
            <p><span>Confirmed gross sales</span><strong>{formatMoney(overview.finance.confirmedGrossSalesCents, overview.finance.currency)}</strong></p>
            <p><span>Received payouts</span><strong>{formatMoney(overview.finance.actualReceivedProceedsCents, overview.finance.currency)}</strong></p>
            <p><span>Pending payments</span><strong>{formatMoney(overview.finance.pendingPaymentCents, overview.finance.currency)}</strong></p>
          </div>
        ) : (
          <div className="seller-finance__notice">
            <strong>Currency is not configured</strong>
            <span>Financial totals stay hidden until the store's market and currency are confirmed.</span>
          </div>
        )}
      </section>
      <section className="seller-panel seller-setup">
        <h2>Before checkout can open</h2>
        <p>Store currency and shipping rules need confirmation, and a physical-goods payment provider must be configured and verified.</p>
        <button className="text-button" type="button" onClick={() => onNavigate("settings")}>Review store settings</button>
      </section>
    </>
  );
}

function ProductsPanel({
  products,
  categories,
  busy,
  onCreate,
  onArchive,
  onChanged,
}: {
  products: StoreProduct[];
  categories: StoreCategory[];
  busy: boolean;
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
  onArchive: (id: string) => void;
  onChanged: () => void;
}) {
  return (
    <div className="seller-columns">
      <section className="seller-panel seller-table-panel">
        <div className="seller-panel__heading">
          <div><h2>Catalog</h2><p>{products.length} products</p></div>
        </div>
        {products.length ? (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Product</th><th>Status</th><th>Stock</th><th>Price</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <td><strong>{product.name}</strong><span>{product.category.name}</span></td>
                    <td>
                      <span className="status-pill">{product.status.toLowerCase()}</span>
                      {(product as { shopifySyncError?: string | null }).shopifySyncError ? (
                        <span className="field-note" style={{ display: "block", color: "#8a3b2e" }} title={(product as { shopifySyncError?: string }).shopifySyncError}>Shopify: needs attention</span>
                      ) : (product as { shopifyProductId?: string | null }).shopifyProductId ? (
                        <span className="field-note" style={{ display: "block" }}>In Shopify</span>
                      ) : null}
                    </td>
                    <td>{product.variants.reduce((total, variant) => total + Math.max(0, variant.stockQuantity - variant.reservedQuantity), 0)}</td>
                    <td>{formatMoney(product.priceCents, product.currency)}</td>
                    <td className="row-actions">
                      <ProductMerchandising product={product} onChanged={onChanged} />
                      {product.status !== "ARCHIVED" && <button className="table-action" type="button" disabled={busy} onClick={() => onArchive(product.id)}>Archive</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-empty"><h3>Your catalog is ready</h3><p>Add a product when its details, price, and images are ready.</p></div>
        )}
      </section>
      <section className="seller-panel">
        <h2>Add a product</h2>
        <p className="panel-intro">Drafts stay private until you publish them.</p>
        <form className="work-form work-form--compact" onSubmit={onCreate}>
          <label>Product name<input name="name" minLength={2} maxLength={180} required /></label>
          <label>Category
            <select name="categoryId" required defaultValue="">
              <option value="" disabled>Choose a category</option>
              {categories.filter((category) => category.active !== false).map((category) => {
                const parent = categories.find((item) => item.id === category.parentId);
                return <option value={category.id} key={category.id}>{parent ? `${parent.name} › ${category.name}` : category.name}</option>;
              })}
            </select>
          </label>
          <label>Description<textarea name="description" rows={3} maxLength={10000} required /></label>
          <div className="form-row">
            <label>Price<input name="price" type="number" min="0.01" step="0.01" required /></label>
            <label>Currency<input name="currency" placeholder="e.g. USD" minLength={3} maxLength={3} pattern="[A-Za-z]{3}" required /></label>
          </div>
          <label>Compare-at price <span className="field-note">Optional — shows the product as an offer</span><input name="compareAt" type="number" min="0.01" step="0.01" /></label>
          <div className="form-row">
            <label>Options
              <select name="optionName" defaultValue="">
                <option value="">One option only</option>
                <option value="size">Sizes</option>
                <option value="color">Colours</option>
                <option value="scent">Scents</option>
                <option value="weight">Weights / pack sizes</option>
              </select>
            </label>
            <label>Option values <span className="field-note">Comma-separated, e.g. S, M, L</span><input name="optionValues" maxLength={600} /></label>
          </div>
          <div className="form-row">
            <label>Opening stock <span className="field-note">Per option</span><input name="stockQuantity" type="number" min="0" max="100000" step="1" defaultValue="0" required /></label>
            <label>Single option label<input name="variantLabel" defaultValue="Standard" maxLength={120} /></label>
          </div>
          <label>Product details <span className="field-note">One per line as “Name: value” — e.g. Material: Linen, Ingredients: …, Allergens: …, Dimensions: …, Usage: …</span><textarea name="details" rows={4} maxLength={6000} /></label>
          <label>SKU <span className="field-note">Optional</span><input name="sku" maxLength={64} /></label>
          <label>Image URL <span className="field-note">Use a local path or secure https URL; required to publish</span><input name="imageUrl" type="text" inputMode="url" placeholder="/images/product.jpg or https://…" /></label>
          <label>More images <span className="field-note">One URL per line</span><textarea name="extraImages" rows={2} maxLength={6000} /></label>
          <label>Image description<input name="imageAlt" maxLength={240} /></label>
          <label>Tags <span className="field-note">Comma-separated</span><input name="tags" maxLength={600} /></label>
          <label>Listing status
            <select name="status" defaultValue="DRAFT"><option value="DRAFT">Save as draft</option><option value="PUBLISHED">Publish product</option></select>
          </label>
          <label className="check-row"><input name="featured" type="checkbox" /> Feature on the storefront</label>
          <label className="check-row"><input name="newArrival" type="checkbox" /> Keep at the top of new arrivals</label>
          <p className="field-note">Publishing makes this the newest product in its category, so it automatically takes that category's spotlight unless you've pinned another.</p>
          <button className="btn btn--primary" type="submit" disabled={busy}>Save product</button>
        </form>
      </section>
    </div>
  );
}

function InventoryPanel({
  inventory,
  busy,
  onAdjust,
}: {
  inventory: InventoryItem[];
  busy: boolean;
  onAdjust: (event: FormEvent<HTMLFormElement>, variantId: string) => void;
}) {
  if (!inventory.length) {
    return <div className="empty-workspace"><h2>No published inventory</h2><p>Publish a product with stock to manage available quantities here.</p></div>;
  }
  return (
    <section className="seller-panel seller-table-panel">
      <div className="table-scroll">
        <table>
          <thead><tr><th>Product option</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Adjustment</th></tr></thead>
          <tbody>
            {inventory.map((item) => (
              <tr key={item.id}>
                <td><strong>{item.product.name}</strong><span>{item.label}{item.sku ? ` · ${item.sku}` : ""}</span></td>
                <td>{item.stockQuantity}</td>
                <td>{item.reservedQuantity}</td>
                <td><span className={item.lowStock ? "stock-value stock-value--low" : "stock-value"}>{item.availableQuantity}</span></td>
                <td>
                  <form className="adjust-form" onSubmit={(event) => onAdjust(event, item.id)}>
                    <label className="sr-only" htmlFor={`adjust-${item.id}`}>Quantity adjustment for {item.product.name}</label>
                    <input id={`adjust-${item.id}`} name="quantity" type="number" step="1" placeholder="+/-" required />
                    <label className="sr-only" htmlFor={`reason-${item.id}`}>Reason for adjustment</label>
                    <input id={`reason-${item.id}`} name="note" minLength={3} placeholder="Reason" required />
                    <button className="table-action" type="submit" disabled={busy}>Apply</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="field-note">Adjustments are recorded in the inventory history. Stock cannot fall below reserved quantities.</p>
    </section>
  );
}

function OrdersPanel({
  orders,
  busy,
  onUpdate,
  onChanged,
}: {
  orders: SellerOrder[];
  busy: boolean;
  onUpdate: (event: FormEvent<HTMLFormElement>, orderId: string) => void;
  onChanged: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!orders.length) {
    return <div className="empty-workspace"><h2>No orders to review</h2><p>Orders will appear here after checkout is configured and a payment is verified.</p></div>;
  }
  return (
    <section className="seller-panel seller-table-panel">
      <div className="seller-panel__heading"><div><h2>Orders</h2></div><OrderExportLink /></div>
      <div className="table-scroll">
        <table>
          <thead><tr><th>Order</th><th>Customer</th><th>Payment</th><th>Status</th><th>Total</th><th>Fulfillment</th></tr></thead>
          <tbody>
            {orders.map((order) => {
              const options = nextOrderStatus[order.status] ?? [];
              return (
                <Fragment key={order.id}>
                <tr>
                  <td><strong>{order.orderNumber}</strong><span>{new Date(order.createdAt).toLocaleDateString()}</span>
                    <button className="table-action" type="button" aria-expanded={openId === order.id} onClick={() => setOpenId(openId === order.id ? null : order.id)}>{openId === order.id ? "Hide" : "Details"}</button></td>
                  <td><strong>{order.customerName}</strong><span>{order.customerEmail}</span></td>
                  <td><span className="status-pill">{order.paymentStatus.toLowerCase()}</span></td>
                  <td>{order.status.replaceAll("_", " ").toLowerCase()}</td>
                  <td>{formatMoney(order.totalCents, order.currency)}</td>
                  <td>
                    {order.paymentStatus === "SUCCEEDED" && options.length ? (
                      <form className="order-update-form" onSubmit={(event) => onUpdate(event, order.id)}>
                        <select name="status" defaultValue="" aria-label={`Next status for ${order.orderNumber}`} required>
                          <option value="" disabled>Update status</option>
                          {options.map((status) => <option value={status} key={status}>{status.replaceAll("_", " ").toLowerCase()}</option>)}
                        </select>
                        <input name="trackingNumber" maxLength={120} placeholder="Tracking (optional)" aria-label="Tracking number" />
                        <button className="table-action" type="submit" disabled={busy}>Save</button>
                      </form>
                    ) : <span className="field-note">No action available</span>}
                  </td>
                </tr>
                {openId === order.id && <tr><td colSpan={6}><OrderDetail orderId={order.id} onChanged={onChanged} /></td></tr>}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function CustomersPanel({ customers }: { customers: SellerCustomer[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!customers.length) {
    return <div className="empty-workspace"><h2>No customer accounts yet</h2><p>Customers will appear when they create an account.</p></div>;
  }
  return (
    <section className="seller-panel seller-table-panel">
      <div className="table-scroll">
        <table>
          <thead><tr><th>Customer</th><th>Joined</th><th>Orders</th><th>Last purchase</th><th>Confirmed spend</th></tr></thead>
          <tbody>
            {customers.map((customer) => (
              <Fragment key={customer.id}>
              <tr>
                <td><strong>{customer.fullName}</strong><span>{customer.email}</span>
                  <button className="table-action" type="button" aria-expanded={openId === customer.id} onClick={() => setOpenId(openId === customer.id ? null : customer.id)}>{openId === customer.id ? "Hide profile" : "Profile"}</button></td>
                <td>{new Date(customer.createdAt).toLocaleDateString()}</td>
                <td>{customer._count.orders}</td>
                <td>{customer.lastPurchaseAt ? new Date(customer.lastPurchaseAt).toLocaleDateString() : "—"}</td>
                <td><span className="field-note">Open the profile for totals</span></td>
              </tr>
              {openId === customer.id && <tr><td colSpan={5}><CustomerProfile customerId={customer.id} /></td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function CategoriesPanel({
  categories,
  busy,
  onCreate,
}: {
  categories: StoreCategory[];
  busy: boolean;
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="seller-columns seller-columns--categories">
      <section className="seller-panel seller-table-panel">
        <h2>Store categories</h2>
        <div className="category-admin-list">
          {categories.map((category) => (
            <div key={category.id}>
              <span><strong>{category.parentId ? `${categories.find((item) => item.id === category.parentId)?.name ?? ""} › ` : ""}{category.name}</strong><small>/{category.slug}</small></span>
              <span className={category.active === false ? "status-pill status-pill--muted" : "status-pill"}>{category.active === false ? "inactive" : "active"}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="seller-panel">
        <h2>Add a category</h2>
        <form className="work-form work-form--compact" onSubmit={onCreate}>
          <label>Category name<input name="name" minLength={2} maxLength={120} required /></label>
          <label>Inside <span className="field-note">Optional — a subcollection appears as a filter on its category page once it has products</span>
            <select name="parentId" defaultValue="">
              <option value="">Top-level category (gets its own landing page)</option>
              {categories.filter((category) => !category.parentId).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label>Description <span className="field-note">Optional</span><textarea name="description" rows={4} maxLength={1000} /></label>
          <button className="btn btn--primary" type="submit" disabled={busy}>Add category</button>
        </form>
      </section>
    </div>
  );
}

function SettingsPanel({
  settings,
  busy,
  onSave,
}: {
  settings: Record<string, unknown>;
  busy: boolean;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const getText = (key: string, fallback: string) => {
    const value = settings[key];
    return typeof value === "string" ? value : fallback;
  };
  return (
    <div className="seller-columns seller-columns--categories">
      <section className="seller-panel">
        <h2>Storefront copy</h2>
        <p className="panel-intro">Keep public wording accurate to the products and information you can confirm.</p>
        <form className="work-form work-form--compact" onSubmit={onSave}>
          <label>Store name<input name="storeName" maxLength={160} defaultValue={getText("storeName", "Radiant Hope Store")} required /></label>
          <label>Homepage headline<input name="heroHeadline" maxLength={180} defaultValue={getText("heroHeadline", "Lifestyle goods for daily life")} required /></label>
          <label>Homepage description<textarea name="heroDescription" maxLength={1000} rows={4} defaultValue={getText("heroDescription", "")} /></label>
          <button className="btn btn--primary" type="submit" disabled={busy}>Save storefront copy</button>
        </form>
      </section>
      <section className="seller-panel seller-setup">
        <h2>Market and checkout</h2>
        <dl className="settings-list">
          <div><dt>Store currency</dt><dd>{getText("currency", "Not configured")}</dd></div>
          <div><dt>Shipping rules</dt><dd>{settings.shipping ? "Configured" : "Not configured"}</dd></div>
          <div><dt>Payment provider</dt><dd>Not configured</dd></div>
        </dl>
        <p>Checkout remains disabled until the selling market, currency, shipping and tax rules, and a suitable physical-goods payment provider are confirmed.</p>
      </section>
    </div>
  );
}

function ReviewsPanel({
  reviews,
  busy,
  onDecide,
  onChanged,
}: {
  reviews: SellerReview[];
  busy: boolean;
  onDecide: (id: string, status: "APPROVED" | "REJECTED") => void;
  onChanged: () => void;
}) {
  return (
    <section className="seller-panel seller-table-panel">
      <h2>Customer reviews</h2>
      {reviews.length === 0 && <p className="store-empty-note">No reviews have been submitted yet.</p>}
      <div className="category-admin-list">
        {reviews.map((review) => (
          <div key={review.id}>
            <span>
              <strong>{review.product.name} · {review.rating}/5{review.verifiedPurchase ? " · verified purchase" : ""}</strong>
              <small>{review.user.fullName}: {review.body}</small>
            </span>
            <span className="status-pill">{review.status.toLowerCase()}</span>
            {review.status === "APPROVED" && <ReviewReply reviewId={review.id} current={review.sellerResponse ?? null} onChanged={onChanged} />}
            {review.status === "PENDING" && (
              <span>
                <button className="btn btn--secondary" type="button" disabled={busy} onClick={() => onDecide(review.id, "APPROVED")}>Approve</button>
                <button className="btn btn--secondary" type="button" disabled={busy} onClick={() => onDecide(review.id, "REJECTED")}>Reject</button>
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function PromotionsPanel({
  promotions,
  busy,
  onCreate,
  onToggle,
}: {
  promotions: Promotion[];
  busy: boolean;
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
  onToggle: (id: string, active: boolean) => void;
}) {
  return (
    <div className="seller-columns seller-columns--categories">
      <section className="seller-panel seller-table-panel">
        <h2>Promotions</h2>
        {promotions.length === 0 && <p className="store-empty-note">No promotions yet.</p>}
        <div className="category-admin-list">
          {promotions.map((promotion) => (
            <div key={promotion.id}>
              <span>
                <strong>{promotion.name}</strong>
                <small>{promotion.code ? `Code ${promotion.code} · ` : ""}{promotion.discountType === "PERCENT" ? `${promotion.discountValue}% off` : `${promotion.discountValue} off (minor units)`} · used {promotion.usageCount}</small>
              </span>
              <button className="btn btn--secondary" type="button" disabled={busy} onClick={() => onToggle(promotion.id, !promotion.active)}>
                {promotion.active ? "Pause" : "Activate"}
              </button>
            </div>
          ))}
        </div>
      </section>
      <section className="seller-panel">
        <h2>New promotion</h2>
        <form className="work-form work-form--compact" onSubmit={onCreate}>
          <label>Name<input name="name" minLength={2} maxLength={120} required /></label>
          <label>Code <span className="field-note">Optional</span><input name="code" maxLength={32} /></label>
          <label>Type
            <select name="discountType" defaultValue="PERCENT">
              <option value="PERCENT">Percentage</option>
              <option value="FIXED">Fixed amount</option>
            </select>
          </label>
          <label>Value<input name="discountValue" type="number" min={1} step={1} required /></label>
          <label>Starts <span className="field-note">Optional</span><input name="startsAt" type="date" /></label>
          <label>Ends <span className="field-note">Optional</span><input name="expiresAt" type="date" /></label>
          <label>Usage limit <span className="field-note">Optional</span><input name="usageLimit" type="number" min={1} step={1} /></label>
          <button className="btn btn--primary" type="submit" disabled={busy}>Save promotion</button>
        </form>
      </section>
    </div>
  );
}

function HomepagePanel({
  settings,
  busy,
  onSave,
}: {
  settings: Record<string, unknown>;
  busy: boolean;
  onSave: (sections: HomepageSection[]) => void;
}) {
  const stored = Array.isArray(settings.homepageSections) ? (settings.homepageSections as HomepageSection[]) : null;
  const [sections, setSections] = useState<HomepageSection[]>(stored ?? defaultHomepageSections);
  function move(index: number, offset: number) {
    const target = index + offset;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    [next[index], next[target]] = [next[target], next[index]];
    setSections(next);
  }
  return (
    <section className="seller-panel seller-table-panel">
      <h2>Homepage sections</h2>
      <p className="panel-intro">Hide a section or change its order. Headline and description are under Store settings.</p>
      <div className="category-admin-list">
        {sections.map((section, index) => (
          <div key={section.id}>
            <label>
              <input
                type="checkbox"
                checked={section.visible}
                onChange={(event) => setSections(sections.map((item) => item.id === section.id ? { ...item, visible: event.target.checked } : item))}
              />{" "}
              {section.title}
            </label>
            <span>
              <button className="btn btn--secondary" type="button" aria-label={`Move ${section.title} up`} disabled={index === 0} onClick={() => move(index, -1)}>Up</button>
              <button className="btn btn--secondary" type="button" aria-label={`Move ${section.title} down`} disabled={index === sections.length - 1} onClick={() => move(index, 1)}>Down</button>
            </span>
          </div>
        ))}
      </div>
      <button className="btn btn--primary" type="button" disabled={busy} onClick={() => onSave(sections)}>Save homepage</button>
    </section>
  );
}

function ReportsPanel({ report, overview }: { report: Report; overview: Overview | null }) {
  const currency = overview?.finance?.currency ?? null;
  const money = (cents: number | null) => (cents === null ? "Not available yet" : currency ? formatMoney(cents, currency) : `${cents} (currency not set)`);
  return (
    <div className="seller-columns seller-columns--categories">
      <section className="seller-panel">
        <h2>Last {report.periodDays} days</h2>
        <dl className="settings-list">
          <div><dt>Paid orders</dt><dd>{report.paidOrders}</dd></div>
          <div><dt>Confirmed gross sales</dt><dd>{money(report.grossCents)}</dd></div>
          <div><dt>Average order</dt><dd>{money(report.averageOrderCents)}</dd></div>
          <div><dt>Estimated net proceeds</dt><dd>{money(overview?.finance?.estimatedNetProceedsCents ?? null)}</dd></div>
        </dl>
        <p className="panel-intro">Unpaid orders are never counted as confirmed revenue.</p>
      </section>
      <section className="seller-panel">
        <h2>Top products</h2>
        {report.topProducts.length === 0 && <p className="store-empty-note">No confirmed sales yet.</p>}
        <div className="category-admin-list">
          {report.topProducts.map((item) => (
            <div key={item.name}><span><strong>{item.name}</strong></span><span>{item.quantity} sold</span></div>
          ))}
        </div>
      </section>
    </div>
  );
}

type TeamMember = { id: string; email: string; fullName: string; role: "SELLER" | "STAFF"; disabledAt: string | null };

function TeamPanel({
  members,
  currentUserId,
  busy,
  onAdd,
  onToggle,
}: {
  members: TeamMember[];
  currentUserId: string;
  busy: boolean;
  onAdd: (event: FormEvent<HTMLFormElement>) => void;
  onToggle: (id: string, disabled: boolean) => void;
}) {
  return (
    <div className="seller-columns seller-columns--categories">
      <section className="seller-panel seller-table-panel">
        <h2>People with access</h2>
        <p className="store-empty-note">The owner can do everything. Team members manage products, stock, orders, customers and reviews, but cannot see revenue or reports, or change promotions, settings or the team.</p>
        <div className="category-admin-list">
          {members.map((member) => (
            <div key={member.id}>
              <span>
                <strong>{member.fullName}</strong>
                <small>{member.email} · {member.role === "SELLER" ? "Owner" : member.disabledAt ? "Team member (disabled)" : "Team member"}</small>
              </span>
              {member.role === "STAFF" && member.id !== currentUserId && (
                <button className="btn btn--secondary" type="button" disabled={busy} onClick={() => onToggle(member.id, !member.disabledAt)}>
                  {member.disabledAt ? "Enable" : "Disable"}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
      <section className="seller-panel">
        <h2>Add a team member</h2>
        <form className="work-form work-form--compact" onSubmit={onAdd}>
          <label>Full name<input name="fullName" minLength={2} maxLength={120} required /></label>
          <label>Email<input name="email" type="email" maxLength={254} required /></label>
          <label>Temporary password <span className="field-note">12+ characters</span><input name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" required /></label>
          <button className="btn btn--primary" type="submit" disabled={busy}>Add team member</button>
        </form>
      </section>
    </div>
  );
}
