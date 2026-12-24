import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type Project,
} from "../db/database";
import {
  FolderKanban,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";

export default function ProjectsManager() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<Project["status"]>("in-progress");
  const [deadline, setDeadline] = useState("");
  const [notes, setNotes] = useState("");

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);
    try {
      const items = await db.projects.toArray();
      setProjects(items);
    } catch (err) {
      console.error(err);
      setError("Could not load projects.");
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
    if (!name.trim()) {
      setError("Project name is required.");
      return;
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const proj: Project = {
        id: createId(),
        name: name.trim(),
        description: description.trim() || undefined,
        status,
        deadline: deadline || undefined,
        notes: notes.trim() || undefined,
        ...now,
      };
      await db.projects.add(proj);
      setName("");
      setDescription("");
      setStatus("in-progress");
      setDeadline("");
      setNotes("");
      setShowModal(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not save project.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / WORKSPACE</span>
          <h1>Projects</h1>
          <p>Track everything you're making, WIP items, deadlines, and crochet progress.</p>
        </div>

        <div className="yarn-heading-actions">
          <button className="yarn-button yarn-button-secondary" onClick={() => void refresh()} type="button">
            <RefreshCw size={16} />
          </button>
          <button className="yarn-button yarn-button-primary" onClick={() => setShowModal(true)} type="button">
            <Plus size={17} /> New project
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
        <div className="yarn-empty">Loading projects...</div>
      ) : projects.length === 0 ? (
        <div className="yarn-empty">
          <FolderKanban size={32} />
          <h3>No projects in progress</h3>
          <p>Start a new crochet project to track materials and deadlines.</p>
          <button className="yarn-button yarn-button-primary" onClick={() => setShowModal(true)} type="button">
            <Plus size={16} /> Create first project
          </button>
        </div>
      ) : (
        <div className="yarn-list">
          {projects.map((p) => (
            <article className="yarn-row" key={p.id}>
              <div className="yarn-swatch" aria-hidden="true">
                <FolderKanban size={18} style={{ margin: "10px" }} />
              </div>
              <div className="yarn-row-main">
                <strong>{p.name}</strong>
                <p>{p.description ?? "No description provided"}</p>
                <small>Status: <span style={{ textTransform: "uppercase", fontWeight: 700 }}>{p.status}</span> {p.deadline ? `· Deadline: ${p.deadline}` : ""}</small>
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
                <span className="yarn-eyebrow">PROJECTS</span>
                <h2>Start a new crochet project</h2>
              </div>
              <button type="button" onClick={() => setShowModal(false)}><X size={19} /></button>
            </div>

            <label>
              Project Name *
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Daisy Bucket Hat" required />
            </label>
            <label>
              Description
              <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Custom bucket hat with floral motifs" />
            </label>
            <div className="yarn-form-grid">
              <label>
                Status
                <select value={status} onChange={(e) => setStatus(e.target.value as Project["status"])}>
                  <option value="idea">Idea</option>
                  <option value="planned">Planned</option>
                  <option value="in-progress">In Progress</option>
                  <option value="paused">Paused</option>
                  <option value="completed">Completed</option>
                </select>
              </label>
              <label>
                Deadline
                <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
              </label>
            </div>
            <label>
              Notes
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Pattern references, hook size..." rows={2} />
            </label>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">{saving ? "Saving..." : "Save project"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
