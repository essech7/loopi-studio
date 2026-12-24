import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Search,
  Pin,
  Star,
  Trash2,
  Save,
  BookOpen,
  Check,
  Tag,
} from "lucide-react";
import { db, createId, createTimestamps, type Note } from "../db/database";
import { formatRelativeTime } from "../utils/format";
import ConfirmModal from "./ConfirmModal";

const NOTE_CATEGORIES = ["General", "Studio Ideas", "Patterns", "Customers", "Launches", "University", "Personal"];

export default function NotebookZone() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [activeNote, setActiveNote] = useState<Note | null>(null);
  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState("All");
  const [tagInput, setTagInput] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);
  const autosaveTimer = useRef<number | null>(null);

  async function refresh() {
    const items = await db.notes.toArray();
    items.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    setNotes(items);
    if (!activeNote && items.length > 0) setActiveNote(items[0]);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 0);
    return () => {
      clearTimeout(timer);
      if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createNote() {
    const now = createTimestamps();
    const fresh: Note = {
      id: createId(),
      title: "Untitled note",
      content: "",
      category: filterCat === "All" ? "General" : filterCat,
      tags: [],
      isPinned: false,
      isFavorite: false,
      ...now,
    };
    await db.notes.add(fresh);
    setActiveNote(fresh);
    await refresh();
  }

  function scheduleAutosave(updated: Note) {
    setActiveNote(updated);
    setSaveState("saving");
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current = window.setTimeout(() => {
      void persistNote(updated);
    }, 550);
  }

  async function persistNote(note: Note) {
    const next: Note = { ...note, updatedAt: new Date().toISOString() };
    await db.notes.put(next);
    setNotes((prev) =>
      prev
        .map((n) => (n.id === next.id ? next : n))
        .sort((a, b) => (a.isPinned !== b.isPinned ? (a.isPinned ? -1 : 1) : b.updatedAt.localeCompare(a.updatedAt)))
    );
    setSaveState("saved");
    window.setTimeout(() => setSaveState((s) => (s === "saved" ? "idle" : s)), 1800);
  }

  function addTag() {
    if (!activeNote || !tagInput.trim()) return;
    const clean = tagInput.trim().toLowerCase();
    if (activeNote.tags.includes(clean)) {
      setTagInput("");
      return;
    }
    const updated = { ...activeNote, tags: [...activeNote.tags, clean] };
    setTagInput("");
    scheduleAutosave(updated);
  }

  function removeTag(tag: string) {
    if (!activeNote) return;
    scheduleAutosave({ ...activeNote, tags: activeNote.tags.filter((t) => t !== tag) });
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await db.notes.delete(deleteTarget.id);
    const remaining = notes.filter((n) => n.id !== deleteTarget.id);
    setDeleteTarget(null);
    setNotes(remaining);
    if (activeNote?.id === deleteTarget.id) setActiveNote(remaining[0] ?? null);
  }

  const filtered = notes.filter((n) => {
    const catOk = filterCat === "All" || n.category === filterCat;
    const q = search.trim().toLowerCase();
    const qOk =
      !q ||
      n.title.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      n.tags.some((t) => t.includes(q));
    return catOk && qOk;
  });

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / NOTEBOOK</span>
          <h1>Notebook zone</h1>
          <p>Capture quick ideas, stitch counts, live scoop notes, and reminders with automatic saving.</p>
        </div>
        <button type="button" className="yarn-button yarn-button-primary" onClick={() => void createNote()}>
          <Plus size={16} /> New note
        </button>
      </header>

      <div className="notebook-layout">
        <aside className="panel notebook-list-panel">
          <div className="yarn-search" style={{ maxWidth: "none", marginBottom: 10 }}>
            <Search size={15} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search notes or tags..." />
          </div>

          <div className="notebook-cats">
            {["All", ...NOTE_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                className={`filter-chip ${filterCat === cat ? "active" : ""}`}
                onClick={() => setFilterCat(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="notebook-items">
            {filtered.length === 0 ? (
              <div className="todo-empty">No notes match. Create one to start writing!</div>
            ) : (
              filtered.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className={`notebook-item ${activeNote?.id === n.id ? "active" : ""}`}
                  onClick={() => setActiveNote(n)}
                >
                  <div className="notebook-item-top">
                    <strong>{n.title || "Untitled note"}</strong>
                    <span className="notebook-icons">
                      {n.isPinned && <Pin size={12} />}
                      {n.isFavorite && <Star size={12} fill="currentColor" />}
                    </span>
                  </div>
                  <p>{n.content.slice(0, 68) || "Empty note..."}</p>
                  <small>{n.category} · {formatRelativeTime(n.updatedAt)}</small>
                </button>
              ))
            )}
          </div>
        </aside>

        <section className="panel notebook-editor-panel">
          {activeNote ? (
            <>
              <div className="notebook-editor-bar">
                <select
                  value={activeNote.category}
                  onChange={(e) => scheduleAutosave({ ...activeNote, category: e.target.value })}
                >
                  {NOTE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <div className="notebook-editor-actions">
                  <span className="save-status">
                    {saveState === "saving" ? "Saving..." : saveState === "saved" ? <><Check size={13} /> Saved</> : formatRelativeTime(activeNote.updatedAt)}
                  </span>
                  <button
                    type="button"
                    className={`icon-chip ${activeNote.isPinned ? "active" : ""}`}
                    onClick={() => scheduleAutosave({ ...activeNote, isPinned: !activeNote.isPinned })}
                    title="Pin note"
                  >
                    <Pin size={14} />
                  </button>
                  <button
                    type="button"
                    className={`icon-chip ${activeNote.isFavorite ? "active" : ""}`}
                    onClick={() => scheduleAutosave({ ...activeNote, isFavorite: !activeNote.isFavorite })}
                    title="Favorite note"
                  >
                    <Star size={14} fill={activeNote.isFavorite ? "currentColor" : "none"} />
                  </button>
                  <button
                    type="button"
                    className="icon-chip"
                    onClick={() => void persistNote(activeNote)}
                    title="Save now"
                  >
                    <Save size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-chip danger"
                    onClick={() => setDeleteTarget(activeNote)}
                    title="Delete note"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <input
                className="notebook-title-input"
                value={activeNote.title}
                onChange={(e) => scheduleAutosave({ ...activeNote, title: e.target.value })}
                placeholder="Note title..."
              />

              <div className="notebook-tags-row">
                <Tag size={13} />
                {activeNote.tags.map((tag) => (
                  <button key={tag} type="button" className="note-tag" onClick={() => removeTag(tag)}>
                    #{tag} ×
                  </button>
                ))}
                <input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder="Add tag + Enter"
                />
              </div>

              <textarea
                className="notebook-textarea"
                value={activeNote.content}
                onChange={(e) => scheduleAutosave({ ...activeNote, content: e.target.value })}
                placeholder="Start writing your cozy studio notes, stitch counts, checklists, or ideas..."
              />
            </>
          ) : (
            <div className="yarn-empty" style={{ minHeight: 360 }}>
              <BookOpen size={30} />
              <h3>Select or create a note</h3>
              <p>Keep all your crochet notes and plans organized locally.</p>
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete note"
        message={`Delete "${deleteTarget?.title || "Untitled note"}" permanently?`}
        confirmLabel="Delete note"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
