import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  X,
  Trash2,
  CalendarDays,
  Clock3,
} from "lucide-react";
import {
  db,
  createId,
  createTimestamps,
  type CalendarEvent,
  type CalendarEventCategory,
  type Task,
  type Order,
  type ScoopOrder,
  type Project,
} from "../db/database";
import { todayIso, addDaysIso, formatDateLong, logActivity } from "../utils/format";
import ConfirmModal from "./ConfirmModal";

type ViewMode = "month" | "week" | "day";

type UnifiedItem = {
  id: string;
  source: "event" | "task" | "order" | "scoop" | "project";
  title: string;
  date: string;
  startTime?: string;
  category: CalendarEventCategory;
  color: string;
  editable: boolean;
  draggable: boolean;
  rawEvent?: CalendarEvent;
  rawTask?: Task;
  detailText?: string;
};

const CATEGORY_META: Record<CalendarEventCategory, { label: string; color: string }> = {
  task: { label: "Tasks", color: "#9270b3" },
  order: { label: "Orders", color: "#c96f98" },
  production: { label: "Production", color: "#5f8c7a" },
  launch: { label: "Launches", color: "#d19338" },
  university: { label: "University", color: "#5c7cb8" },
  personal: { label: "Personal", color: "#a47db8" },
  business: { label: "Business", color: "#6d4e85" },
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function CalendarWorkspace() {
  const [viewMode, setViewMode] = useState<ViewMode>("month");
  const [anchorDate, setAnchorDate] = useState(todayIso());
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<CalendarEventCategory | "all">("all");

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [scoopOrders, setScoopOrders] = useState<ScoopOrder[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);

  const [showModal, setShowModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [inspectItem, setInspectItem] = useState<UnifiedItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CalendarEvent | null>(null);
  const [draggedItem, setDraggedItem] = useState<UnifiedItem | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  // Event form
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayIso());
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [category, setCategory] = useState<CalendarEventCategory>("business");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");

  async function refresh() {
    const [ev, t, o, so, p] = await Promise.all([
      db.calendarEvents.toArray(),
      db.tasks.toArray(),
      db.orders.toArray(),
      db.scoopOrders.toArray(),
      db.projects.toArray(),
    ]);
    setEvents(ev);
    setTasks(t);
    setOrders(o);
    setScoopOrders(so);
    setProjects(p);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const unified: UnifiedItem[] = [
    ...events.map((ev) => ({
      id: `event-${ev.id}`,
      source: "event" as const,
      title: ev.title,
      date: ev.date,
      startTime: ev.startTime,
      category: ev.category,
      color: ev.color ?? CATEGORY_META[ev.category].color,
      editable: true,
      draggable: true,
      rawEvent: ev,
      detailText: ev.description,
    })),
    ...tasks
      .filter((t) => Boolean(t.dueDate) && t.status !== "done")
      .map((t) => ({
        id: `task-${t.id}`,
        source: "task" as const,
        title: `Task: ${t.title}`,
        date: t.dueDate!,
        category: (t.category === "university" || t.category === "personal" || t.category === "production" ? t.category : "task") as CalendarEventCategory,
        color: CATEGORY_META.task.color,
        editable: false,
        draggable: true,
        rawTask: t,
        detailText: t.description ?? `Priority: ${t.priority}`,
      })),
    ...orders
      .filter((o) => Boolean(o.deadline) && o.status !== "delivered" && o.status !== "cancelled")
      .map((o) => ({
        id: `order-${o.id}`,
        source: "order" as const,
        title: `Order ${o.orderNumber}`,
        date: o.deadline!,
        category: "order" as const,
        color: CATEGORY_META.order.color,
        editable: false,
        draggable: false,
        detailText: `Status: ${o.status}`,
      })),
    ...scoopOrders
      .filter((o) => Boolean(o.deadline) && o.status !== "completed" && o.status !== "cancelled")
      .map((o) => ({
        id: `scoop-${o.id}`,
        source: "scoop" as const,
        title: `Scoop ${o.orderNumber}`,
        date: o.deadline!,
        category: "order" as const,
        color: "#b06ca5",
        editable: false,
        draggable: false,
        detailText: `Scoop deadline · Status: ${o.status}`,
      })),
    ...projects
      .filter((p) => Boolean(p.deadline) && p.status !== "completed" && p.status !== "archived")
      .map((p) => ({
        id: `project-${p.id}`,
        source: "project" as const,
        title: `Project: ${p.name}`,
        date: p.deadline!,
        category: "production" as const,
        color: CATEGORY_META.production.color,
        editable: false,
        draggable: false,
        detailText: `Status: ${p.status}`,
      })),
  ].filter((item) => {
    const matchesCat = activeCategory === "all" || item.category === activeCategory;
    const q = search.trim().toLowerCase();
    const matchesQ = !q || item.title.toLowerCase().includes(q) || (item.detailText ?? "").toLowerCase().includes(q);
    return matchesCat && matchesQ;
  });

  function openNewEvent(defaultDate?: string) {
    setEditingEvent(null);
    setTitle("");
    setDate(defaultDate ?? anchorDate);
    setStartTime("");
    setEndTime("");
    setCategory("business");
    setDescription("");
    setNotes("");
    setShowModal(true);
  }

  function openEditEvent(ev: CalendarEvent) {
    setEditingEvent(ev);
    setTitle(ev.title);
    setDate(ev.date);
    setStartTime(ev.startTime ?? "");
    setEndTime(ev.endTime ?? "");
    setCategory(ev.category);
    setDescription(ev.description ?? "");
    setNotes(ev.notes ?? "");
    setInspectItem(null);
    setShowModal(true);
  }

  async function saveEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim() || !date) return;
    const now = createTimestamps();
    if (editingEvent) {
      await db.calendarEvents.update(editingEvent.id, {
        title: title.trim(),
        date,
        startTime: startTime || undefined,
        endTime: endTime || undefined,
        category,
        color: CATEGORY_META[category].color,
        description: description.trim() || undefined,
        notes: notes.trim() || undefined,
        updatedAt: now.updatedAt,
      });
      await logActivity("update", "calendarEvent", `Updated event "${title.trim()}"`, editingEvent.id);
    } else {
      const fresh: CalendarEvent = {
        id: createId(),
        title: title.trim(),
        date,
        startTime: startTime || undefined,
        endTime: endTime || undefined,
        category,
        color: CATEGORY_META[category].color,
        description: description.trim() || undefined,
        notes: notes.trim() || undefined,
        ...now,
      };
      await db.calendarEvents.add(fresh);
      await logActivity("create", "calendarEvent", `Added event "${fresh.title}"`, fresh.id);
    }
    setShowModal(false);
    await refresh();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await db.calendarEvents.delete(deleteTarget.id);
    setDeleteTarget(null);
    setInspectItem(null);
    await refresh();
  }

  async function handleDropOnDate(targetDate: string) {
    setDragOverDate(null);
    if (!draggedItem || draggedItem.date === targetDate) {
      setDraggedItem(null);
      return;
    }
    if (draggedItem.source === "event" && draggedItem.rawEvent) {
      await db.calendarEvents.update(draggedItem.rawEvent.id, {
        date: targetDate,
        updatedAt: new Date().toISOString(),
      });
    } else if (draggedItem.source === "task" && draggedItem.rawTask) {
      await db.tasks.update(draggedItem.rawTask.id, {
        dueDate: targetDate,
        updatedAt: new Date().toISOString(),
      });
    }
    setDraggedItem(null);
    await refresh();
  }

  function shiftAnchor(dir: -1 | 1) {
    if (viewMode === "day") {
      setAnchorDate(addDaysIso(anchorDate, dir));
    } else if (viewMode === "week") {
      setAnchorDate(addDaysIso(anchorDate, dir * 7));
    } else {
      const [y, m] = anchorDate.split("-").map(Number);
      const next = new Date(y, m - 1 + dir, 1);
      setAnchorDate(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-01`);
    }
  }

  function buildMonthCells(): { date: string; inMonth: boolean; dayNum: number }[] {
    const [y, m] = anchorDate.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const startOffset = first.getDay();
    const startDate = addDaysIso(`${y}-${String(m).padStart(2, "0")}-01`, -startOffset);
    return Array.from({ length: 42 }).map((_, i) => {
      const d = addDaysIso(startDate, i);
      const [cy, cm, cd] = d.split("-").map(Number);
      return { date: d, inMonth: cy === y && cm === m, dayNum: cd };
    });
  }

  function buildWeekDates(): string[] {
    const [y, m, d] = anchorDate.split("-").map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    const sunday = addDaysIso(anchorDate, -dow);
    return Array.from({ length: 7 }).map((_, i) => addDaysIso(sunday, i));
  }

  const [ay, am] = anchorDate.split("-").map(Number);
  const headingLabel =
    viewMode === "month"
      ? new Date(ay, am - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })
      : viewMode === "week"
      ? `Week of ${formatDateLong(buildWeekDates()[0])}`
      : formatDateLong(anchorDate);

  const today = todayIso();

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / CALENDAR</span>
          <h1>Studio calendar</h1>
          <p>Drag tasks or events between dates to reschedule deadlines directly in your local workspace.</p>
        </div>
        <div className="yarn-heading-actions">
          <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setAnchorDate(today)}>
            Today
          </button>
          <button type="button" className="yarn-button yarn-button-primary" onClick={() => openNewEvent(anchorDate)}>
            <Plus size={16} /> Add event
          </button>
        </div>
      </header>

      <div className="cal-toolbar panel">
        <div className="cal-nav">
          <button type="button" className="yarn-button yarn-button-secondary" onClick={() => shiftAnchor(-1)} aria-label="Previous">
            <ChevronLeft size={16} />
          </button>
          <h2>{headingLabel}</h2>
          <button type="button" className="yarn-button yarn-button-secondary" onClick={() => shiftAnchor(1)} aria-label="Next">
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="cal-controls">
          <div className="yarn-search" style={{ maxWidth: 220 }}>
            <Search size={15} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events..." />
          </div>
          <div className="yarn-choice" style={{ width: 220 }}>
            {(["month", "week", "day"] as ViewMode[]).map((m) => (
              <button key={m} type="button" className={viewMode === m ? "active" : ""} onClick={() => setViewMode(m)}>
                {m[0].toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="cal-categories">
        <button
          type="button"
          className={`filter-chip ${activeCategory === "all" ? "active" : ""}`}
          onClick={() => setActiveCategory("all")}
        >
          All ({unified.length})
        </button>
        {(Object.keys(CATEGORY_META) as CalendarEventCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            className={`filter-chip ${activeCategory === cat ? "active" : ""}`}
            onClick={() => setActiveCategory(cat)}
          >
            <span className="cat-dot" style={{ background: CATEGORY_META[cat].color }} />
            {CATEGORY_META[cat].label}
          </button>
        ))}
      </div>

      {viewMode === "month" && (
        <div className="cal-month-wrap panel">
          <div className="cal-weekdays">
            {WEEKDAYS.map((wd) => (
              <div key={wd}>{wd}</div>
            ))}
          </div>
          <div className="cal-grid">
            {buildMonthCells().map((cell) => {
              const dayItems = unified.filter((item) => item.date === cell.date);
              return (
                <div
                  key={cell.date}
                  className={`cal-cell ${cell.inMonth ? "" : "muted"} ${cell.date === today ? "is-today" : ""} ${dragOverDate === cell.date ? "drag-over" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverDate(cell.date);
                  }}
                  onDragLeave={() => setDragOverDate((cur) => (cur === cell.date ? null : cur))}
                  onDrop={() => void handleDropOnDate(cell.date)}
                >
                  <div className="cal-cell-top">
                    <span>{cell.dayNum}</span>
                    <button
                      type="button"
                      className="cal-add-mini"
                      onClick={() => openNewEvent(cell.date)}
                      title={`Add event on ${cell.date}`}
                      aria-label={`Add event on ${cell.date}`}
                    >
                      +
                    </button>
                  </div>
                  <div className="cal-cell-events">
                    {dayItems.slice(0, 4).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="cal-event-chip"
                        style={{ borderLeftColor: item.color }}
                        draggable={item.draggable}
                        onDragStart={() => setDraggedItem(item)}
                        onClick={() => setInspectItem(item)}
                        title={item.draggable ? "Click to inspect or drag to reschedule" : "Click to inspect"}
                      >
                        {item.startTime ? `${item.startTime} ` : ""}
                        {item.title}
                      </button>
                    ))}
                    {dayItems.length > 4 && (
                      <small className="cal-more">+{dayItems.length - 4} more</small>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === "week" && (
        <div className="cal-week-grid">
          {buildWeekDates().map((d) => {
            const items = unified.filter((i) => i.date === d);
            return (
              <div
                key={d}
                className={`cal-week-col panel ${d === today ? "is-today" : ""} ${dragOverDate === d ? "drag-over" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverDate(d);
                }}
                onDrop={() => void handleDropOnDate(d)}
              >
                <div className="cal-week-head">
                  <strong>{formatDateLong(d).split(",")[0]}</strong>
                  <span>{d.slice(5)}</span>
                </div>
                <div className="cal-cell-events">
                  {items.length === 0 ? (
                    <small className="cal-more">Free</small>
                  ) : (
                    items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="cal-event-chip"
                        style={{ borderLeftColor: item.color }}
                        draggable={item.draggable}
                        onDragStart={() => setDraggedItem(item)}
                        onClick={() => setInspectItem(item)}
                      >
                        {item.startTime ? `${item.startTime} ` : ""}
                        {item.title}
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewMode === "day" && (
        <div className="panel">
          <div className="section-heading">
            <div>
              <div className="eyebrow">DAILY SCHEDULE</div>
              <h2>{formatDateLong(anchorDate)}</h2>
            </div>
            <button type="button" className="yarn-button yarn-button-secondary" onClick={() => openNewEvent(anchorDate)}>
              <Plus size={15} /> Add event today
            </button>
          </div>
          {unified.filter((i) => i.date === anchorDate).length === 0 ? (
            <div className="yarn-empty" style={{ minHeight: 150 }}>
              <CalendarDays size={26} />
              <p>No events or deadlines on this date.</p>
            </div>
          ) : (
            <div className="yarn-list">
              {unified
                .filter((i) => i.date === anchorDate)
                .map((item) => (
                  <div className="yarn-row" key={item.id}>
                    <div className="yarn-swatch" style={{ background: item.color, border: 0 }} />
                    <div className="yarn-row-main">
                      <strong>{item.title}</strong>
                      <p>{item.detailText ?? CATEGORY_META[item.category].label}</p>
                      <small>
                        {item.startTime ? <><Clock3 size={11} /> {item.startTime} · </> : ""}
                        {CATEGORY_META[item.category].label}
                      </small>
                    </div>
                    <div className="yarn-row-actions">
                      <button type="button" onClick={() => setInspectItem(item)}>Details</button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Inspect Item Modal */}
      {inspectItem && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setInspectItem(null)}>
          <div className="yarn-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">{CATEGORY_META[inspectItem.category].label.toUpperCase()}</span>
                <h2>{inspectItem.title}</h2>
              </div>
              <button type="button" onClick={() => setInspectItem(null)}><X size={18} /></button>
            </div>
            <p className="confirm-message">
              <strong>Date:</strong> {formatDateLong(inspectItem.date)}
              {inspectItem.startTime ? ` at ${inspectItem.startTime}` : ""}
            </p>
            {inspectItem.detailText && <p className="confirm-message">{inspectItem.detailText}</p>}
            {inspectItem.rawEvent?.notes && <p className="confirm-message">{inspectItem.rawEvent.notes}</p>}
            <div className="yarn-modal-actions">
              {inspectItem.rawEvent && (
                <>
                  <button type="button" className="yarn-button btn-danger" onClick={() => setDeleteTarget(inspectItem.rawEvent!)}>
                    <Trash2 size={14} /> Delete
                  </button>
                  <button type="button" className="yarn-button yarn-button-primary" onClick={() => openEditEvent(inspectItem.rawEvent!)}>
                    Edit event
                  </button>
                </>
              )}
              {!inspectItem.rawEvent && (
                <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setInspectItem(null)}>
                  Close
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Event Modal */}
      {showModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowModal(false)}>
          <form className="yarn-modal" onSubmit={saveEvent} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">CALENDAR EVENT</span>
                <h2>{editingEvent ? "Edit event" : "Add calendar event"}</h2>
              </div>
              <button type="button" onClick={() => setShowModal(false)}><X size={18} /></button>
            </div>
            <label>
              Event title *
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Mystery scoop live launch" required />
            </label>
            <div className="yarn-form-grid">
              <label>
                Date *
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </label>
              <label>
                Category
                <select value={category} onChange={(e) => setCategory(e.target.value as CalendarEventCategory)}>
                  {(Object.keys(CATEGORY_META) as CalendarEventCategory[]).map((cat) => (
                    <option key={cat} value={cat}>{CATEGORY_META[cat].label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="yarn-form-grid">
              <label>
                Start time
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              </label>
              <label>
                End time
                <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </label>
            </div>
            <label>
              Description
              <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short summary" />
            </label>
            <label>
              Notes
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </label>
            <div className="yarn-modal-actions">
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" className="yarn-button yarn-button-primary">{editingEvent ? "Save event" : "Add event"}</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete event"
        message={`Delete "${deleteTarget?.title ?? ""}" from your calendar?`}
        confirmLabel="Delete"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
