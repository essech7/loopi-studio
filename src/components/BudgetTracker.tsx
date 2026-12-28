import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Plus,
  Edit3,
  Trash2,
  X,
  AlertTriangle,
  CheckCircle2,
  PiggyBank,
} from "lucide-react";
import {
  db,
  createId,
  createTimestamps,
  type Budget,
  type Transaction,
  type WishlistItem,
} from "../db/database";
import {
  formatTnd,
  parseTndToMillimes,
  currentMonthIso,
  monthLabel,
} from "../utils/format";
import ConfirmModal from "./ConfirmModal";

const BUDGET_CATEGORIES = [
  "Yarn & Materials",
  "Packaging",
  "Equipment",
  "Marketing",
  "General Operating",
];

function matchCategory(txCategory: string, budgetCategory: string): boolean {
  const a = txCategory.trim().toLowerCase();
  const b = budgetCategory.trim().toLowerCase();
  if (a === b) return true;
  if (b.includes("yarn") && (a.includes("yarn") || a.includes("material") || a.includes("cotton"))) return true;
  if (b.includes("packaging") && (a.includes("pack") || a.includes("box") || a.includes("sticker") || a.includes("card"))) return true;
  if (b.includes("equipment") && (a.includes("tool") || a.includes("hook") || a.includes("equip"))) return true;
  if (b.includes("marketing") && (a.includes("market") || a.includes("ad") || a.includes("promo") || a.includes("photo"))) return true;
  return false;
}

function monthDateRange(yyyyMm: string): { start: string; end: string } {
  const [y, m] = yyyyMm.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    start: `${yyyyMm}-01`,
    end: `${yyyyMm}-${String(lastDay).padStart(2, "0")}`,
  };
}

export default function BudgetTracker() {
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [filterMonth, setFilterMonth] = useState(currentMonthIso());

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Budget | null>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState(BUDGET_CATEGORIES[0]);
  const [periodType, setPeriodType] = useState<"monthly" | "custom">("monthly");
  const [periodMonth, setPeriodMonth] = useState(currentMonthIso());
  const [startDate, setStartDate] = useState(monthDateRange(currentMonthIso()).start);
  const [endDate, setEndDate] = useState(monthDateRange(currentMonthIso()).end);
  const [limit, setLimit] = useState("150");
  const [notes, setNotes] = useState("");

  async function refresh() {
    const [b, tx, wl] = await Promise.all([
      db.budgets.toArray(),
      db.transactions.toArray(),
      db.wishlistItems.toArray(),
    ]);
    setBudgets(b);
    setTransactions(tx);
    setWishlist(wl);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  function openNew() {
    setEditing(null);
    const range = monthDateRange(filterMonth);
    setName(`${BUDGET_CATEGORIES[0]} (${monthLabel(filterMonth)})`);
    setCategory(BUDGET_CATEGORIES[0]);
    setPeriodType("monthly");
    setPeriodMonth(filterMonth);
    setStartDate(range.start);
    setEndDate(range.end);
    setLimit("150");
    setNotes("");
    setShowModal(true);
  }

  function openEdit(b: Budget) {
    setEditing(b);
    setName(b.name);
    setCategory(b.category);
    setPeriodType(b.periodType);
    setPeriodMonth(b.periodMonth ?? filterMonth);
    setStartDate(b.startDate);
    setEndDate(b.endDate);
    setLimit(String(b.limitMillimes / 1000));
    setNotes(b.notes ?? "");
    setShowModal(true);
  }

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const limitMillimes = parseTndToMillimes(limit);
    if (!name.trim() || limitMillimes <= 0) return;

    const range = periodType === "monthly" ? monthDateRange(periodMonth) : { start: startDate, end: endDate };
    const now = createTimestamps();

    if (editing) {
      await db.budgets.update(editing.id, {
        name: name.trim(),
        category,
        periodType,
        periodMonth: periodType === "monthly" ? periodMonth : undefined,
        startDate: range.start,
        endDate: range.end,
        limitMillimes,
        notes: notes.trim() || undefined,
        updatedAt: now.updatedAt,
      });
    } else {
      await db.budgets.add({
        id: createId(),
        name: name.trim(),
        category,
        periodType,
        periodMonth: periodType === "monthly" ? periodMonth : undefined,
        startDate: range.start,
        endDate: range.end,
        limitMillimes,
        notes: notes.trim() || undefined,
        ...now,
      });
    }
    setShowModal(false);
    await refresh();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await db.budgets.delete(deleteTarget.id);
    setDeleteTarget(null);
    await refresh();
  }

  const visibleBudgets = budgets.filter((b) =>
    b.periodType === "monthly" ? b.periodMonth === filterMonth : true
  );

  const totalLimit = visibleBudgets.reduce((s, b) => s + b.limitMillimes, 0);
  const actualForBudget = (b: Budget) =>
    transactions
      .filter(
        (t) =>
          t.type === "expense" &&
          Boolean(t.date) &&
          (t.date ?? "") >= b.startDate &&
          (t.date ?? "") <= b.endDate &&
          matchCategory(t.category, b.category)
      )
      .reduce((s, t) => s + t.amountMillimes, 0);

  const plannedForBudget = (b: Budget) =>
    wishlist
      .filter((w) => {
        if (w.status !== "planned" && w.status !== "researching") return false;
        const catMap: Record<string, string> = {
          "yarn-materials": "Yarn & Materials",
          packaging: "Packaging",
          "tools-equipment": "Equipment",
          "photo-content": "Marketing",
          "display-storage": "General Operating",
        };
        return catMap[w.category] === b.category;
      })
      .reduce((s, w) => s + (w.estimatedPriceMillimes ?? 0), 0);

  const totalActual = visibleBudgets.reduce((s, b) => s + actualForBudget(b), 0);
  const totalPlanned = wishlist
    .filter((w) => w.status === "planned" || w.status === "researching")
    .reduce((s, w) => s + (w.estimatedPriceMillimes ?? 0), 0);

  return (
    <div className="budget-wrap">
      <div className="yarn-section-heading">
        <div>
          <h2>Budget tracker</h2>
          <p>Actual spending pulls live from Finance expenses. Planned wishlist purchases never count as spent.</p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="month"
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            className="inline-month-input"
            aria-label="Filter budget month"
          />
          <button type="button" className="yarn-button yarn-button-primary" onClick={openNew}>
            <Plus size={15} /> Add budget
          </button>
        </div>
      </div>

      <div className="yarn-stats">
        <article className="yarn-stat">
          <span>Allocated budget</span>
          <strong>{formatTnd(totalLimit)}</strong>
          <small>{visibleBudgets.length} active budget{visibleBudgets.length === 1 ? "" : "s"}</small>
        </article>
        <article className="yarn-stat">
          <span>Actual spent</span>
          <strong>{formatTnd(totalActual)}</strong>
          <small>From recorded expense ledger</small>
        </article>
        <article className="yarn-stat yarn-stat-highlight">
          <span>Planned wishlist</span>
          <strong>{formatTnd(totalPlanned)}</strong>
          <small>Estimated — not deducted yet</small>
        </article>
      </div>

      {visibleBudgets.length === 0 ? (
        <div className="yarn-empty">
          <PiggyBank size={30} />
          <h3>No budgets set for {monthLabel(filterMonth)}</h3>
          <p>Create category budgets for yarn, packaging, equipment, marketing, or general costs.</p>
          <button type="button" className="yarn-button yarn-button-primary" onClick={openNew}>
            <Plus size={15} /> Create budget
          </button>
        </div>
      ) : (
        <div className="budget-grid">
          {visibleBudgets.map((b) => {
            const actual = actualForBudget(b);
            const planned = plannedForBudget(b);
            const remaining = b.limitMillimes - actual;
            const pct = b.limitMillimes > 0 ? Math.round((actual / b.limitMillimes) * 100) : 0;
            const state = pct > 100 ? "exceeded" : pct >= 80 ? "warning" : "good";

            return (
              <article key={b.id} className={`panel budget-card ${state}`}>
                <div className="budget-card-top">
                  <div>
                    <span className="yarn-eyebrow">{b.category.toUpperCase()}</span>
                    <h3>{b.name}</h3>
                    <small>{b.startDate} → {b.endDate}</small>
                  </div>
                  <div className="yarn-row-actions">
                    <button type="button" onClick={() => openEdit(b)} aria-label="Edit budget"><Edit3 size={13} /></button>
                    <button type="button" onClick={() => setDeleteTarget(b)} aria-label="Delete budget"><Trash2 size={13} /></button>
                  </div>
                </div>

                <div className="budget-progress-track">
                  <div
                    className={`budget-progress-fill ${state}`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>

                <div className="budget-metrics">
                  <span>Spent: <strong>{formatTnd(actual)}</strong> / {formatTnd(b.limitMillimes)}</span>
                  <span className={`budget-pct ${state}`}>{pct}%</span>
                </div>

                <div className="budget-footer-note">
                  {state === "exceeded" ? (
                    <span className="danger-text"><AlertTriangle size={13} /> Exceeded by {formatTnd(Math.abs(remaining))}</span>
                  ) : state === "warning" ? (
                    <span className="warn-text"><AlertTriangle size={13} /> {formatTnd(remaining)} remaining — approaching limit</span>
                  ) : (
                    <span className="good-text"><CheckCircle2 size={13} /> {formatTnd(remaining)} remaining</span>
                  )}
                  {planned > 0 && <small>Planned wishlist: {formatTnd(planned)}</small>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowModal(false)}>
          <form className="yarn-modal" onSubmit={handleSave} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">BUDGET</span>
                <h2>{editing ? "Edit budget" : "Create budget"}</h2>
              </div>
              <button type="button" onClick={() => setShowModal(false)}><X size={18} /></button>
            </div>
            <label>
              Budget name *
              <input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <div className="yarn-form-grid">
              <label>
                Category
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  {BUDGET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Limit (TND) *
                <input type="number" min="1" step="1" value={limit} onChange={(e) => setLimit(e.target.value)} required />
              </label>
            </div>
            <div className="yarn-choice">
              <button type="button" className={periodType === "monthly" ? "active" : ""} onClick={() => setPeriodType("monthly")}>Monthly</button>
              <button type="button" className={periodType === "custom" ? "active" : ""} onClick={() => setPeriodType("custom")}>Custom dates</button>
            </div>
            {periodType === "monthly" ? (
              <label>
                Month
                <input type="month" value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} required />
              </label>
            ) : (
              <div className="yarn-form-grid">
                <label>
                  Start date
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
                </label>
                <label>
                  End date
                  <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
                </label>
              </div>
            )}
            <label>
              Notes
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </label>
            <div className="yarn-modal-actions">
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" className="yarn-button yarn-button-primary">{editing ? "Save changes" : "Create budget"}</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete budget"
        message={`Delete budget "${deleteTarget?.name ?? ""}"?`}
        confirmLabel="Delete"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
