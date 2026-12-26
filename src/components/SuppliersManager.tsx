import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Archive,
  RotateCcw,
  Star,
  Phone,
  Mail,
  MapPin,
  Clock,
  ExternalLink,
  X,
} from "lucide-react";
import {
  db,
  createId,
  createTimestamps,
  type Supplier,
  type SupplierCategory,
  type YarnLot,
} from "../db/database";
import { isValidHttpUrl, logActivity } from "../utils/format";
import { playAtelierSound, triggerHaptic } from "../utils/lolaAssets";
import ConfirmModal from "./ConfirmModal";
import { AtelierModal, AtelierStagger, AtelierStaggerItem, LolaMoment } from "./AtelierMotion";

const CATEGORY_LABELS: Record<SupplierCategory, string> = {
  yarn: "Yarn & fibers",
  "hooks-tools": "Hooks & tools",
  packaging: "Packaging",
  "charms-hardware": "Charms & hardware",
  printing: "Printing & cards",
  other: "Other supplies",
};

export default function SuppliersManager() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [yarnLots, setYarnLots] = useState<YarnLot[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | SupplierCategory>("all");
  const [showArchived, setShowArchived] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<SupplierCategory>("yarn");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [instagram, setInstagram] = useState("");
  const [website, setWebsite] = useState("");
  const [location, setLocation] = useState("");
  const [leadTimeDays, setLeadTimeDays] = useState("");
  const [materials, setMaterials] = useState("");
  const [notes, setNotes] = useState("");

  async function refresh() {
    const [sups, lots] = await Promise.all([
      db.suppliers.toArray(),
      db.yarnLots.toArray(),
    ]);
    sups.sort((a, b) => {
      if (Boolean(a.isFavorite) !== Boolean(b.isFavorite)) return a.isFavorite ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    setSuppliers(sups);
    setYarnLots(lots);
    setLoading(false);
  }

  useEffect(() => {
    const t = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  function flash(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3200);
  }

  function openNew() {
    setEditing(null);
    setName("");
    setCategory("yarn");
    setContactName("");
    setPhone("");
    setEmail("");
    setInstagram("");
    setWebsite("");
    setLocation("");
    setLeadTimeDays("");
    setMaterials("");
    setNotes("");
    setError("");
    setShowModal(true);
  }

  function openEdit(s: Supplier) {
    setEditing(s);
    setName(s.name);
    setCategory(s.category);
    setContactName(s.contactName ?? "");
    setPhone(s.phone ?? "");
    setEmail(s.email ?? "");
    setInstagram(s.instagram ?? "");
    setWebsite(s.website ?? "");
    setLocation(s.location ?? "");
    setLeadTimeDays(s.leadTimeDays ? String(s.leadTimeDays) : "");
    setMaterials(s.materials ?? "");
    setNotes(s.notes ?? "");
    setError("");
    setShowModal(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError("");
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Please enter a supplier name.");
      return;
    }
    const cleanWeb = website.trim();
    if (cleanWeb && !isValidHttpUrl(cleanWeb)) {
      setError("Website must start with http:// or https://");
      return;
    }

    setSaving(true);
    try {
      const parsedLead = leadTimeDays.trim() ? Number(leadTimeDays) : undefined;
      const now = createTimestamps();
      const fields = {
        name: trimmedName,
        category,
        contactName: contactName.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        instagram: instagram.trim() || undefined,
        website: cleanWeb || undefined,
        location: location.trim() || undefined,
        leadTimeDays: parsedLead && Number.isFinite(parsedLead) && parsedLead > 0 ? Math.round(parsedLead) : undefined,
        materials: materials.trim() || undefined,
        notes: notes.trim() || undefined,
      };
      if (editing) {
        await db.suppliers.update(editing.id, { ...fields, updatedAt: now.updatedAt });
        await logActivity("update", "supplier", `Updated supplier ${trimmedName}`, editing.id);
        flash("Supplier updated.");
      } else {
        const id = createId();
        await db.suppliers.add({ id, ...fields, isFavorite: false, isArchived: false, ...now });
        await logActivity("create", "supplier", `Added supplier ${trimmedName}`, id);
        flash("Supplier added to your directory.");
      }
      playAtelierSound("save");
      triggerHaptic("tap");
      setShowModal(false);
      await refresh();
    } catch {
      setError("Could not save supplier. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleFavorite(s: Supplier) {
    await db.suppliers.update(s.id, {
      isFavorite: !s.isFavorite,
      updatedAt: new Date().toISOString(),
    });
    playAtelierSound("select");
    await refresh();
  }

  async function toggleArchive(s: Supplier) {
    await db.suppliers.update(s.id, {
      isArchived: !s.isArchived,
      updatedAt: new Date().toISOString(),
    });
    playAtelierSound("save");
    flash(s.isArchived ? "Supplier restored." : "Supplier archived.");
    await refresh();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await db.suppliers.delete(deleteTarget.id);
    await logActivity("delete", "supplier", `Deleted supplier ${deleteTarget.name}`, deleteTarget.id);
    setDeleteTarget(null);
    playAtelierSound("save");
    flash("Supplier removed.");
    await refresh();
  }

  const linkedLotCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lot of yarnLots) {
      if (lot.supplierId) counts.set(lot.supplierId, (counts.get(lot.supplierId) ?? 0) + 1);
    }
    return counts;
  }, [yarnLots]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (Boolean(s.isArchived) !== showArchived) return false;
      if (categoryFilter !== "all" && s.category !== categoryFilter) return false;
      if (!q) return true;
      return [s.name, s.contactName, s.materials, s.location, s.instagram, s.notes]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [suppliers, showArchived, categoryFilter, search]);

  const activeCount = suppliers.filter((s) => !s.isArchived).length;
  const favCount = suppliers.filter((s) => !s.isArchived && s.isFavorite).length;

  return (
    <section className="yarn-page">
      <div className="yarn-heading">
        <div>
          <span className="eyebrow">SUPPLY LEDGER</span>
          <h1>Suppliers</h1>
          <p>Trusted yarn shops, hardware makers, printers, and packaging partners for Loopi.</p>
        </div>
        <div className="yarn-actions">
          <button
            type="button"
            className="yarn-button yarn-button-secondary"
            onClick={() => setShowArchived((v) => !v)}
          >
            {showArchived ? "Active directory" : "Archived"}
          </button>
          <button type="button" className="yarn-button yarn-button-primary" onClick={openNew}>
            <Plus size={16} /> Add supplier
          </button>
        </div>
      </div>

      {notice && <div className="yarn-notice">{notice}</div>}

      <div className="stats-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", marginBottom: 18 }}>
        <article className="stat-card">
          <div className="stat-top"><span>Active suppliers</span></div>
          <div className="stat-value tabular-nums">{activeCount}</div>
          <div className="stat-foot">Saved in local atelier ledger</div>
        </article>
        <article className="stat-card">
          <div className="stat-top"><span>Preferred partners</span></div>
          <div className="stat-value tabular-nums">{favCount}</div>
          <div className="stat-foot">Starred for quick reorders</div>
        </article>
        <article className="stat-card">
          <div className="stat-top"><span>Linked yarn lots</span></div>
          <div className="stat-value tabular-nums">
            {Array.from(linkedLotCount.values()).reduce((a, b) => a + b, 0)}
          </div>
          <div className="stat-foot">Connected to inventory</div>
        </article>
      </div>

      <div className="atelier-toolbar panel" style={{ marginBottom: 18 }}>
        <div className="yarn-search" style={{ flex: 1, minWidth: 220 }}>
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search suppliers, materials, or cities…"
          />
        </div>
        <div className="atelier-filter-row">
          <button
            type="button"
            className={`filter-chip ${categoryFilter === "all" ? "active" : ""}`}
            onClick={() => setCategoryFilter("all")}
          >
            All
          </button>
          {(Object.keys(CATEGORY_LABELS) as SupplierCategory[]).map((cat) => (
            <button
              type="button"
              key={cat}
              className={`filter-chip ${categoryFilter === cat ? "active" : ""}`}
              onClick={() => setCategoryFilter(cat)}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="panel" style={{ padding: 36, textAlign: "center" }}>Loading supplier ledger…</div>
      ) : filtered.length === 0 ? (
        <div className="panel atelier-empty-lola">
          <LolaMoment poseId="pose-04" size={96} mood="peek" alt="Lola peeking into suppliers directory" />
          <h3>{showArchived ? "No archived suppliers" : "No suppliers yet"}</h3>
          <p>
            {showArchived
              ? "Archived suppliers appear here when you retire old contacts."
              : "Record your favorite yarn shops, charm vendors, and packaging printers to keep reorders effortless."}
          </p>
          {!showArchived && (
            <button type="button" className="yarn-button yarn-button-primary" onClick={openNew}>
              <Plus size={15} /> Add first supplier
            </button>
          )}
        </div>
      ) : (
        <AtelierStagger className="suppliers-grid">
          {filtered.map((s) => {
            const lotCount = linkedLotCount.get(s.id) ?? 0;
            return (
              <AtelierStaggerItem key={s.id}>
                <article className="panel supplier-card">
                  <div className="supplier-card-top">
                    <div>
                      <span className="eyebrow">{CATEGORY_LABELS[s.category]}</span>
                      <h3>{s.name}</h3>
                      {s.contactName && <small className="supplier-contact">{s.contactName}</small>}
                    </div>
                    <button
                      type="button"
                      className={`supplier-star-btn ${s.isFavorite ? "active" : ""}`}
                      onClick={() => void toggleFavorite(s)}
                      aria-label={s.isFavorite ? "Remove from favorites" : "Mark as favorite"}
                    >
                      <Star size={16} fill={s.isFavorite ? "currentColor" : "none"} />
                    </button>
                  </div>

                  {s.materials && <p className="supplier-materials">{s.materials}</p>}

                  <div className="supplier-meta">
                    {s.location && (
                      <span><MapPin size={13} /> {s.location}</span>
                    )}
                    {s.phone && (
                      <span><Phone size={13} /> {s.phone}</span>
                    )}
                    {s.email && (
                      <span><Mail size={13} /> {s.email}</span>
                    )}
                    {s.leadTimeDays && (
                      <span><Clock size={13} /> {s.leadTimeDays}d lead time</span>
                    )}
                    {s.instagram && <span>IG: {s.instagram}</span>}
                    {s.website && (
                      <a href={s.website} target="_blank" rel="noreferrer noopener" className="supplier-link">
                        <ExternalLink size={12} /> Website
                      </a>
                    )}
                  </div>

                  {s.notes && <p className="supplier-notes">{s.notes}</p>}

                  <div className="supplier-footer">
                    <small>{lotCount > 0 ? `${lotCount} linked yarn lot${lotCount === 1 ? "" : "s"}` : "No linked yarn lots yet"}</small>
                    <div className="yarn-row-actions">
                      <button type="button" onClick={() => openEdit(s)}>
                        <Edit3 size={13} /> Edit
                      </button>
                      <button type="button" onClick={() => void toggleArchive(s)}>
                        {s.isArchived ? <RotateCcw size={13} /> : <Archive size={13} />}
                        {s.isArchived ? "Restore" : "Archive"}
                      </button>
                      <button type="button" onClick={() => setDeleteTarget(s)} aria-label={`Delete ${s.name}`}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </article>
              </AtelierStaggerItem>
            );
          })}
        </AtelierStagger>
      )}

      <AtelierModal
        open={showModal}
        onClose={() => setShowModal(false)}
        maxWidth={560}
        ariaLabel={editing ? "Edit supplier" : "Add supplier"}
      >
        <form onSubmit={handleSave} style={{ display: "grid", gap: 14 }}>
          <div className="yarn-modal-heading">
            <h2>{editing ? "Edit supplier" : "Add supplier"}</h2>
            <button type="button" onClick={() => setShowModal(false)} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          {error && <div className="yarn-error">{error}</div>}
          <div className="yarn-form-grid">
            <label>
              Supplier name *
              <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. Mercerie El Medina" />
            </label>
            <label>
              Category
              <select value={category} onChange={(e) => setCategory(e.target.value as SupplierCategory)}>
                {(Object.keys(CATEGORY_LABELS) as SupplierCategory[]).map((cat) => (
                  <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="yarn-form-grid">
            <label>
              Contact person
              <input value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Optional" />
            </label>
            <label>
              Location / city
              <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Tunis" />
            </label>
          </div>
          <div className="yarn-form-grid">
            <label>
              Phone / WhatsApp
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+216…" />
            </label>
            <label>
              Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Optional" />
            </label>
          </div>
          <div className="yarn-form-grid">
            <label>
              Instagram handle
              <input value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@shopname" />
            </label>
            <label>
              Lead time (days)
              <input type="number" min="1" value={leadTimeDays} onChange={(e) => setLeadTimeDays(e.target.value)} placeholder="e.g. 3" />
            </label>
          </div>
          <label>
            Website URL
            <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" />
          </label>
          <label>
            Materials supplied
            <input value={materials} onChange={(e) => setMaterials(e.target.value)} placeholder="Milk cotton 5-ply, lobster clasps, satin ribbon…" />
          </label>
          <label>
            Notes
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Minimum order, payment terms, quality notes…" />
          </label>
          <div className="yarn-modal-actions">
            <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setShowModal(false)}>Cancel</button>
            <button type="submit" className="yarn-button yarn-button-primary" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add supplier"}
            </button>
          </div>
        </form>
      </AtelierModal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete supplier?"
        message={`Permanently delete "${deleteTarget?.name ?? ""}"? Any linked yarn lots keep their history.`}
        confirmLabel="Delete supplier"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
