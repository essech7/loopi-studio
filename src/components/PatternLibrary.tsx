import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type MediaAsset,
  type Pattern,
} from "../db/database";
import {
  BookOpen,
  Plus,
  RefreshCw,
  X,
  Heart,
  Upload,
  Download,
  Eye,
  Edit3,
  Trash2,
  FileText,
  Search,
  Check,
} from "lucide-react";
import { formatFileSize, validateImageFile, validatePatternFile } from "../utils/lolaAssets";
import { logActivity } from "../utils/format";
import ConfirmModal from "./ConfirmModal";

export default function PatternLibrary() {
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Pattern | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Pattern | null>(null);

  // Preview state
  const [previewPattern, setPreviewPattern] = useState<Pattern | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Accessory");
  const [difficulty, setDifficulty] = useState<Pattern["difficulty"]>("beginner");
  const [hookSizeMm, setHookSizeMm] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [materials, setMaterials] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [patternFile, setPatternFile] = useState<File | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [removeExistingFile, setRemoveExistingFile] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const thumbInputRef = useRef<HTMLInputElement>(null);

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3200);
  }

  async function refresh() {
    setLoading(true);
    try {
      const items = await db.patterns.toArray();
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      setPatterns(items);

      // Build lightweight thumbnail object URLs
      const nextThumbs: Record<string, string> = {};
      for (const pat of items) {
        if (pat.thumbnailAssetId) {
          const asset = await db.mediaAssets.get(pat.thumbnailAssetId);
          if (asset) nextThumbs[pat.id] = URL.createObjectURL(asset.blob);
        } else if (pat.fileAssetId && pat.fileMimeType?.startsWith("image/")) {
          const asset = await db.mediaAssets.get(pat.fileAssetId);
          if (asset) nextThumbs[pat.id] = URL.createObjectURL(asset.blob);
        }
      }
      setThumbUrls((prev) => {
        Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
        return nextThumbs;
      });
    } catch (err) {
      console.error(err);
      setError("Could not load pattern library.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function openNew() {
    setEditing(null);
    setTitle("");
    setCategory("Accessory");
    setDifficulty("beginner");
    setHookSizeMm("");
    setTagsInput("");
    setMaterials("");
    setDescription("");
    setNotes("");
    setPatternFile(null);
    setThumbFile(null);
    setRemoveExistingFile(false);
    setError("");
    setShowModal(true);
  }

  function openEdit(pat: Pattern) {
    setEditing(pat);
    setTitle(pat.title);
    setCategory(pat.category ?? "");
    setDifficulty(pat.difficulty ?? "beginner");
    setHookSizeMm(pat.hookSizeMm ? String(pat.hookSizeMm) : "");
    setTagsInput((pat.tags ?? []).join(", "));
    setMaterials(pat.materials ?? "");
    setDescription(pat.description ?? "");
    setNotes(pat.notes ?? "");
    setPatternFile(null);
    setThumbFile(null);
    setRemoveExistingFile(false);
    setError("");
    setShowModal(true);
  }

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!title.trim()) {
      setError("Pattern title is required.");
      return;
    }

    if (patternFile) {
      const msg = validatePatternFile(patternFile);
      if (msg) {
        setError(msg);
        return;
      }
    }

    if (thumbFile) {
      const msg = validateImageFile(thumbFile);
      if (msg) {
        setError(msg);
        return;
      }
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const patId = editing?.id ?? createId();

      let fileAssetId = removeExistingFile ? undefined : editing?.fileAssetId;
      let originalFilename = removeExistingFile ? undefined : editing?.originalFilename;
      let fileMimeType = removeExistingFile ? undefined : editing?.fileMimeType;
      let fileSizeBytes = removeExistingFile ? undefined : editing?.fileSizeBytes;
      let fileUploadedAt = removeExistingFile ? undefined : editing?.fileUploadedAt;

      if (patternFile) {
        const assetId = createId();
        const asset: MediaAsset = {
          id: assetId,
          ownerType: "pattern",
          ownerId: patId,
          filename: patternFile.name,
          mimeType: patternFile.type || "application/octet-stream",
          sizeBytes: patternFile.size,
          blob: patternFile,
          ...now,
        };
        await db.mediaAssets.add(asset);
        if (editing?.fileAssetId) await db.mediaAssets.delete(editing.fileAssetId);
        fileAssetId = assetId;
        originalFilename = patternFile.name;
        fileMimeType = asset.mimeType;
        fileSizeBytes = patternFile.size;
        fileUploadedAt = now.updatedAt;
      } else if (removeExistingFile && editing?.fileAssetId) {
        await db.mediaAssets.delete(editing.fileAssetId);
      }

      let thumbnailAssetId = editing?.thumbnailAssetId;
      if (thumbFile) {
        const tId = createId();
        await db.mediaAssets.add({
          id: tId,
          ownerType: "pattern",
          ownerId: patId,
          filename: thumbFile.name,
          mimeType: thumbFile.type || "image/png",
          sizeBytes: thumbFile.size,
          blob: thumbFile,
          ...now,
        });
        if (editing?.thumbnailAssetId) await db.mediaAssets.delete(editing.thumbnailAssetId);
        thumbnailAssetId = tId;
      }

      const tags = tagsInput.split(",").map((s) => s.trim()).filter(Boolean);
      const record: Pattern = {
        id: patId,
        title: title.trim(),
        category: category.trim() || undefined,
        difficulty,
        hookSizeMm: hookSizeMm.trim() ? Number(hookSizeMm) : undefined,
        tags: tags.length > 0 ? tags : undefined,
        materials: materials.trim() || undefined,
        description: description.trim() || undefined,
        notes: notes.trim() || undefined,
        htmlContent: editing?.htmlContent,
        isFavorite: editing?.isFavorite ?? false,
        fileAssetId,
        thumbnailAssetId,
        originalFilename,
        fileMimeType,
        fileSizeBytes,
        fileUploadedAt,
        createdAt: editing?.createdAt ?? now.createdAt,
        updatedAt: now.updatedAt,
      };

      await db.patterns.put(record);
      await logActivity(editing ? "update" : "create", "pattern", `${editing ? "Updated" : "Added"} pattern "${record.title}"`, patId);
      setShowModal(false);
      await refresh();
      showNotice(editing ? "Pattern updated." : "Pattern saved to bookshelf.");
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

  async function handleDownload(pat: Pattern) {
    if (!pat.fileAssetId) return;
    const asset = await db.mediaAssets.get(pat.fileAssetId);
    if (!asset) {
      setError("Uploaded file could not be found in local storage.");
      return;
    }
    const url = URL.createObjectURL(asset.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = pat.originalFilename ?? asset.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function openPreview(pat: Pattern) {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setPreviewText(null);
    setPreviewPattern(pat);

    if (pat.fileAssetId) {
      const asset = await db.mediaAssets.get(pat.fileAssetId);
      if (asset) {
        if (asset.mimeType.startsWith("text/") || pat.originalFilename?.toLowerCase().endsWith(".txt")) {
          const text = await asset.blob.text();
          setPreviewText(text);
        } else {
          setPreviewUrl(URL.createObjectURL(asset.blob));
        }
      }
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.fileAssetId) await db.mediaAssets.delete(deleteTarget.fileAssetId);
      if (deleteTarget.thumbnailAssetId) await db.mediaAssets.delete(deleteTarget.thumbnailAssetId);
      await db.patterns.delete(deleteTarget.id);
      setDeleteTarget(null);
      await refresh();
      showNotice("Pattern and attached file deleted safely.");
    } catch (err) {
      console.error(err);
      setError("Could not delete pattern.");
    }
  }

  const filtered = patterns.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      (p.category ?? "").toLowerCase().includes(q) ||
      (p.materials ?? "").toLowerCase().includes(q) ||
      (p.tags ?? []).some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / LIBRARY</span>
          <h1>Pattern <span className="brand-accent-script">Library</span></h1>
          <p>Store written crochet patterns and upload PDF, DOCX, TXT, JPG, or PNG files safely inside your local database and backups.</p>
        </div>
        <div className="yarn-heading-actions">
          <button className="yarn-button yarn-button-secondary" onClick={() => void refresh()} type="button" aria-label="Refresh">
            <RefreshCw size={16} />
          </button>
          <button className="yarn-button yarn-button-primary" onClick={openNew} type="button">
            <Plus size={17} /> Add pattern
          </button>
        </div>
      </header>

      {error && (
        <div className="yarn-error" role="alert">
          {error}
          <button onClick={() => setError("")} type="button" aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}
      {notice && <div className="inline-success" role="status"><Check size={16} /> {notice}</div>}

      <div className="yarn-collection-toolbar">
        <div className="yarn-search">
          <Search size={17} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, category, tags, or materials..." />
        </div>
      </div>

      {loading ? (
        <div className="yarn-empty">Loading bookshelf...</div>
      ) : filtered.length === 0 ? (
        <div className="yarn-empty">
          <BookOpen size={32} />
          <h3>{patterns.length === 0 ? "Your pattern library is empty" : "No matching patterns"}</h3>
          <p>Add written crochet instructions or upload full pattern files (max 10 MB each).</p>
          {patterns.length === 0 && (
            <button className="yarn-button yarn-button-primary" onClick={openNew} type="button">
              <Plus size={16} /> Add first pattern
            </button>
          )}
        </div>
      ) : (
        <div className="yarn-list">
          {filtered.map((pat) => (
            <article className="yarn-row" key={pat.id}>
              <div className="yarn-swatch" style={{ overflow: "hidden", display: "grid", placeItems: "center" }} aria-hidden="true">
                {thumbUrls[pat.id] ? (
                  <img src={thumbUrls[pat.id]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : pat.fileAssetId ? (
                  <FileText size={18} />
                ) : (
                  <BookOpen size={18} />
                )}
              </div>
              <div className="yarn-row-main">
                <strong>{pat.title}</strong>
                <p>
                  {pat.category ?? "General"}
                  {pat.difficulty ? ` · ${pat.difficulty}` : ""}
                  {pat.hookSizeMm ? ` · ${pat.hookSizeMm}mm` : ""}
                  {pat.originalFilename ? ` · File: ${pat.originalFilename} (${formatFileSize(pat.fileSizeBytes)})` : ""}
                </p>
                <small>
                  {pat.materials ? `Materials: ${pat.materials}` : pat.description ?? "No written notes"}
                  {pat.tags?.length ? ` · #${pat.tags.join(" #")}` : ""}
                </small>
              </div>
              <div className="yarn-row-actions">
                <button type="button" onClick={() => void toggleFavorite(pat)}>
                  <Heart size={13} style={{ fill: pat.isFavorite ? "var(--purple)" : "none" }} /> {pat.isFavorite ? "Saved" : "Fav"}
                </button>
                {(pat.fileAssetId || pat.description || pat.notes) && (
                  <button type="button" onClick={() => void openPreview(pat)}><Eye size={13} /> Preview</button>
                )}
                {pat.fileAssetId && (
                  <button type="button" onClick={() => void handleDownload(pat)}><Download size={13} /> File</button>
                )}
                <button type="button" onClick={() => openEdit(pat)}><Edit3 size={13} /> Edit</button>
                <button type="button" onClick={() => setDeleteTarget(pat)} aria-label={`Delete ${pat.title}`}><Trash2 size={13} /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Add / Edit Pattern Modal */}
      {showModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowModal(false)}>
          <form className="yarn-modal" onSubmit={handleSave} onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 640 }}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">PATTERN LIBRARY</span>
                <h2>{editing ? "Edit crochet pattern" : "Add crochet pattern"}</h2>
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
                <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Amigurumi, Keychain, Bag" />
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
            <div className="yarn-form-grid">
              <label>
                Hook Size (mm)
                <input type="number" step="0.25" value={hookSizeMm} onChange={(e) => setHookSizeMm(e.target.value)} placeholder="e.g. 3.5" />
              </label>
              <label>
                Tags (comma separated)
                <input value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="bunny, mini, spring" />
              </label>
            </div>
            <label>
              Associated Materials
              <input value={materials} onChange={(e) => setMaterials(e.target.value)} placeholder="e.g. Cotton DK yarn, 6mm safety eyes, stuffing" />
            </label>

            <div>
              <span style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                Upload Pattern File (PDF, DOCX, TXT, JPG, PNG · max 10 MB)
              </span>
              <div
                className={`upload-dropzone ${dragging ? "dragging" : ""}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) { setPatternFile(f); setRemoveExistingFile(false); }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && fileInputRef.current?.click()}
              >
                <Upload size={20} />
                <span style={{ fontSize: 12 }}>
                  {patternFile
                    ? `Ready to attach: ${patternFile.name} (${formatFileSize(patternFile.size)})`
                    : editing?.originalFilename && !removeExistingFile
                    ? `Attached: ${editing.originalFilename} (${formatFileSize(editing.fileSizeBytes)}) — click or drop to replace`
                    : "Drop pattern file here or click to browse"}
                </span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.jpg,.jpeg,.png"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) { setPatternFile(f); setRemoveExistingFile(false); }
                }}
              />
              {editing?.fileAssetId && !removeExistingFile && !patternFile && (
                <button type="button" className="yarn-text-button" onClick={() => setRemoveExistingFile(true)}>
                  Remove attached file
                </button>
              )}
            </div>

            <div>
              <span style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Optional Thumbnail Image</span>
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => thumbInputRef.current?.click()}>
                <Upload size={14} /> {thumbFile ? thumbFile.name : "Choose preview image"}
              </button>
              <input
                ref={thumbInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                hidden
                onChange={(e) => { const f = e.target.files?.[0]; if (f) setThumbFile(f); }}
              />
            </div>

            <label>
              Description / Written Pattern Notes
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Stitch counts, gauge notes, instructions..." rows={3} />
            </label>
            <label>
              Extra Studio Notes
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Adjustments, yarn substitutions..." rows={2} />
            </label>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">{saving ? "Saving..." : editing ? "Save changes" : "Save pattern"}</button>
            </div>
          </form>
        </div>
      )}

      {/* Preview Modal */}
      {previewPattern && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setPreviewPattern(null)}>
          <div className="yarn-modal" onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 760, maxHeight: "90vh", overflowY: "auto" }}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">PATTERN PREVIEW</span>
                <h2>{previewPattern.title}</h2>
              </div>
              <button type="button" onClick={() => setPreviewPattern(null)}><X size={19} /></button>
            </div>
            {previewPattern.description && <p style={{ fontSize: 14, lineHeight: 1.7 }}>{previewPattern.description}</p>}
            {previewPattern.materials && <p style={{ fontSize: 13, color: "var(--muted)" }}><strong>Materials:</strong> {previewPattern.materials}</p>}
            {previewPattern.notes && <p style={{ fontSize: 13, color: "var(--muted)" }}><strong>Notes:</strong> {previewPattern.notes}</p>}

            {previewText !== null && (
              <pre style={{ background: "var(--purple-pale)", padding: 14, borderRadius: 12, overflowX: "auto", fontSize: 12, whiteSpace: "pre-wrap" }}>
                {previewText}
              </pre>
            )}
            {previewUrl && previewPattern.fileMimeType?.startsWith("image/") && (
              <img src={previewUrl} alt={previewPattern.title} style={{ width: "100%", borderRadius: 12, border: "1px solid var(--line)" }} />
            )}
            {previewUrl && previewPattern.fileMimeType === "application/pdf" && (
              <iframe src={previewUrl} title={previewPattern.title} style={{ width: "100%", height: 480, borderRadius: 12, border: "1px solid var(--line)" }} />
            )}
            {previewPattern.fileAssetId && !previewUrl && previewText === null && (
              <p style={{ fontSize: 13, color: "var(--muted)" }}>
                Inline preview is not available for DOCX files — click Download to open in your document viewer.
              </p>
            )}
            <div className="yarn-modal-actions">
              {previewPattern.fileAssetId && (
                <button type="button" className="yarn-button yarn-button-primary" onClick={() => void handleDownload(previewPattern)}>
                  <Download size={15} /> Download original file
                </button>
              )}
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setPreviewPattern(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmModal
          open
          title="Delete pattern?"
          message={`Delete "${deleteTarget.title}" and its attached uploaded file permanently?`}
          confirmLabel="Delete pattern"
          danger
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}
