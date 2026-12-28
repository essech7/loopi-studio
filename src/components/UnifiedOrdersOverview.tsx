import { useEffect, useState } from "react";
import { db, normalizeScoopStatus } from "../db/database";
import { formatTnd } from "../utils/format";
import { Search, RefreshCw, ArrowUpRight, ShoppingBag, Sparkles, Palette } from "lucide-react";

type UnifiedOrderRow = {
  id: string;
  orderNumber: string;
  type: "regular" | "scoop" | "custom";
  customerName: string;
  status: string;
  paymentStatus: string;
  deliveryStatus: string;
  date: string;
  totalMillimes: number;
  targetPage: string;
  summary: string;
};

export default function UnifiedOrdersOverview({ onNavigate }: { onNavigate: (page: string) => void }) {
  const [rows, setRows] = useState<UnifiedOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "regular" | "scoop" | "custom">("all");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [deliveryFilter, setDeliveryFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<string>("");

  async function refresh() {
    setLoading(true);
    try {
      const [customers, regularOrders, scoopOrders, customOrders] = await Promise.all([
        db.customers.toArray(),
        db.orders.toArray(),
        db.scoopOrders.toArray(),
        db.customOrders.toArray(),
      ]);
      const custMap = new Map(customers.map((c) => [c.id, c.name]));

      const unified: UnifiedOrderRow[] = [
        ...regularOrders.map((o) => ({
          id: `reg-${o.id}`,
          orderNumber: o.orderNumber,
          type: "regular" as const,
          customerName: (o.customerId && custMap.get(o.customerId)) || "Customer",
          status: o.status,
          paymentStatus: o.paymentStatus ?? "unknown",
          deliveryStatus: o.deliveryStatus ?? (o.status === "delivered" ? "delivered" : "not-scheduled"),
          date: o.orderDate ?? "Unknown date",
          totalMillimes: o.totalMillimes,
          targetPage: "Orders & customers",
          summary: o.orderType === "ready-made" ? "Ready-made order" : "Legacy custom order",
        })),
        ...scoopOrders.map((o) => ({
          id: `scp-${o.id}`,
          orderNumber: o.orderNumber,
          type: "scoop" as const,
          customerName: custMap.get(o.customerId) ?? "Walk-in",
          status: normalizeScoopStatus(o.status),
          paymentStatus: o.paymentStatus ?? "unknown",
          deliveryStatus: o.deliveryStatus ?? "not-scheduled",
          date: o.createdAt.slice(0, 10),
          totalMillimes: o.totalMillimes,
          targetPage: "Mystery scoops",
          summary: `${o.tierSnapshotName ?? "Scoop"} (${o.tierSnapshotCardCount ?? "?"} cards)`,
        })),
        ...customOrders.map((o) => ({
          id: `cst-${o.id}`,
          orderNumber: o.requestNumber,
          type: "custom" as const,
          customerName: o.customerName,
          status: o.reviewStatus,
          paymentStatus: o.paymentStatus ?? "unknown",
          deliveryStatus: o.deliveryStatus ?? "not-scheduled",
          date: o.createdAt.slice(0, 10),
          totalMillimes: o.agreedTotalMillimes ?? o.quotationMillimes ?? o.budgetMillimes ?? 0,
          targetPage: "Custom orders",
          summary: o.requestedProduct,
        })),
      ];

      unified.sort((a, b) => {
        const ad = a.date === "Unknown date" ? "" : a.date;
        const bd = b.date === "Unknown date" ? "" : b.date;
        return bd.localeCompare(ad);
      });
      setRows(unified);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const filtered = rows.filter((r) => {
    if (typeFilter !== "all" && r.type !== typeFilter) return false;
    if (paymentFilter !== "all" && r.paymentStatus !== paymentFilter) return false;
    if (statusFilter !== "all" && r.status !== statusFilter) return false;
    if (deliveryFilter !== "all" && r.deliveryStatus !== deliveryFilter) return false;
    if (dateFilter && r.date !== dateFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.orderNumber.toLowerCase().includes(q) ||
      r.customerName.toLowerCase().includes(q) ||
      r.summary.toLowerCase().includes(q)
    );
  });

  const uniqueStatuses = Array.from(new Set(rows.map((r) => r.status))).sort();
  const uniqueDeliveries = Array.from(new Set(rows.map((r) => r.deliveryStatus))).sort();
  const totalValue = filtered.reduce((s, r) => s + r.totalMillimes, 0);

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / ORDER OVERVIEW</span>
          <h1>All <span className="brand-accent-script">Orders</span></h1>
          <p>Unified overview across Regular orders, Mystery Scoops, and Custom Order requests while preserving each workflow independently.</p>
        </div>
        <button className="yarn-button yarn-button-secondary" type="button" onClick={() => void refresh()} aria-label="Refresh">
          <RefreshCw size={16} />
        </button>
      </header>

      <div className="loopi-kpi-grid">
        <div className="loopi-kpi-card highlight"><span>Matching Orders</span><strong>{filtered.length}</strong><small>Total value {formatTnd(totalValue)}</small></div>
        <div className="loopi-kpi-card"><span>Mystery Scoops</span><strong>{rows.filter((r) => r.type === "scoop").length}</strong></div>
        <div className="loopi-kpi-card"><span>Custom Requests</span><strong>{rows.filter((r) => r.type === "custom").length}</strong></div>
        <div className="loopi-kpi-card"><span>Regular Orders</span><strong>{rows.filter((r) => r.type === "regular").length}</strong></div>
      </div>

      <div className="panel" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <div className="yarn-search" style={{ flex: "1 1 220px" }}>
            <Search size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer, order #, summary..." />
          </div>
          <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} aria-label="Filter by date" style={{ minHeight: 40, borderRadius: 10, padding: "0 10px", border: "1.5px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }} />
          <select value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)} aria-label="Filter by payment" style={{ minHeight: 40, borderRadius: 10, padding: "0 10px", border: "1.5px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }}>
            <option value="all">All payments</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partial</option>
            <option value="paid">Paid</option>
            <option value="unknown">Unknown</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" style={{ minHeight: 40, borderRadius: 10, padding: "0 10px", border: "1.5px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }}>
            <option value="all">All statuses</option>
            {uniqueStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={deliveryFilter} onChange={(e) => setDeliveryFilter(e.target.value)} aria-label="Filter by delivery" style={{ minHeight: 40, borderRadius: 10, padding: "0 10px", border: "1.5px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }}>
            <option value="all">All delivery</option>
            {uniqueDeliveries.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div className="filter-chips">
          {(["all", "scoop", "custom", "regular"] as const).map((t) => (
            <button key={t} type="button" className={`filter-chip ${typeFilter === t ? "active" : ""}`} onClick={() => setTypeFilter(t)}>
              {t === "all" ? "All types" : t === "scoop" ? "Mystery Scoops" : t === "custom" ? "Custom Orders" : "Regular Orders"}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="yarn-empty">Loading unified orders...</div>
      ) : filtered.length === 0 ? (
        <div className="yarn-empty">
          <ShoppingBag size={30} />
          <h3>No matching orders</h3>
          <p>Adjust your filters or add an order in Mystery Scoops, Custom Orders, or Orders &amp; customers.</p>
        </div>
      ) : (
        <div className="yarn-list">
          {filtered.map((r) => (
            <article className="yarn-row" key={r.id}>
              <div className="yarn-swatch" aria-hidden="true" style={{ display: "grid", placeItems: "center" }}>
                {r.type === "scoop" ? <Sparkles size={17} /> : r.type === "custom" ? <Palette size={17} /> : <ShoppingBag size={17} />}
              </div>
              <div className="yarn-row-main">
                <strong>{r.orderNumber} — {r.customerName}</strong>
                <p style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span className="status-badge">{r.type === "scoop" ? "Mystery Scoop" : r.type === "custom" ? "Custom Order" : "Regular"}</span>
                  <span className="status-badge">{r.status}</span>
                  <span
                    className={`status-badge ${
                      r.paymentStatus === "paid"
                        ? "good"
                        : r.paymentStatus === "unpaid" || r.paymentStatus === "partial"
                        ? "warn"
                        : ""
                    }`}
                  >
                    {r.paymentStatus}
                  </span>
                  <span className="status-badge">Delivery: {r.deliveryStatus}</span>
                </p>
                <small>{r.date} · {r.summary}</small>
              </div>
              <div className="yarn-row-stock">
                <strong>{r.totalMillimes > 0 ? formatTnd(r.totalMillimes) : "TBD"}</strong>
              </div>
              <div className="yarn-row-actions">
                <button type="button" onClick={() => onNavigate(r.targetPage)}>
                  Open <ArrowUpRight size={13} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
