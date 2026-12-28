import { useEffect, useState } from "react";
import { TrendingUp, Wallet, ShoppingBag, Sparkles, Clock3 } from "lucide-react";
import {
  db,
  type Transaction,
  type Order,
  type ScoopOrder,
} from "../db/database";
import { formatTnd, monthLabel } from "../utils/format";

type SourceFilter = "all" | "scoop" | "custom" | "ready-made" | "other";

function classifyIncome(tx: Transaction): Exclude<SourceFilter, "all"> {
  if (tx.orderType) return tx.orderType;
  if (tx.scoopOrderId || tx.category.toLowerCase().includes("scoop")) return "scoop";
  if (tx.orderId || tx.category.toLowerCase().includes("custom")) return "custom";
  if (tx.category.toLowerCase().includes("ready")) return "ready-made";
  return "other";
}

export default function IncomeTracker() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [scoopOrders, setScoopOrders] = useState<ScoopOrder[]>([]);
  const [filterType, setFilterType] = useState<SourceFilter>("all");
  const [selectedMonth, setSelectedMonth] = useState<string>("all");

  useEffect(() => {
    const timer = setTimeout(() => {
      void (async () => {
        const [tx, o, so] = await Promise.all([
          db.transactions.toArray(),
          db.orders.toArray(),
          db.scoopOrders.toArray(),
        ]);
        setTransactions(tx);
        setOrders(o);
        setScoopOrders(so);
      })();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const incomeTx = transactions.filter((t) => t.type === "income");
  const expenseTx = transactions.filter((t) => t.type === "expense");

  const totalCollected = incomeTx.reduce((s, t) => s + t.amountMillimes, 0);
  const totalExpenses = expenseTx.reduce((s, t) => s + t.amountMillimes, 0);
  const netProfit = totalCollected - totalExpenses;

  // Calculate unpaid & partially paid receivables from orders + scoop orders without double counting collected payments
  const allOrderStates = [
    ...orders
      .filter((o) => o.status !== "cancelled" && o.status !== "refunded")
      .map((o) => ({
        id: o.id,
        label: o.orderNumber,
        type: o.orderType === "ready-made" ? "ready-made" : "custom",
        total: o.totalMillimes,
        status: o.paymentStatus ?? "unknown",
        paid: o.paidAmountMillimes ?? (o.paymentStatus === "paid" ? o.totalMillimes : 0),
      })),
    ...scoopOrders
      .filter((o) => o.status !== "cancelled")
      .map((o) => ({
        id: o.id,
        label: o.orderNumber,
        type: "scoop",
        total: o.totalMillimes,
        status: o.paymentStatus ?? "unknown",
        paid: o.paidAmountMillimes ?? (o.paymentStatus === "paid" ? o.totalMillimes : 0),
      })),
  ];

  const paidCount = allOrderStates.filter((o) => o.status === "paid").length;
  const partialCount = allOrderStates.filter((o) => o.status === "partial").length;
  const unpaidCount = allOrderStates.filter((o) => o.status === "unpaid").length;
  const outstandingMillimes = allOrderStates
    .filter((o) => o.status !== "unknown")
    .reduce((s, o) => s + Math.max(0, o.total - o.paid), 0);

  // Breakdown by type
  const byType: Record<Exclude<SourceFilter, "all">, number> = {
    scoop: 0,
    custom: 0,
    "ready-made": 0,
    other: 0,
  };
  for (const tx of incomeTx) {
    byType[classifyIncome(tx)] += tx.amountMillimes;
  }

  // Monthly trends (undated transactions remain excluded from monthly buckets rather than inventing dates)
  const monthMap = new Map<string, { income: number; expense: number }>();
  for (const tx of transactions) {
    if (!tx.date || tx.date.length < 7) continue;
    const key = tx.date.slice(0, 7);
    const cur = monthMap.get(key) ?? { income: 0, expense: 0 };
    if (tx.type === "income") cur.income += tx.amountMillimes;
    else cur.expense += tx.amountMillimes;
    monthMap.set(key, cur);
  }
  const months = Array.from(monthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-8);
  const maxBar = Math.max(1, ...months.map(([, v]) => Math.max(v.income, v.expense)));

  const drilldown = incomeTx
    .filter((tx) => {
      const okType = filterType === "all" || classifyIncome(tx) === filterType;
      const okMonth = selectedMonth === "all" || Boolean(tx.date && tx.date.startsWith(selectedMonth));
      return okType && okMonth;
    })
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  return (
    <div className="income-wrap">
      <div className="yarn-section-heading">
        <div>
          <h2>Income tracker</h2>
          <p>Live collected revenue from Finance transactions, separate from unpaid order balances to avoid double counting.</p>
        </div>
      </div>

      <div className="yarn-stats" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        <article className="yarn-stat yarn-stat-highlight">
          <span>Collected income</span>
          <strong>{formatTnd(totalCollected)}</strong>
          <small>{incomeTx.length} payment transaction{incomeTx.length === 1 ? "" : "s"}</small>
        </article>
        <article className="yarn-stat">
          <span>Total expenses</span>
          <strong>{formatTnd(totalExpenses)}</strong>
          <small>{expenseTx.length} expense record{expenseTx.length === 1 ? "" : "s"}</small>
        </article>
        <article className="yarn-stat">
          <span>Net profit</span>
          <strong>{formatTnd(netProfit)}</strong>
          <small>Collected income − expenses</small>
        </article>
        <article className="yarn-stat">
          <span>Unpaid / remaining</span>
          <strong>{formatTnd(outstandingMillimes)}</strong>
          <small>{paidCount} paid · {partialCount} partial · {unpaidCount} unpaid</small>
        </article>
      </div>

      <div className="income-grid">
        <section className="panel">
          <div className="section-heading">
            <div>
              <div className="eyebrow">BY ORDER TYPE</div>
              <h2 style={{ fontSize: 18 }}>Income sources</h2>
            </div>
            <Sparkles size={18} className="heading-decoration" />
          </div>
          <div className="source-bars">
            {(
              [
                ["scoop", "Mystery scoops", byType.scoop, "#9270b3"],
                ["custom", "Custom orders", byType.custom, "#c96f98"],
                ["ready-made", "Ready-made products", byType["ready-made"], "#5f8c7a"],
                ["other", "Other income", byType.other, "#b592c9"],
              ] as const
            ).map(([key, label, val, color]) => {
              const pct = totalCollected > 0 ? Math.round((val / totalCollected) * 100) : 0;
              return (
                <button
                  key={key}
                  type="button"
                  className={`source-bar-row ${filterType === key ? "active" : ""}`}
                  onClick={() => setFilterType((cur) => (cur === key ? "all" : key))}
                >
                  <div className="source-bar-label">
                    <span>{label}</span>
                    <strong>{formatTnd(val)} ({pct}%)</strong>
                  </div>
                  <div className="budget-progress-track">
                    <div className="budget-progress-fill" style={{ width: `${pct}%`, background: color }} />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="panel">
          <div className="section-heading">
            <div>
              <div className="eyebrow">TREND OVER TIME</div>
              <h2 style={{ fontSize: 18 }}>Monthly income vs expenses</h2>
            </div>
            <TrendingUp size={18} className="heading-decoration" />
          </div>
          {months.length === 0 ? (
            <div className="todo-empty">Record transactions to see monthly trends.</div>
          ) : (
            <div className="trend-chart">
              {months.map(([m, vals]) => (
                <button
                  key={m}
                  type="button"
                  className={`trend-col ${selectedMonth === m ? "active" : ""}`}
                  onClick={() => setSelectedMonth((cur) => (cur === m ? "all" : m))}
                  title={`${monthLabel(m)}: Income ${formatTnd(vals.income)} · Expenses ${formatTnd(vals.expense)}`}
                >
                  <div className="trend-bars">
                    <div
                      className="trend-bar income"
                      style={{ height: `${Math.max(4, Math.round((vals.income / maxBar) * 110))}px` }}
                    />
                    <div
                      className="trend-bar expense"
                      style={{ height: `${Math.max(4, Math.round((vals.expense / maxBar) * 110))}px` }}
                    />
                  </div>
                  <span>{m.slice(5)}/{m.slice(2, 4)}</span>
                </button>
              ))}
            </div>
          )}
          <div className="trend-legend">
            <span><i className="income" /> Income</span>
            <span><i className="expense" /> Expenses</span>
            {(filterType !== "all" || selectedMonth !== "all") && (
              <button
                type="button"
                className="yarn-text-button"
                onClick={() => {
                  setFilterType("all");
                  setSelectedMonth("all");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="section-heading">
          <div>
            <div className="eyebrow">DRILL-DOWN</div>
            <h2 style={{ fontSize: 18 }}>
              Income entries ({drilldown.length})
              {filterType !== "all" ? ` · ${filterType}` : ""}
              {selectedMonth !== "all" ? ` · ${monthLabel(selectedMonth)}` : ""}
            </h2>
          </div>
          <Wallet size={18} className="heading-decoration" />
        </div>
        {drilldown.length === 0 ? (
          <div className="todo-empty">No income transactions match the selected filter.</div>
        ) : (
          <div className="yarn-list">
            {drilldown.map((tx) => {
              const source = classifyIncome(tx);
              return (
                <div key={tx.id} className="yarn-row">
                  <div className="yarn-swatch" style={{ display: "grid", placeItems: "center" }}>
                    {source === "scoop" ? <Sparkles size={16} /> : source === "custom" ? <ShoppingBag size={16} /> : <Clock3 size={16} />}
                  </div>
                  <div className="yarn-row-main">
                    <strong>{tx.description}</strong>
                    <small>{tx.date ?? "Unknown date"} · {tx.category} · {source}{tx.paymentMethod ? ` · ${tx.paymentMethod}` : ""}</small>
                  </div>
                  <div className="yarn-row-stock">
                    <strong className="good-text">+{formatTnd(tx.amountMillimes)}</strong>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
