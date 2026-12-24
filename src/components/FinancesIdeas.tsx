import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type Transaction,
} from "../db/database";
import {
  Wallet,
  Plus,
  RefreshCw,
  X,
  Lightbulb,
} from "lucide-react";

export default function FinancesIdeas() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"finances" | "ideas">("finances");
  const [showModal, setShowModal] = useState(false);

  const [type, setType] = useState<Transaction["type"]>("income");
  const [category, setCategory] = useState("Mystery Scoop Sales");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("50");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);
    try {
      const items = await db.transactions.toArray();
      setTransactions(items);
    } catch (err) {
      console.error(err);
      setError("Could not load transactions.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh(false);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const amt = Math.round(Number(amount) * 1000);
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
      const tx: Transaction = {
        id: createId(),
        type,
        category: category.trim(),
        description: description.trim(),
        amountMillimes: amt,
        date: date || new Date().toISOString().slice(0, 10),
        ...now,
      };
      await db.transactions.add(tx);
      setDescription("");
      setAmount("50");
      setShowModal(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not save transaction.");
    } finally {
      setSaving(false);
    }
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
          <h1>Finances & idea garden</h1>
          <p>Money in, expenses, profit summaries, and future creative ideas.</p>
        </div>

        <div className="yarn-heading-actions">
          <button className="yarn-button yarn-button-secondary" onClick={() => void refresh()} type="button">
            <RefreshCw size={16} />
          </button>
          {tab === "finances" && (
            <button className="yarn-button yarn-button-primary" onClick={() => setShowModal(true)} type="button">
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
        <button
          className={tab === "finances" ? "active" : ""}
          onClick={() => setTab("finances")}
          type="button"
        >
          <Wallet size={16} /> Finances
        </button>
        <button
          className={tab === "ideas" ? "active" : ""}
          onClick={() => setTab("ideas")}
          type="button"
        >
          <Lightbulb size={16} /> Idea Garden
        </button>
      </div>

      {tab === "finances" ? (
        <>
          <div className="yarn-stats">
            <article className="yarn-stat">
              <span>Total income</span>
              <strong>{totalIncome / 1000} TND</strong>
              <small>Recorded revenue</small>
            </article>
            <article className="yarn-stat">
              <span>Total expenses</span>
              <strong>{totalExpense / 1000} TND</strong>
              <small>Yarn & materials</small>
            </article>
            <article className="yarn-stat yarn-stat-highlight">
              <span>Net profit</span>
              <strong>{netProfit / 1000} TND</strong>
              <small>Income minus expenses</small>
            </article>
          </div>

          {loading ? (
            <div className="yarn-empty">Loading transactions...</div>
          ) : transactions.length === 0 ? (
            <div className="yarn-empty">
              <Wallet size={32} />
              <h3>No financial transactions recorded</h3>
              <p>Add your first income or expense transaction to track profitability.</p>
            </div>
          ) : (
            <div className="yarn-list" style={{ marginTop: 20 }}>
              {transactions.map((tx) => (
                <article className="yarn-row" key={tx.id}>
                  <div className="yarn-swatch" aria-hidden="true" style={{ background: tx.type === "income" ? "#dcfce7" : "#fee2e2" }}>
                    <Wallet size={18} style={{ margin: "10px", color: tx.type === "income" ? "#16a34a" : "#dc2626" }} />
                  </div>
                  <div className="yarn-row-main">
                    <strong>{tx.description}</strong>
                    <p>Category: {tx.category} · Date: {tx.date}</p>
                  </div>
                  <div className="yarn-row-stock">
                    <strong style={{ color: tx.type === "income" ? "#16a34a" : "#dc2626" }}>
                      {tx.type === "income" ? "+" : "-"}{tx.amountMillimes / 1000} TND
                    </strong>
                    <small>{tx.type}</small>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="yarn-empty">
          <Lightbulb size={32} />
          <h3>Idea Garden is in bloom</h3>
          <p>Future crochet product concepts, colorway tests, and marketing ideas.</p>
        </div>
      )}

      {showModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowModal(false)}>
          <form className="yarn-modal" onSubmit={handleSave} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">FINANCES</span>
                <h2>Add financial transaction</h2>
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
                <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Mystery Scoop Sales, Yarn Purchase" required />
              </label>
            </div>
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
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">{saving ? "Saving..." : "Save transaction"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
