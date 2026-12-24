import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type Task,
} from "../db/database";
import {
  CalendarDays,
  Plus,
  RefreshCw,
  X,
  CheckCircle2,
} from "lucide-react";

export default function PlannerTasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Task["priority"]>("medium");
  const [dueDate, setDueDate] = useState("");

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);
    try {
      const items = await db.tasks.toArray();
      setTasks(items);
    } catch (err) {
      console.error(err);
      setError("Could not load tasks.");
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
    if (!title.trim()) {
      setError("Task title is required.");
      return;
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const task: Task = {
        id: createId(),
        title: title.trim(),
        description: description.trim() || undefined,
        status: "todo",
        priority,
        dueDate: dueDate || undefined,
        ...now,
      };
      await db.tasks.add(task);
      setTitle("");
      setDescription("");
      setDueDate("");
      setShowModal(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not save task.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(task: Task) {
    const nextStatus: Task["status"] =
      task.status === "todo" ? "in-progress" : task.status === "in-progress" ? "done" : "todo";
    await db.tasks.update(task.id, {
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });
    await refresh();
  }

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / PLANNER</span>
          <h1>Planner & tasks</h1>
          <p>Plans, production tasks, deadlines, and schedule management.</p>
        </div>

        <div className="yarn-heading-actions">
          <button className="yarn-button yarn-button-secondary" onClick={() => void refresh()} type="button">
            <RefreshCw size={16} />
          </button>
          <button className="yarn-button yarn-button-primary" onClick={() => setShowModal(true)} type="button">
            <Plus size={17} /> Add task
          </button>
        </div>
      </header>

      {error && (
        <div className="yarn-error" role="alert">
          {error}
          <button onClick={() => setError("")} type="button"><X size={16} /></button>
        </div>
      )}

      {loading ? (
        <div className="yarn-empty">Loading tasks...</div>
      ) : tasks.length === 0 ? (
        <div className="yarn-empty">
          <CalendarDays size={32} />
          <h3>No tasks scheduled</h3>
          <p>Add your first production or business task to stay on track.</p>
          <button className="yarn-button yarn-button-primary" onClick={() => setShowModal(true)} type="button">
            <Plus size={16} /> Add task
          </button>
        </div>
      ) : (
        <div className="yarn-list">
          {tasks.map((t) => (
            <article className="yarn-row" key={t.id}>
              <div className="yarn-swatch" aria-hidden="true">
                <CheckCircle2 size={18} style={{ margin: "10px", color: t.status === "done" ? "#16a34a" : "var(--purple)" }} />
              </div>
              <div className="yarn-row-main">
                <strong>{t.title}</strong>
                <p>{t.description ?? "No description"}</p>
                <small>Priority: {t.priority} · Status: <span style={{ textTransform: "uppercase", fontWeight: 700 }}>{t.status}</span> {t.dueDate ? `· Due: ${t.dueDate}` : ""}</small>
              </div>
              <div className="yarn-row-actions">
                <button type="button" onClick={() => void toggleStatus(t)}>
                  Cycle Status
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {showModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowModal(false)}>
          <form className="yarn-modal" onSubmit={handleSave} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">PLANNER</span>
                <h2>Add new task</h2>
              </div>
              <button type="button" onClick={() => setShowModal(false)}><X size={19} /></button>
            </div>

            <label>
              Task Title *
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Restock cotton yarn for scoops" required />
            </label>
            <div className="yarn-form-grid">
              <label>
                Priority
                <select value={priority} onChange={(e) => setPriority(e.target.value as Task["priority"])}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>
              <label>
                Due Date
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </label>
            </div>
            <label>
              Description
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Task details..." rows={2} />
            </label>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">{saving ? "Saving..." : "Save task"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
