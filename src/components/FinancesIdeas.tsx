import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Wallet,
  Plus,
  RefreshCw,
  X,
  Lightbulb,
  TrendingUp,
  PiggyBank,
  Trash2,
  Edit3,
  Download,
} from "lucide-react";
import {
  db,
  createId,
  createTimestamps,
  type Transaction,
  type ScoopOrder,
  type Order,
  type CustomOrder,
} from "../db/database";
import { formatTnd, parseTndToMillimes, todayIso, logActivity } from "../utils/format";
import { playAtelierSound } from "../utils/lolaAssets";
import IncomeTracker from "./IncomeTracker";
import BudgetTracker from "./BudgetTracker";
import InspirationWishlist from "./InspirationWishlist";
import ConfirmModal from "./ConfirmModal";
import AtelierAnalytics from "./AtelierAnalytics";
import { AtelierAnimatedNumber, LolaMoment } from "./AtelierMotion";

type FinancesTab = "ledger" | "income" | "budget" | "ideas";

export default function FinancesIdeas({ initialTab = "ledger" }: { initialTab?: FinancesTab }) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [scoopOrders, setScoopOrders] = useState<ScoopOrder[]>([]);
  const [regularOrders, setRegularOrders] = useState<Order[]>([]);
  const [customOrders, setCustomOrders] = useState<CustomOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<FinancesTab>(initialTab);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);

  const [type, setType] = useState<Transaction["type"]>("income");
  const [category, setCategory] = useState("Mystery Scoop Sales");
  const [orderType, setOrderType] = useState<NonNullable<Transaction["orderType"]>>("scoop");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("50");
  const [date, setDate] = useState(todayIso());

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);
    try {
      const [items, sOrders, rOrders, cOrders] = await Promise.all([
        db.transactions.toArray(),
        db.scoopOrders.toArray(),
        db.orders.toArray(),
        db.customOrders.toArray(),
      ]);
      items.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.createdAt.localeCompare(a.createdAt));
      setTransactions(items);
      setScoopOrders(sOrders);
      setRegularOrders(rOrders);
      setCustomOrders(cOrders);
    } catch (err) {
      console.error(err);
      setError("Could not load transactions.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }

  function exportLedgerCsv() {
    const header = ["Date", "Type", "Category", "Description", "Payment Method", "Amount (TND)"];
    const escape = (v: string) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const rows = transactions.map((t) => [
      t.date ?? "",
      t.type,
      t.category,
      t.description,
      t.paymentMethod ?? "",
      ((t.amountMillimes || 0) / 1000).toFixed(3),
    ]);
    const csv = [header, ...rows].map((r) => r.map(escape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `loopi-ledger-${todayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    playAtelierSound("save");
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh(false);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  function openNew() {
    setEditing(null);
    setType("income");
    setCategory("Mystery Scoop Sales");
    setOrderType("scoop");
    setPaymentMethod("Cash");
    setDescription("");
    setAmount("50");
    setDate(todayIso());
    setShowModal(true);
  }

  function openEdit(tx: Transaction) {
    setEditing(tx);
    setType(tx.type);
    setCategory(tx.category);
    setOrderType(tx.orderType ?? "other");
    setPaymentMethod(tx.paymentMethod ?? "Cash");
    setDescription(tx.description);
    setAmount(String(tx.amountMillimes / 1000));
    setDate(tx.date ?? "");
    setShowModal(true);
  }

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const amt = parseTndToMillimes(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError("Enter a valid transaction amount.");
      return;
    }
    if (!description.trim()) {
      setError("Description is required.");
      return;
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      if (editing) {
        await db.transactions.update(editing.id, {
          type,
          category: category.trim(),
          orderType: type === "income" ? orderType : undefined,
          paymentMethod,
          description: description.trim(),
          amountMillimes: amt,
          date: date || todayIso(),
          updatedAt: now.updatedAt,
        });
      } else {
        const tx: Transaction = {
          id: createId(),
          type,
          category: category.trim(),
          orderType: type === "income" ? orderType : undefined,
          paymentMethod,
          description: description.trim(),
          amountMillimes: amt,
          date: date || todayIso(),
          ...now,
        };
        await db.transactions.add(tx);
        await logActivity("create", "transaction", `Recorded ${type}: ${tx.description}`, tx.id);
      }
      setShowModal(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not save transaction.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await db.transactions.delete(deleteTarget.id);
    setDeleteTarget(null);
    await refresh();
  }

  const totalIncome = transactions
    .filter((t) => t.type === "income")
    .reduce((sum, t) => sum + t.amountMillimes, 0);

  const totalExpense = transactions
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + t.amountMillimes, 0);

  const netProfit = totalIncome - totalExpense;

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / BUSINESS</span>
          <h1>Finances, budgets & ideas</h1>
          <p>Unified ledger, income analytics, category budgets, and your idea garden & wishlist.</p>
        </div>

        <div className="yarn-heading-actions">
          <button className="yarn-button yarn-button-secondary" onClick={() => void refresh()} type="button">
            <RefreshCw size={16} />
          </button>
          {tab === "ledger" && (
            <button className="yarn-button yarn-button-primary" onClick={openNew} type="button">
              <Plus size={17} /> Add transaction
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="yarn-error" role="alert">
          {error}
          <button onClick={() => setError("")} type="button"><X size={16} /></button>
        </div>
      )}

      <div className="yarn-tabs">
        <button className={tab === "ledger" ? "active" : ""} onClick={() => setTab("ledger")} type="button">
          <Wallet size={16} /> Ledger
        </button>
        <button className={tab === "income" ? "active" : ""} onClick={() => setTab("income")} type="button">
          <TrendingUp size={16} /> Income tracker
        </button>
        <button className={tab === "budget" ? "active" : ""} onClick={() => setTab("budget")} type="button">
          <PiggyBank size={16} /> Budget tracker
        </button>
        <button className={tab === "ideas" ? "active" : ""} onClick={() => setTab("ideas")} type="button">
          <Lightbulb size={16} /> Idea garden
        </button>
      </div>

      {tab === "ledger" && (
        <>
          <div className="yarn-stats">
            <article className="yarn-stat">
              <span>Total income</span>
              <strong><AtelierAnimatedNumber value={totalIncome} format={formatTnd} /></strong>
              <small>Collected revenue</small>
            </article>
            <article className="yarn-stat">
              <span>Total expenses</span>
              <strong><AtelierAnimatedNumber value={totalExpense} format={formatTnd} /></strong>
              <small>Yarn, packaging & supplies</small>
            </article>
            <article className="yarn-stat yarn-stat-highlight">
              <span>Net profit</span>
              <strong><AtelierAnimatedNumber value={netProfit} format={formatTnd} /></strong>
              <small>Income minus expenses</small>
            </article>
          </div>

          <div style={{ margin: "16px 0" }}>
            <AtelierAnalytics
              transactions={transactions}
              scoopOrders={scoopOrders}
              regularOrders={regularOrders}
              customOrders={customOrders}
            />
          </div>

          {transactions.length > 0 && (
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
              <button type="button" className="yarn-button yarn-button-secondary" onClick={exportLedgerCsv}>
                <Download size={14} /> Export CSV ledger
              </button>
            </div>
          )}

          {loading ? (
            <div className="yarn-empty">Loading transactions...</div>
          ) : transactions.length === 0 ? (
            <div className="panel atelier-empty-lola">
              <LolaMoment poseId="pose-02" size={92} mood="float" alt="Lola hugging yarn" />
              <h3>No financial transactions recorded</h3>
              <p>Add your first income or expense transaction to unlock live studio charts and margin tracking.</p>
              <button className="yarn-button yarn-button-primary" onClick={openNew} type="button">
                <Plus size={15} /> Add transaction
              </button>
            </div>
          ) : (
            <div className="yarn-list">
              {transactions.map((tx) => (
                <article className="yarn-row" key={tx.id}>
                  <div
                    className="yarn-swatch"
                    aria-hidden="true"
                    style={{
                      display: "grid",
                      placeItems: "center",
                      background: tx.type === "income" ? "#dcfce7" : "#fee2e2",
                    }}
                  >
                    <Wallet size={17} style={{ color: tx.type === "income" ? "#16a34a" : "#dc2626" }} />
                  </div>
                  <div className="yarn-row-main">
                    <strong>{tx.description}</strong>
                    <p>
                      Category: {tx.category} · Date: {tx.date ?? "Unknown date"}
                      {tx.paymentMethod ? ` · ${tx.paymentMethod}` : ""}
                    </p>
                  </div>
                  <div className="yarn-row-stock">
                    <strong style={{ color: tx.type === "income" ? "#16a34a" : "#dc2626" }}>
                      {tx.type === "income" ? "+" : "-"}
                      {formatTnd(tx.amountMillimes)}
                    </strong>
                    <small>{tx.type}</small>
                  </div>
                  <div className="yarn-row-actions">
                    <button type="button" onClick={() => openEdit(tx)} aria-label="Edit transaction">
                      <Edit3 size={13} />
                    </button>
                    <button type="button" onClick={() => setDeleteTarget(tx)} aria-label="Delete transaction">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "income" && <IncomeTracker />}
      {tab === "budget" && <BudgetTracker />}
      {tab === "ideas" && <InspirationWishlist embedded />}

      {showModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowModal(false)}>
          <form className="yarn-modal" onSubmit={handleSave} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">FINANCES</span>
                <h2>{editing ? "Edit transaction" : "Add financial transaction"}</h2>
              </div>
              <button type="button" onClick={() => setShowModal(false)}><X size={19} /></button>
            </div>

            <div className="yarn-form-grid">
              <label>
                Type
                <select value={type} onChange={(e) => setType(e.target.value as Transaction["type"])}>
                  <option value="income">Income</option>
                  <option value="expense">Expense</option>
                </select>
              </label>
              <label>
                Category
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder={type === "income" ? "e.g. Mystery Scoop Sales" : "e.g. Yarn & Materials, Packaging"}
                  required
                />
              </label>
            </div>
            {type === "income" && (
              <div className="yarn-form-grid">
                <label>
                  Income Source
                  <select value={orderType} onChange={(e) => setOrderType(e.target.value as NonNullable<Transaction["orderType"]>)}>
                    <option value="scoop">Mystery scoop</option>
                    <option value="custom">Custom order</option>
                    <option value="ready-made">Ready-made product</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label>
                  Payment method
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="D17">D17</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
              </div>
            )}
            <label>
              Description *
              <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Cotton yarn restock from supplier" required />
            </label>
            <div className="yarn-form-grid">
              <label>
                Amount (TND) *
                <input type="number" min="0.1" step="0.5" value={amount} onChange={(e) => setAmount(e.target.value)} required />
              </label>
              <label>
                Date
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </label>
            </div>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">
                {saving ? "Saving..." : editing ? "Save changes" : "Save transaction"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete transaction"
        message={`Delete "${deleteTarget?.description ?? ""}" from your ledger?`}
        confirmLabel="Delete"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
