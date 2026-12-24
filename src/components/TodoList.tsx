import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Plus,
  Check,
  Trash2,
  Edit3,
  GripVertical,
  X,
  CalendarDays,
  Link2,
  ArrowUp,
  ArrowDown,
  History,
} from "lucide-react";
import {
  db,
  createId,
  createTimestamps,
  type Task,
  type Project,
  type Order,
  type CalendarEvent,
} from "../db/database";
import { formatDateShort, logActivity } from "../utils/format";
import ConfirmModal from "./ConfirmModal";

type TodoListProps = {
  compact?: boolean;
  maxItems?: number;
  onChanged?: () => void;
};

const CATEGORY_LABELS: Record<NonNullable<Task["category"]>, string> = {
  business: "Business",
  production: "Production",
  orders: "Orders",
  university: "University",
  personal: "Personal",
};

export default function TodoList({ compact = false, maxItems, onChanged }: TodoListProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);

  const [quickTitle, setQuickTitle] = useState("");
  const [quickPriority, setQuickPriority] = useState<Task["priority"]>("medium");
  const [quickDueDate, setQuickDueDate] = useState("");
  const [quickCategory, setQuickCategory] = useState<NonNullable<Task["category"]>>("business");

  const [showCompleted, setShowCompleted] = useState(false);
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  // Edit modal fields
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editPriority, setEditPriority] = useState<Task["priority"]>("medium");
  const [editDueDate, setEditDueDate] = useState("");
  const [editCategory, setEditCategory] = useState<NonNullable<Task["category"]>>("business");
  const [editProjectId, setEditProjectId] = useState("");
  const [editOrderId, setEditOrderId] = useState("");
  const [editEventId, setEditEventId] = useState("");

  async function refresh() {
    const [t, p, o, e] = await Promise.all([
      db.tasks.toArray(),
      db.projects.toArray(),
      db.orders.toArray(),
      db.calendarEvents.toArray(),
    ]);
    t.sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999) || b.createdAt.localeCompare(a.createdAt));
    setTasks(t);
    setProjects(p);
    setOrders(o);
    setEvents(e);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  async function handleQuickAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    const now = createTimestamps();
    const minOrder = tasks.reduce((min, t) => Math.min(min, t.sortOrder ?? 0), 0);
    const fresh: Task = {
      id: createId(),
      title: quickTitle.trim(),
      status: "todo",
      priority: quickPriority,
      dueDate: quickDueDate || undefined,
      category: quickCategory,
      sortOrder: minOrder - 1,
      ...now,
    };
    await db.tasks.add(fresh);
    await logActivity("create", "task", `Added task "${fresh.title}"`, fresh.id);
    setQuickTitle("");
    setQuickDueDate("");
    await refresh();
    onChanged?.();
  }

  async function toggleDone(task: Task) {
    const isDone = task.status === "done";
    await db.tasks.update(task.id, {
      status: isDone ? "todo" : "done",
      completedAt: isDone ? undefined : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await refresh();
    onChanged?.();
  }

  function openEdit(task: Task) {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditDesc(task.description ?? "");
    setEditPriority(task.priority);
    setEditDueDate(task.dueDate ?? "");
    setEditCategory(task.category ?? "business");
    setEditProjectId(task.projectId ?? "");
    setEditOrderId(task.orderId ?? "");
    setEditEventId(task.calendarEventId ?? "");
  }

  async function saveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingTask || !editTitle.trim()) return;
    await db.tasks.update(editingTask.id, {
      title: editTitle.trim(),
      description: editDesc.trim() || undefined,
      priority: editPriority,
      dueDate: editDueDate || undefined,
      category: editCategory,
      projectId: editProjectId || undefined,
      orderId: editOrderId || undefined,
      calendarEventId: editEventId || undefined,
      updatedAt: new Date().toISOString(),
    });
    setEditingTask(null);
    await refresh();
    onChanged?.();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await db.tasks.delete(deleteTarget.id);
    setDeleteTarget(null);
    await refresh();
    onChanged?.();
  }

  async function reorderTasks(sourceId: string, targetId: string) {
    const active = tasks.filter((t) => t.status !== "done");
    const fromIdx = active.findIndex((t) => t.id === sourceId);
    const toIdx = active.findIndex((t) => t.id === targetId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;

    const reordered = [...active];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);

    await db.transaction("rw", db.tasks, async () => {
      await Promise.all(
        reordered.map((t, idx) =>
          db.tasks.update(t.id, { sortOrder: idx, updatedAt: new Date().toISOString() })
        )
      );
    });
    await refresh();
  }

  const activeTasks = tasks.filter(
    (t) =>
      t.status !== "done" &&
      (filterCategory === "all" || (t.category ?? "business") === filterCategory)
  );
  const completedTasks = tasks.filter(
    (t) =>
      t.status === "done" &&
      (filterCategory === "all" || (t.category ?? "business") === filterCategory)
  );

  const displayActive = maxItems ? activeTasks.slice(0, maxItems) : activeTasks;

  return (
    <div className={`todo-widget ${compact ? "compact" : ""}`}>
      <form className="todo-quick-add" onSubmit={handleQuickAdd}>
        <input
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder="Quick add a task..."
          aria-label="New task title"
        />
        {!compact && (
          <>
            <select
              value={quickCategory}
              onChange={(e) => setQuickCategory(e.target.value as NonNullable<Task["category"]>)}
              aria-label="Task category"
            >
              {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                <option key={val} value={val}>{label}</option>
              ))}
            </select>
            <select
              value={quickPriority}
              onChange={(e) => setQuickPriority(e.target.value as Task["priority"])}
              aria-label="Task priority"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
            <input
              type="date"
              value={quickDueDate}
              onChange={(e) => setQuickDueDate(e.target.value)}
              aria-label="Due date"
            />
          </>
        )}
        <button type="submit" className="yarn-button yarn-button-primary" style={{ minHeight: 38 }}>
          <Plus size={15} /> {compact ? "Add" : "Add task"}
        </button>
      </form>

      {!compact && (
        <div className="todo-filter-bar">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`filter-chip ${filterCategory === "all" ? "active" : ""}`}
              onClick={() => setFilterCategory("all")}
            >
              All ({tasks.filter((t) => t.status !== "done").length})
            </button>
            {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`filter-chip ${filterCategory === val ? "active" : ""}`}
                onClick={() => setFilterCategory(val)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="yarn-text-button"
            onClick={() => setShowCompleted((v) => !v)}
          >
            <History size={14} style={{ verticalAlign: "middle", marginRight: 4 }} />
            {showCompleted ? "Hide completed" : `Completed (${completedTasks.length})`}
          </button>
        </div>
      )}

      <div className="todo-list-rows">
        {displayActive.length === 0 ? (
          <div className="todo-empty">Nothing pending right now — enjoy the calm!</div>
        ) : (
          displayActive.map((task, idx) => {
            const linkedProject = task.projectId ? projects.find((p) => p.id === task.projectId) : undefined;
            const linkedOrder = task.orderId ? orders.find((o) => o.id === task.orderId) : undefined;
            const linkedEvent = task.calendarEventId ? events.find((ev) => ev.id === task.calendarEventId) : undefined;
            const isOverdue = Boolean(task.dueDate && task.dueDate < new Date().toISOString().slice(0, 10));

            return (
              <div
                key={task.id}
                className={`todo-item priority-${task.priority}`}
                draggable={!compact}
                onDragStart={() => setDragId(task.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragId && dragId !== task.id) {
                    void reorderTasks(dragId, task.id);
                  }
                  setDragId(null);
                }}
              >
                {!compact && <GripVertical size={14} className="drag-handle-icon" />}
                <button
                  type="button"
                  className="todo-checkbox"
                  onClick={() => void toggleDone(task)}
                  aria-label={`Mark "${task.title}" as done`}
                />
                <div className="todo-body">
                  <strong>{task.title}</strong>
                  <div className="todo-meta">
                    <span className={`meta-label priority-text-${task.priority}`}>{task.priority}</span>
                    {task.category && <span>{CATEGORY_LABELS[task.category]}</span>}
                    {task.dueDate && (
                      <span className={isOverdue ? "overdue-text" : ""}>
                        <CalendarDays size={11} /> {formatDateShort(task.dueDate)}
                        {isOverdue ? " (overdue)" : ""}
                      </span>
                    )}
                    {linkedProject && <span><Link2 size={11} /> {linkedProject.name}</span>}
                    {linkedOrder && <span><Link2 size={11} /> {linkedOrder.orderNumber}</span>}
                    {linkedEvent && <span><Link2 size={11} /> {linkedEvent.title}</span>}
                  </div>
                </div>
                {!compact && (
                  <div className="todo-actions">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => idx > 0 && void reorderTasks(task.id, displayActive[idx - 1].id)}
                      aria-label="Move up"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === displayActive.length - 1}
                      onClick={() => idx < displayActive.length - 1 && void reorderTasks(task.id, displayActive[idx + 1].id)}
                      aria-label="Move down"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button type="button" onClick={() => openEdit(task)} aria-label="Edit task">
                      <Edit3 size={13} />
                    </button>
                    <button type="button" onClick={() => setDeleteTarget(task)} aria-label="Delete task">
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {!compact && showCompleted && completedTasks.length > 0 && (
        <div className="todo-completed-section">
          <div className="eyebrow" style={{ marginBottom: 8 }}>COMPLETED HISTORY</div>
          <div className="todo-list-rows">
            {completedTasks.map((task) => (
              <div key={task.id} className="todo-item is-done">
                <button
                  type="button"
                  className="todo-checkbox checked"
                  onClick={() => void toggleDone(task)}
                  aria-label={`Restore "${task.title}"`}
                >
                  <Check size={12} />
                </button>
                <div className="todo-body">
                  <strong>{task.title}</strong>
                  <div className="todo-meta">
                    {task.completedAt && <span>Completed {formatDateShort(task.completedAt)}</span>}
                  </div>
                </div>
                <div className="todo-actions">
                  <button type="button" onClick={() => setDeleteTarget(task)} aria-label="Delete completed task">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {editingTask && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setEditingTask(null)}>
          <form className="yarn-modal" onSubmit={saveEdit} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">EDIT TASK</span>
                <h2>Update task details</h2>
              </div>
              <button type="button" onClick={() => setEditingTask(null)}><X size={18} /></button>
            </div>
            <label>
              Title *
              <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required />
            </label>
            <label>
              Description
              <textarea value={editDesc} onChange={(e) => setEditDesc(e.target.value)} rows={2} />
            </label>
            <div className="yarn-form-grid">
              <label>
                Category
                <select value={editCategory} onChange={(e) => setEditCategory(e.target.value as NonNullable<Task["category"]>)}>
                  {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                  ))}
                </select>
              </label>
              <label>
                Priority
                <select value={editPriority} onChange={(e) => setEditPriority(e.target.value as Task["priority"])}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>
            </div>
            <label>
              Due date
              <input type="date" value={editDueDate} onChange={(e) => setEditDueDate(e.target.value)} />
            </label>
            <div className="yarn-form-grid">
              <label>
                Link Project
                <select value={editProjectId} onChange={(e) => setEditProjectId(e.target.value)}>
                  <option value="">None</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label>
                Link Custom Order
                <select value={editOrderId} onChange={(e) => setEditOrderId(e.target.value)}>
                  <option value="">None</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>{o.orderNumber}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Link Calendar Event
              <select value={editEventId} onChange={(e) => setEditEventId(e.target.value)}>
                <option value="">None</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.title} ({ev.date})</option>
                ))}
              </select>
            </label>
            <div className="yarn-modal-actions">
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setEditingTask(null)}>Cancel</button>
              <button type="submit" className="yarn-button yarn-button-primary">Save changes</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete task"
        message={`Remove "${deleteTarget?.title ?? ""}" from your to-do list?`}
        confirmLabel="Delete"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
