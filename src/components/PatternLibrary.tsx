import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type Pattern,
} from "../db/database";
import {
  BookOpen,
  Plus,
  RefreshCw,
  X,
  Heart,
} from "lucide-react";

export default function PatternLibrary() {
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Accessory");
  const [difficulty, setDifficulty] = useState<Pattern["difficulty"]>("beginner");
  const [hookSizeMm, setHookSizeMm] = useState("3.5");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);
    try {
      const items = await db.patterns.toArray();
      setPatterns(items);
    } catch (err) {
      console.error(err);
      setError("Could not load pattern library.");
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
      setError("Pattern title is required.");
      return;
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const pat: Pattern = {
        id: createId(),
        title: title.trim(),
        category: category.trim() || undefined,
        difficulty,
        hookSizeMm: Number(hookSizeMm) || 3.5,
        description: description.trim() || undefined,
        notes: notes.trim() || undefined,
        isFavorite: false,
        ...now,
      };
      await db.patterns.add(pat);
      setTitle("");
      setDescription("");
      setNotes("");
      setShowModal(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not save pattern.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleFavorite(pat: Pattern) {
    await db.patterns.update(pat.id, {
      isFavorite: !pat.isFavorite,
      updatedAt: new Date().toISOString(),
    });
    await refresh();
  }

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / LIBRARY</span>
          <h1>Pattern library</h1>
          <p>Your personal crochet bookshelf, stitch notes, and pattern collection.</p>
        </div>

        <div className="yarn-heading-actions">
          <button className="yarn-button yarn-button-secondary" onClick={() => void refresh()} type="button">
            <RefreshCw size={16} />
          </button>
          <button className="yarn-button yarn-button-primary" onClick={() => setShowModal(true)} type="button">
            <Plus size={17} /> Add pattern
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
        <div className="yarn-empty">Loading bookshelf...</div>
      ) : patterns.length === 0 ? (
        <div className="yarn-empty">
          <BookOpen size={32} />
          <h3>Your pattern library is empty</h3>
          <p>Add your first crochet pattern to start building your bookshelf.</p>
          <button className="yarn-button yarn-button-primary" onClick={() => setShowModal(true)} type="button">
            <Plus size={16} /> Add first pattern
          </button>
        </div>
      ) : (
        <div className="yarn-list">
          {patterns.map((pat) => (
            <article className="yarn-row" key={pat.id}>
              <div className="yarn-swatch" aria-hidden="true">
                <BookOpen size={18} style={{ margin: "10px" }} />
              </div>
              <div className="yarn-row-main">
                <strong>{pat.title}</strong>
                <p>
                  {pat.category ?? "General"}
                  {pat.difficulty ? ` · Level: ${pat.difficulty}` : ""}
                  {pat.hookSizeMm ? ` · Hook: ${pat.hookSizeMm}mm` : ""}
                </p>
                <small>{pat.description ?? "No notes provided"}</small>
              </div>
              <div className="yarn-row-actions">
                <button type="button" onClick={() => void toggleFavorite(pat)}>
                  <Heart size={14} style={{ fill: pat.isFavorite ? "var(--purple)" : "none" }} /> {pat.isFavorite ? "Favorited" : "Favorite"}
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
                <span className="yarn-eyebrow">PATTERNS</span>
                <h2>Add crochet pattern</h2>
              </div>
              <button type="button" onClick={() => setShowModal(false)}><X size={19} /></button>
            </div>

            <label>
              Pattern Title *
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Daisy Granny Square" required />
            </label>
            <div className="yarn-form-grid">
              <label>
                Category
                <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Granny Square, Amigurumi" />
              </label>
              <label>
                Difficulty
                <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Pattern["difficulty"])}>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </label>
            </div>
            <label>
              Hook Size (mm)
              <input type="number" step="0.25" value={hookSizeMm} onChange={(e) => setHookSizeMm(e.target.value)} placeholder="3.5" />
            </label>
            <label>
              Description / Notes
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Pattern source, gauge notes..." rows={3} />
            </label>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">{saving ? "Saving..." : "Save pattern"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
