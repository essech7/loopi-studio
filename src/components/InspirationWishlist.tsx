import { useEffect, useState } from "react";
import type { FormEvent, ChangeEvent } from "react";
import {
  Plus,
  ExternalLink,
  Trash2,
  Edit3,
  FolderPlus,
  ListPlus,
  X,
  GripVertical,
  Sparkles,
  Check,
  ImagePlus,
} from "lucide-react";
import {
  db,
  createId,
  createTimestamps,
  type WishlistItem,
  type WishlistCategory,
  type WishlistStatus,
} from "../db/database";
import { formatTnd, parseTndToMillimes, isValidHttpUrl, logActivity } from "../utils/format";
import ConfirmModal from "./ConfirmModal";

const CATEGORY_OPTIONS: { value: WishlistCategory; label: string }[] = [
  { value: "product-inspiration", label: "Product inspiration" },
  { value: "patterns-techniques", label: "Patterns & techniques" },
  { value: "color-palettes", label: "Color palettes" },
  { value: "packaging", label: "Packaging" },
  { value: "photo-content", label: "Photo & content" },
  { value: "tools-equipment", label: "Tools & equipment" },
  { value: "yarn-materials", label: "Yarn & materials" },
  { value: "display-storage", label: "Display & storage" },
  { value: "personal-wishlist", label: "Personal wishlist" },
];

const STATUS_OPTIONS: { value: WishlistStatus; label: string }[] = [
  { value: "planned", label: "Planned" },
  { value: "researching", label: "Researching" },
  { value: "purchased", label: "Purchased" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

export default function InspirationWishlist({ embedded = false }: { embedded?: boolean }) {
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [filterCat, setFilterCat] = useState<WishlistCategory | "all">("all");
  const [filterStatus, setFilterStatus] = useState<WishlistStatus | "all">("all");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<WishlistItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WishlistItem | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  // Form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<WishlistCategory>("product-inspiration");
  const [url, setUrl] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [estimatedPrice, setEstimatedPrice] = useState("");
  const [priority, setPriority] = useState<WishlistItem["priority"]>("medium");
  const [status, setStatus] = useState<WishlistStatus>("planned");
  const [notes, setNotes] = useState("");

  function flash(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 2600);
  }

  async function refresh() {
    const all = await db.wishlistItems.toArray();
    all.sort((a, b) => a.sortOrder - b.sortOrder || b.createdAt.localeCompare(a.createdAt));
    setItems(all);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  function openNew() {
    setEditing(null);
    setTitle("");
    setDescription("");
    setCategory("product-inspiration");
    setUrl("");
    setImageDataUrl("");
    setEstimatedPrice("");
    setPriority("medium");
    setStatus("planned");
    setNotes("");
    setShowModal(true);
  }

  function openEdit(item: WishlistItem) {
    setEditing(item);
    setTitle(item.title);
    setDescription(item.description ?? "");
    setCategory(item.category);
    setUrl(item.url ?? "");
    setImageDataUrl(item.imageDataUrl ?? "");
    setEstimatedPrice(item.estimatedPriceMillimes ? String(item.estimatedPriceMillimes / 1000) : "");
    setPriority(item.priority);
    setStatus(item.status);
    setNotes(item.notes ?? "");
    setShowModal(true);
  }

  function handleImageUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_800_000) {
      setError("Please pick an image under 1.8 MB for local storage.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setImageDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!title.trim()) return;
    if (url.trim() && !isValidHttpUrl(url.trim())) {
      setError("Enter a valid http:// or https:// reference link.");
      return;
    }

    const now = createTimestamps();
    const priceMillimes = estimatedPrice.trim() ? Math.max(0, parseTndToMillimes(estimatedPrice)) : undefined;

    if (editing) {
      await db.wishlistItems.update(editing.id, {
        title: title.trim(),
        description: description.trim() || undefined,
        category,
        url: url.trim() || undefined,
        imageDataUrl: imageDataUrl || undefined,
        estimatedPriceMillimes: priceMillimes,
        priority,
        status,
        notes: notes.trim() || undefined,
        updatedAt: now.updatedAt,
      });
      flash("Inspiration item updated.");
    } else {
      const fresh: WishlistItem = {
        id: createId(),
        title: title.trim(),
        description: description.trim() || undefined,
        category,
        url: url.trim() || undefined,
        imageDataUrl: imageDataUrl || undefined,
        estimatedPriceMillimes: priceMillimes,
        priority,
        status,
        notes: notes.trim() || undefined,
        sortOrder: items.length,
        ...now,
      };
      await db.wishlistItems.add(fresh);
      await logActivity("create", "wishlistItem", `Added "${fresh.title}" to wishlist`, fresh.id);
      flash("Added to Inspiration & Wishlist.");
    }
    setShowModal(false);
    await refresh();
  }

  async function promoteToProject(item: WishlistItem) {
    const now = createTimestamps();
    const projectId = createId();
    await db.projects.add({
      id: projectId,
      name: item.title,
      status: "idea",
      description: item.description ?? item.notes,
      notes: item.url ? `Reference: ${item.url}` : undefined,
      ...now,
    });
    await db.wishlistItems.update(item.id, { linkedProjectId: projectId, updatedAt: now.updatedAt });
    await logActivity("promote", "wishlistItem", `Turned "${item.title}" into a project`, projectId);
    await refresh();
    flash(`Created project "${item.title}".`);
  }

  async function promoteToTask(item: WishlistItem) {
    const now = createTimestamps();
    const taskId = createId();
    await db.tasks.add({
      id: taskId,
      title: item.title,
      description: item.description ?? item.notes,
      status: "todo",
      priority: item.priority,
      category: "business",
      ...now,
    });
    await db.wishlistItems.update(item.id, { linkedTaskId: taskId, updatedAt: now.updatedAt });
    await logActivity("promote", "wishlistItem", `Turned "${item.title}" into a task`, taskId);
    await refresh();
    flash(`Added task "${item.title}".`);
  }

  async function reorder(sourceId: string, targetId: string) {
    const from = items.findIndex((i) => i.id === sourceId);
    const to = items.findIndex((i) => i.id === targetId);
    if (from === -1 || to === -1 || from === to) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    await db.transaction("rw", db.wishlistItems, async () => {
      await Promise.all(
        next.map((it, idx) => db.wishlistItems.update(it.id, { sortOrder: idx, updatedAt: new Date().toISOString() }))
      );
    });
    await refresh();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await db.wishlistItems.delete(deleteTarget.id);
    setDeleteTarget(null);
    await refresh();
  }

  const visible = items.filter((item) => {
    if (filterCat !== "all" && item.category !== filterCat) return false;
    if (filterStatus !== "all" && item.status !== filterStatus) return false;
    return true;
  });

  const plannedTotal = items
    .filter((i) => i.status === "planned" || i.status === "researching")
    .reduce((sum, i) => sum + (i.estimatedPriceMillimes ?? 0), 0);

  return (
    <section className={embedded ? "wishlist-embedded" : "yarn-inventory"}>
      {!embedded && (
        <header className="yarn-heading">
          <div>
            <span className="yarn-eyebrow">LOOPI STUDIO / INSPIRATION & WISHLIST</span>
            <h1>Inspiration & wishlist</h1>
            <p>Save crochet ideas, color palettes, tools, packaging finds & planned purchases. Turn ideas into projects or tasks in one click.</p>
          </div>
          <button type="button" className="yarn-button yarn-button-primary" onClick={openNew}>
            <Plus size={16} /> Add entry
          </button>
        </header>
      )}

      {embedded && (
        <div className="yarn-section-heading">
          <div>
            <h2>Idea garden & wishlist</h2>
            <p>Planned purchases total {formatTnd(plannedTotal)} (tracked separately from actual expenses).</p>
          </div>
          <button type="button" className="yarn-button yarn-button-primary" onClick={openNew}>
            <Plus size={16} /> Add idea / wish
          </button>
        </div>
      )}

      {error && (
        <div className="yarn-error" role="alert">
          {error}
          <button type="button" onClick={() => setError("")}><X size={16} /></button>
        </div>
      )}
      {notice && (
        <div className="inline-success"><Check size={15} /> {notice}</div>
      )}

      <div className="wishlist-filters">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`filter-chip ${filterCat === "all" ? "active" : ""}`}
            onClick={() => setFilterCat("all")}
          >
            All ({items.length})
          </button>
          {CATEGORY_OPTIONS.map((c) => (
            <button
              key={c.value}
              type="button"
              className={`filter-chip ${filterCat === c.value ? "active" : ""}`}
              onClick={() => setFilterCat(c.value)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as WishlistStatus | "all")}>
          <option value="all">All statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      {visible.length === 0 ? (
        <div className="yarn-empty">
          <Sparkles size={30} />
          <h3>No inspiration items yet</h3>
          <p>Collect pattern references, yarn wishlists, packaging concepts, and tools here.</p>
          <button type="button" className="yarn-button yarn-button-primary" onClick={openNew}>
            <Plus size={15} /> Add first item
          </button>
        </div>
      ) : (
        <div className="wishlist-grid">
          {visible.map((item) => {
            const catLabel = CATEGORY_OPTIONS.find((c) => c.value === item.category)?.label ?? item.category;
            return (
              <article
                key={item.id}
                className="panel wishlist-card"
                draggable
                onDragStart={() => setDragId(item.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragId && dragId !== item.id) void reorder(dragId, item.id);
                  setDragId(null);
                }}
              >
                {item.imageDataUrl && (
                  <div className="wishlist-image">
                    <img src={item.imageDataUrl} alt={item.title} />
                  </div>
                )}
                <div className="wishlist-card-head">
                  <GripVertical size={14} className="drag-handle-icon" />
                  <span className="wishlist-cat-label">{catLabel}</span>
                  <span className={`status-tag ${item.status === "purchased" || item.status === "completed" ? "good" : ""}`}>
                    {item.status}
                  </span>
                </div>
                <h3>{item.title}</h3>
                {item.description && <p className="wishlist-desc">{item.description}</p>}
                <div className="wishlist-meta">
                  <span className={`priority-text-${item.priority}`}>{item.priority} priority</span>
                  {item.estimatedPriceMillimes !== undefined && item.estimatedPriceMillimes > 0 && (
                    <strong>Est. {formatTnd(item.estimatedPriceMillimes)}</strong>
                  )}
                </div>
                {item.notes && <small className="wishlist-notes">{item.notes}</small>}
                <div className="wishlist-actions">
                  {item.url && isValidHttpUrl(item.url) && (
                    <a href={item.url} target="_blank" rel="noopener noreferrer" className="yarn-row-action-link">
                      <ExternalLink size={13} /> Link
                    </a>
                  )}
                  <button type="button" onClick={() => void promoteToProject(item)} title="Create project from this">
                    <FolderPlus size={13} /> {item.linkedProjectId ? "Project ✓" : "Project"}
                  </button>
                  <button type="button" onClick={() => void promoteToTask(item)} title="Create task from this">
                    <ListPlus size={13} /> {item.linkedTaskId ? "Task ✓" : "Task"}
                  </button>
                  <button type="button" onClick={() => openEdit(item)} aria-label="Edit">
                    <Edit3 size={13} />
                  </button>
                  <button type="button" onClick={() => setDeleteTarget(item)} aria-label="Delete">
                    <Trash2 size={13} />
                  </button>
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
                <span className="yarn-eyebrow">INSPIRATION & WISHLIST</span>
                <h2>{editing ? "Edit entry" : "Add inspiration or wishlist item"}</h2>
              </div>
              <button type="button" onClick={() => setShowModal(false)}><X size={18} /></button>
            </div>
            <label>
              Title *
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Holographic sticker paper" required />
            </label>
            <div className="yarn-form-grid">
              <label>
                Category
                <select value={category} onChange={(e) => setCategory(e.target.value as WishlistCategory)}>
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </label>
              <label>
                Status
                <select value={status} onChange={(e) => setStatus(e.target.value as WishlistStatus)}>
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="yarn-form-grid">
              <label>
                Estimated price (TND)
                <input type="number" min="0" step="0.5" value={estimatedPrice} onChange={(e) => setEstimatedPrice(e.target.value)} placeholder="Optional" />
              </label>
              <label>
                Priority
                <select value={priority} onChange={(e) => setPriority(e.target.value as WishlistItem["priority"])}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>
            </div>
            <label>
              Description
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
            </label>
            <label>
              Reference URL (optional)
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
            </label>
            <label>
              Reference image (optional, local)
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <label className="yarn-button yarn-button-secondary" style={{ cursor: "pointer", flexDirection: "row" }}>
                  <ImagePlus size={15} /> Upload image
                  <input type="file" accept="image/*" onChange={handleImageUpload} hidden />
                </label>
                {imageDataUrl && (
                  <button type="button" className="yarn-text-button" onClick={() => setImageDataUrl("")}>
                    Remove image
                  </button>
                )}
              </div>
            </label>
            <label>
              Notes
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </label>
            <div className="yarn-modal-actions">
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" className="yarn-button yarn-button-primary">{editing ? "Save changes" : "Add entry"}</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete entry"
        message={`Remove "${deleteTarget?.title ?? ""}" from your inspiration list?`}
        confirmLabel="Delete"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
