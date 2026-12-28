import { useMemo } from "react";
import { motion } from "motion/react";
import { type Transaction, type ScoopOrder, type Order, type CustomOrder } from "../db/database";
import { formatTnd, monthLabel } from "../utils/format";
import { ATELIER_EASE } from "../utils/motionTokens";

type AtelierAnalyticsProps = {
  transactions: Transaction[];
  scoopOrders?: ScoopOrder[];
  regularOrders?: Order[];
  customOrders?: CustomOrder[];
};

export default function AtelierAnalytics({
  transactions,
  scoopOrders = [],
  regularOrders = [],
  customOrders = [],
}: AtelierAnalyticsProps) {
  const monthlySeries = useMemo(() => {
    const map = new Map<string, { month: string; income: number; expense: number }>();
    for (const tx of transactions) {
      if (!tx.date || tx.date.length < 7) continue;
      const m = tx.date.slice(0, 7);
      if (m.length !== 7) continue;
      const entry = map.get(m) ?? { month: m, income: 0, expense: 0 };
      if (tx.type === "income") entry.income += tx.amountMillimes || 0;
      else entry.expense += tx.amountMillimes || 0;
      map.set(m, entry);
    }
    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6);
  }, [transactions]);

  const maxVal = useMemo(() => {
    const vals = monthlySeries.flatMap((d) => [d.income, d.expense]);
    return Math.max(1000, ...vals);
  }, [monthlySeries]);

  const totalIncome = transactions
    .filter((t) => t.type === "income")
    .reduce((acc, t) => acc + (t.amountMillimes || 0), 0);
  const totalExpense = transactions
    .filter((t) => t.type === "expense")
    .reduce((acc, t) => acc + (t.amountMillimes || 0), 0);
  const netProfit = totalIncome - totalExpense;

  const orderCounts = [
    { label: "Mystery scoops", count: scoopOrders.length, color: "var(--plum)" },
    { label: "Regular orders", count: regularOrders.length, color: "var(--rose)" },
    { label: "Custom requests", count: customOrders.length, color: "var(--gold)" },
  ];
  const totalOrders = Math.max(
    1,
    orderCounts.reduce((a, b) => a + b.count, 0)
  );

  return (
    <div className="analytics-grid">
      <article className="panel analytics-card">
        <div className="analytics-head">
          <div>
            <span className="eyebrow">CASHFLOW LEDGER</span>
            <h3>Revenue vs. Expenses</h3>
          </div>
          <div className="analytics-legend">
            <span><i style={{ background: "var(--sage)" }} /> Income</span>
            <span><i style={{ background: "var(--rose)" }} /> Expense</span>
          </div>
        </div>

        {monthlySeries.length === 0 ? (
          <div className="analytics-empty">
            No recorded transactions yet. Add income or expenses to see your real studio chart.
          </div>
        ) : (
          <div className="analytics-chart-wrap">
            <svg viewBox={`0 0 ${Math.max(360, monthlySeries.length * 84)} 190`} className="analytics-svg" role="img" aria-label="Monthly revenue and expenses bar chart">
              {[0.25, 0.5, 0.75, 1].map((line) => {
                const y = 152 - line * 124;
                return (
                  <line
                    key={line}
                    x1="12"
                    x2={Math.max(348, monthlySeries.length * 84 - 12)}
                    y1={y}
                    y2={y}
                    stroke="var(--border)"
                    strokeDasharray="3 4"
                    strokeWidth="1"
                  />
                );
              })}
              {monthlySeries.map((d, i) => {
                const groupX = 28 + i * 80;
                const incH = Math.max(d.income > 0 ? 4 : 0, (d.income / maxVal) * 124);
                const expH = Math.max(d.expense > 0 ? 4 : 0, (d.expense / maxVal) * 124);
                return (
                  <g key={d.month}>
                    <motion.rect
                      x={groupX}
                      width="20"
                      rx="3"
                      fill="var(--sage)"
                      initial={{ y: 152, height: 0 }}
                      animate={{ y: 152 - incH, height: incH }}
                      transition={{ duration: 0.55, delay: i * 0.06, ease: ATELIER_EASE }}
                    />
                    <motion.rect
                      x={groupX + 24}
                      width="20"
                      rx="3"
                      fill="var(--rose)"
                      initial={{ y: 152, height: 0 }}
                      animate={{ y: 152 - expH, height: expH }}
                      transition={{ duration: 0.55, delay: i * 0.06 + 0.04, ease: ATELIER_EASE }}
                    />
                    <text
                      x={groupX + 22}
                      y="174"
                      textAnchor="middle"
                      fontSize="10.5"
                      fill="var(--text-soft)"
                      fontFamily="DM Sans, sans-serif"
                    >
                      {monthLabel(d.month)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        <div className="analytics-summary-row">
          <div>
            <small>Total income</small>
            <strong className="tabular-nums">{formatTnd(totalIncome)}</strong>
          </div>
          <div>
            <small>Total expenses</small>
            <strong className="tabular-nums">{formatTnd(totalExpense)}</strong>
          </div>
          <div>
            <small>Net margin</small>
            <strong className="tabular-nums" style={{ color: netProfit >= 0 ? "var(--sage)" : "var(--rose)" }}>
              {formatTnd(netProfit)}
            </strong>
          </div>
        </div>
      </article>

      {(scoopOrders.length > 0 || regularOrders.length > 0 || customOrders.length > 0) && (
        <article className="panel analytics-card">
          <div className="analytics-head">
            <div>
              <span className="eyebrow">ORDER MIX</span>
              <h3>Atelier Demand</h3>
            </div>
          </div>
          <div className="analytics-bars">
            {orderCounts.map((row, idx) => {
              const pct = Math.round((row.count / totalOrders) * 100);
              return (
                <div className="analytics-bar-row" key={row.label}>
                  <div className="analytics-bar-label">
                    <span>{row.label}</span>
                    <strong className="tabular-nums">{row.count} ({pct}%)</strong>
                  </div>
                  <div className="analytics-bar-track">
                    <motion.div
                      className="analytics-bar-fill"
                      style={{ background: row.color }}
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.55, delay: idx * 0.08, ease: ATELIER_EASE }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      )}
    </div>
  );
}
