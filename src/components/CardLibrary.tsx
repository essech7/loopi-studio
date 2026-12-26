import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type MediaAsset,
  type Product,
  type ScoopCard,
  type ScoopCardRarity,
  type ScoopTier,
} from "../db/database";
import {
  Plus,
  Search,
  Edit3,
  Copy,
  Trash2,
  X,
  Upload,
  Sparkles,
  Check,
  RefreshCw,
} from "lucide-react";
import { LOLA_POSES, formatFileSize, validateImageFile } from "../utils/lolaAssets";
import { formatTnd, logActivity, parseTndToMillimes } from "../utils/format";
import { VictorianTarotFace } from "./VictorianTarotCard";
import ConfirmModal from "./ConfirmModal";

const FRAME_THEMES: { value: NonNullable<ScoopCard["frameTheme"]>; label: string }[] = [
  { value: "dusty-rose", label: "Dusty Rose" },
  { value: "botanical-plum", label: "Botanical Plum" },
  { value: "antique-sepia", label: "Antique Sepia" },
  { value: "royal-gold", label: "Royal Gold" },
];

export default function CardLibrary() {
  const [cards, setCards] = useState<ScoopCard[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [tiers, setTiers] = useState<ScoopTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [rarityFilter, setRarityFilter] = useState<"all" | ScoopCardRarity>("all");
  const [showModal, setShowModal] = useState(false);
  const [editingCard, setEditingCard] = useState<ScoopCard | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ScoopCard | null>(null);

  // Form fields
  const [name, setName] = useState("");
  const [romanNumeral, setRomanNumeral] = useState("");
  const [productId, setProductId] = useState("");
  const [category, setCategory] = useState("Keychain");
  const [rarity, setRarity] = useState<ScoopCardRarity>("standard");
  const [frameTheme, setFrameTheme] = useState<NonNullable<ScoopCard["frameTheme"]>>("dusty-rose");
  const [lolaPoseId, setLolaPoseId] = useState(LOLA_POSES[5].id);
  const [adminValue, setAdminValue] = useState("");
  const [copyCount, setCopyCount] = useState("1");
  const [isEligible, setIsEligible] = useState(true);
  const [isAvailable, setIsAvailable] = useState(true);
  const [eligibleTierIds, setEligibleTierIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [artworkFile, setArtworkFile] = useState<File | null>(null);
  const [removeExistingArt, setRemoveExistingArt] = useState(false);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3200);
  }

  async function refresh() {
    setLoading(true);
    try {
      const [c, p, t] = await Promise.all([
        db.scoopCards.toArray(),
        db.products.toArray(),
        db.scoopTiers.toArray(),
      ]);
      setCards(c.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      setProducts(p);
      setTiers(t.filter((tier) => !tier.isArchived));
    } catch (err) {
      console.error(err);
      setError("Could not load card library.");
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

  function openNewCard() {
    setEditingCard(null);
    setName("");
    setRomanNumeral("");
    setProductId("");
    setCategory("Keychain");
    setRarity("standard");
    setFrameTheme("dusty-rose");
    setLolaPoseId(LOLA_POSES[Math.floor(Math.random() * LOLA_POSES.length)].id);
    setAdminValue("");
    setCopyCount("1");
    setIsEligible(true);
    setIsAvailable(true);
    setEligibleTierIds([]);
    setNotes("");
    setArtworkFile(null);
    setRemoveExistingArt(false);
    setError("");
    setShowModal(true);
  }

  function openEditCard(card: ScoopCard) {
    setEditingCard(card);
    setName(card.name);
    setRomanNumeral(card.romanNumeral ?? "");
    setProductId(card.productId ?? "");
    setCategory(card.category ?? "");
    setRarity(card.rarity);
    setFrameTheme(card.frameTheme ?? "dusty-rose");
    setLolaPoseId(card.lolaPoseId ?? LOLA_POSES[5].id);
    setAdminValue(card.adminValueMillimes !== undefined ? String(card.adminValueMillimes / 1000) : "");
    setCopyCount(String(card.copyCount || 1));
    setIsEligible(card.isEligible);
    setIsAvailable(card.isAvailable);
    setEligibleTierIds(card.eligibleTierIds ?? []);
    setNotes(card.notes ?? "");
    setArtworkFile(null);
    setRemoveExistingArt(false);
    setError("");
    setShowModal(true);
  }

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    if (!name.trim()) {
      setError("Card name is required.");
      return;
    }

    const copies = Math.max(1, Math.min(50, Math.round(Number(copyCount) || 1)));
    const valMillimes = adminValue.trim() ? parseTndToMillimes(adminValue) : undefined;

    if (artworkFile) {
      const validationError = validateImageFile(artworkFile);
      if (validationError) {
        setError(validationError);
        return;
      }
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const cardId = editingCard?.id ?? createId();
      let artworkMediaId = removeExistingArt ? undefined : editingCard?.artworkMediaId;

      if (artworkFile) {
        const assetId = createId();
        const asset: MediaAsset = {
          id: assetId,
          ownerType: "scoop-card",
          ownerId: cardId,
          filename: artworkFile.name,
          mimeType: artworkFile.type || "image/png",
          sizeBytes: artworkFile.size,
          blob: artworkFile,
          ...now,
        };
        await db.mediaAssets.add(asset);
        if (editingCard?.artworkMediaId) {
          await db.mediaAssets.delete(editingCard.artworkMediaId);
        }
        artworkMediaId = assetId;
      } else if (removeExistingArt && editingCard?.artworkMediaId) {
        await db.mediaAssets.delete(editingCard.artworkMediaId);
      }

      const payload: ScoopCard = {
        id: cardId,
        name: name.trim(),
        romanNumeral: romanNumeral.trim() || undefined,
        productId: productId || undefined,
        category: category.trim() || undefined,
        rarity,
        lolaPoseId,
        artworkMediaId,
        frameTheme,
        adminValueMillimes: valMillimes,
        copyCount: copies,
        isEligible,
        isAvailable,
        eligibleTierIds: eligibleTierIds.length > 0 ? eligibleTierIds : undefined,
        notes: notes.trim() || undefined,
        createdAt: editingCard?.createdAt ?? now.createdAt,
        updatedAt: now.updatedAt,
      };

      await db.scoopCards.put(payload);
      await logActivity(editingCard ? "update" : "create", "scoopCard", `${editingCard ? "Updated" : "Added"} tarot card "${payload.name}" (${copies} copies)`, cardId);
      setShowModal(false);
      await refresh();
      showNotice(editingCard ? "Card updated." : "Card added to the deck.");
    } catch (err) {
      console.error(err);
      setError("Could not save card.");
    } finally {
      setSaving(false);
    }
  }

  async function duplicateCard(card: ScoopCard) {
    const now = createTimestamps();
    const copy: ScoopCard = {
      ...card,
      id: createId(),
      name: `${card.name} (Copy)`,
      artworkMediaId: undefined, // Avoid sharing deletable blob reference
      ...now,
    };
    await db.scoopCards.add(copy);
    await refresh();
    showNotice(`Duplicated "${card.name}".`);
  }

  async function adjustCopies(card: ScoopCard, delta: number) {
    const next = Math.max(1, Math.min(50, (card.copyCount || 1) + delta));
    await db.scoopCards.update(card.id, { copyCount: next, updatedAt: new Date().toISOString() });
    await refresh();
  }

  async function toggleAvailable(card: ScoopCard) {
    await db.scoopCards.update(card.id, {
      isAvailable: !card.isAvailable,
      updatedAt: new Date().toISOString(),
    });
    await refresh();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.artworkMediaId) {
        await db.mediaAssets.delete(deleteTarget.artworkMediaId);
      }
      await db.scoopCards.delete(deleteTarget.id);
      setDeleteTarget(null);
      await refresh();
      showNotice("Card removed from deck.");
    } catch (err) {
      console.error(err);
      setError("Could not delete card.");
    }
  }

  async function createStarterDeckFromLola() {
    const now = createTimestamps();
    const starters: ScoopCard[] = [
      { id: createId(), name: "The Yarn Charm", romanNumeral: "I", category: "Keychain", rarity: "standard", lolaPoseId: "pose-02", frameTheme: "dusty-rose", copyCount: 5, isEligible: true, isAvailable: true, notes: "Everyday charm card — assign your favorite mini keychain.", ...now },
      { id: createId(), name: "The Cozy Ribbon", romanNumeral: "II", category: "Bag Charm", rarity: "standard", lolaPoseId: "pose-01", frameTheme: "antique-sepia", copyCount: 4, isEligible: true, isAvailable: true, notes: "Soft bag charm draw.", ...now },
      { id: createId(), name: "The Bookmark", romanNumeral: "III", category: "Bookmark", rarity: "standard", lolaPoseId: "pose-05", frameTheme: "botanical-plum", copyCount: 3, isEligible: true, isAvailable: true, notes: "Mini crochet bookmark draw.", ...now },
      { id: createId(), name: "The Lucky Heart", romanNumeral: "VII", category: "Lucky Bonus", rarity: "purple", lolaPoseId: "pose-11", frameTheme: "botanical-plum", copyCount: 2, isEligible: true, isAvailable: true, notes: "Awards +1 additional free item.", ...now },
      { id: createId(), name: "The Golden Bunny", romanNumeral: "XIX", category: "Gold Upgrade", rarity: "gold", lolaPoseId: "pose-03", frameTheme: "royal-gold", copyCount: 1, isEligible: true, isAvailable: true, notes: "Upgrades to a higher-value treasure.", ...now },
      { id: createId(), name: "The Dreaming Moon", romanNumeral: "XVIII", category: "Wish Color", rarity: "wish-color", lolaPoseId: "pose-10", frameTheme: "dusty-rose", copyCount: 2, isEligible: true, isAvailable: true, notes: "Customer's preferred wish color pick.", ...now },
    ];
    await db.scoopCards.bulkAdd(starters);
    await refresh();
    showNotice("Starter Victorian tarot deck created! Link products and edit copies anytime.");
  }

  const totalInstances = cards.filter((c) => c.isAvailable && c.isEligible).reduce((s, c) => s + (c.copyCount || 1), 0);
  const goldInstances = cards.filter((c) => c.isAvailable && c.rarity === "gold").reduce((s, c) => s + (c.copyCount || 1), 0);
  const luckyInstances = cards.filter((c) => c.isAvailable && c.rarity === "purple").reduce((s, c) => s + (c.copyCount || 1), 0);

  const filtered = cards.filter((c) => {
    if (rarityFilter !== "all" && c.rarity !== rarityFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const prod = products.find((p) => p.id === c.productId);
    return (
      c.name.toLowerCase().includes(q) ||
      (c.category ?? "").toLowerCase().includes(q) ||
      (prod?.name ?? "").toLowerCase().includes(q)
    );
  });

  function toggleTierSelection(tid: string) {
    setEligibleTierIds((prev) => (prev.includes(tid) ? prev.filter((id) => id !== tid) : [...prev, tid]));
  }

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / VICTORIAN DECK</span>
          <h1>Mystery Scoop <span className="brand-accent-script">Card Library</span></h1>
          <p>Design antique tarot-inspired cards featuring Lola. Manage multiple copies of each card to shape your physical deck odds.</p>
        </div>

        <div className="yarn-heading-actions">
          <button className="yarn-button yarn-button-secondary" type="button" onClick={() => void refresh()} aria-label="Refresh cards">
            <RefreshCw size={16} />
          </button>
          <button className="yarn-button yarn-button-primary" type="button" onClick={openNewCard}>
            <Plus size={16} /> New tarot card
          </button>
        </div>
      </header>

      {error && (
        <div className="yarn-error" role="alert">
          {error}
          <button type="button" onClick={() => setError("")} aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}
      {notice && (
        <div className="inline-success" role="status"><Check size={16} /> {notice}</div>
      )}

      <div className="loopi-kpi-grid">
        <div className="loopi-kpi-card highlight">
          <span>Unique card designs</span>
          <strong>{cards.length}</strong>
          <small>Illustrated templates</small>
        </div>
        <div className="loopi-kpi-card">
          <span>Active deck instances</span>
          <strong>{totalInstances}</strong>
          <small>Total copies in draw pool</small>
        </div>
        <div className="loopi-kpi-card">
          <span>Lucky +1 copies</span>
          <strong>{luckyInstances}</strong>
          <small>Purple bonus cards</small>
        </div>
        <div className="loopi-kpi-card">
          <span>Gold upgrade copies</span>
          <strong>{goldInstances}</strong>
          <small>Highest treasure tier</small>
        </div>
      </div>

      <div className="yarn-collection-toolbar" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="yarn-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search cards, categories, or linked products..."
          />
        </div>
        <div className="filter-chips">
          {(["all", "standard", "purple", "gold", "wish-color"] as const).map((r) => (
            <button
              key={r}
              type="button"
              className={`filter-chip ${rarityFilter === r ? "active" : ""}`}
              onClick={() => setRarityFilter(r)}
            >
              {r === "all" ? "All cards" : r === "purple" ? "Lucky" : r === "wish-color" ? "Wish Color" : r.charAt(0).toUpperCase() + r.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="yarn-empty">Loading Victorian deck...</div>
      ) : filtered.length === 0 ? (
        <div className="yarn-empty">
          <Sparkles size={32} />
          <h3>{cards.length === 0 ? "Your Victorian deck is empty" : "No matching cards"}</h3>
          <p>
            {cards.length === 0
              ? "Create original Loopi tarot cards featuring Lola, or generate an editable starter deck."
              : "Try clearing your search or rarity filter."}
          </p>
          {cards.length === 0 && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
              <button className="yarn-button yarn-button-primary" type="button" onClick={openNewCard}>
                <Plus size={15} /> Create first card
              </button>
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => void createStarterDeckFromLola()}>
                <Sparkles size={15} /> Load starter Lola deck
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="card-library-grid">
          {filtered.map((card) => {
            const linkedProd = products.find((p) => p.id === card.productId);
            return (
              <article className="card-library-item" key={card.id} style={{ opacity: card.isAvailable ? 1 : 0.62 }}>
                <VictorianTarotFace
                  title={card.name}
                  category={card.category ?? linkedProd?.category ?? "Crochet Charm"}
                  romanNumeral={card.romanNumeral}
                  rarity={card.rarity}
                  lolaPoseId={card.lolaPoseId}
                  artworkMediaId={card.artworkMediaId}
                  frameTheme={card.frameTheme}
                  maxWidth={190}
                />
                <div className="card-library-meta">
                  <strong style={{ fontSize: 13 }}>{card.name}</strong>
                  <small style={{ color: "var(--muted)", fontSize: 11 }}>
                    {linkedProd ? `Product: ${linkedProd.name}` : "Unlinked template"}
                    {card.adminValueMillimes !== undefined ? ` · ${formatTnd(card.adminValueMillimes)}` : ""}
                  </small>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 4 }}>
                    <button
                      type="button"
                      className="filter-chip"
                      style={{ minHeight: 28, padding: "0 8px" }}
                      onClick={() => void adjustCopies(card, -1)}
                      aria-label={`Decrease copies of ${card.name}`}
                    >
                      −
                    </button>
                    <span className="tabular" style={{ fontSize: 12, fontWeight: 700 }}>
                      ×{card.copyCount || 1} in deck
                    </span>
                    <button
                      type="button"
                      className="filter-chip"
                      style={{ minHeight: 28, padding: "0 8px" }}
                      onClick={() => void adjustCopies(card, 1)}
                      aria-label={`Increase copies of ${card.name}`}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="card-library-actions">
                  <button type="button" onClick={() => openEditCard(card)}><Edit3 size={12} /> Edit</button>
                  <button type="button" onClick={() => void duplicateCard(card)}><Copy size={12} /> Duplicate</button>
                  <button type="button" onClick={() => void toggleAvailable(card)}>
                    {card.isAvailable ? "Disable" : "Enable"}
                  </button>
                  <button type="button" onClick={() => setDeleteTarget(card)} aria-label={`Delete ${card.name}`}>
                    <Trash2 size={12} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowModal(false)}>
          <form className="yarn-modal" onSubmit={handleSave} onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 660 }}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">VICTORIAN TAROT CARD</span>
                <h2>{editingCard ? "Edit card design" : "Create new card"}</h2>
              </div>
              <button type="button" onClick={() => setShowModal(false)} aria-label="Close"><X size={19} /></button>
            </div>

            <div style={{ display: "flex", justifyContent: "center", padding: "8px 0" }}>
              <VictorianTarotFace
                title={name || "Card Title"}
                category={category || "Crochet Charm"}
                romanNumeral={romanNumeral || undefined}
                rarity={rarity}
                lolaPoseId={lolaPoseId}
                artworkMediaId={!artworkFile && !removeExistingArt ? editingCard?.artworkMediaId : undefined}
                frameTheme={frameTheme}
                maxWidth={165}
              />
            </div>

            <div className="yarn-form-grid">
              <label>
                Card Name *
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. The Daisy Bunny" required />
              </label>
              <label>
                Roman Numeral (optional)
                <input value={romanNumeral} onChange={(e) => setRomanNumeral(e.target.value)} placeholder="e.g. VII, XIX" />
              </label>
            </div>

            <div className="yarn-form-grid">
              <label>
                Linked Product
                <select
                  value={productId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setProductId(id);
                    const prod = products.find((p) => p.id === id);
                    if (prod) {
                      if (!name) setName(prod.name);
                      if (prod.category) setCategory(prod.category);
                    }
                  }}
                >
                  <option value="">None (template card)</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} {p.category ? `(${p.category})` : ""}</option>
                  ))}
                </select>
              </label>
              <label>
                Category
                <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Keychain, Bookmark" />
              </label>
            </div>

            <div className="yarn-form-grid">
              <label>
                Rarity / Classification
                <select value={rarity} onChange={(e) => setRarity(e.target.value as ScoopCardRarity)}>
                  <option value="standard">Standard (1 item)</option>
                  <option value="purple">Purple Lucky (+1 free item)</option>
                  <option value="gold">Gold Upgrade (higher value)</option>
                  <option value="wish-color">Wish Color</option>
                </select>
              </label>
              <label>
                Antique Frame Theme
                <select value={frameTheme} onChange={(e) => setFrameTheme(e.target.value as NonNullable<ScoopCard["frameTheme"]>)}>
                  {FRAME_THEMES.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="yarn-form-grid">
              <label>
                Deck Copies (repeated cards)
                <input type="number" min="1" max="50" value={copyCount} onChange={(e) => setCopyCount(e.target.value)} />
              </label>
              <label>
                Admin Value (TND, optional)
                <input type="number" step="0.5" min="0" value={adminValue} onChange={(e) => setAdminValue(e.target.value)} placeholder="Hidden on card face" />
              </label>
            </div>

            <div>
              <span style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Choose Lola&apos;s pose inside frame</span>
              <div className="pose-picker-grid">
                {LOLA_POSES.map((pose) => (
                  <button
                    key={pose.id}
                    type="button"
                    className={`pose-picker-item ${lolaPoseId === pose.id ? "selected" : ""}`}
                    onClick={() => setLolaPoseId(pose.id)}
                  >
                    <img src={pose.url} alt={pose.label} loading="lazy" />
                    <span>{pose.label.split(" ")[0]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Optional custom artwork upload (JPG, PNG, WEBP)</span>
              <div className="upload-dropzone" onClick={() => fileRef.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && fileRef.current?.click()}>
                <Upload size={18} />
                <span style={{ fontSize: 12 }}>
                  {artworkFile
                    ? `Selected: ${artworkFile.name} (${formatFileSize(artworkFile.size)})`
                    : editingCard?.artworkMediaId && !removeExistingArt
                    ? "Custom artwork attached — click to replace"
                    : "Click to upload custom card illustration (max 10 MB)"}
                </span>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setArtworkFile(file);
                    setRemoveExistingArt(false);
                  }
                }}
              />
              {editingCard?.artworkMediaId && !removeExistingArt && !artworkFile && (
                <button type="button" className="yarn-text-button" onClick={() => setRemoveExistingArt(true)}>
                  Remove custom artwork (use Lola pose)
                </button>
              )}
            </div>

            {tiers.length > 0 && (
              <div>
                <span style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                  Eligible tiers (leave empty for all tiers)
                </span>
                <div className="filter-chips">
                  {tiers.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`filter-chip ${eligibleTierIds.includes(t.id) ? "active" : ""}`}
                      onClick={() => toggleTierSelection(t.id)}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
              <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <input type="checkbox" checked={isEligible} onChange={(e) => setIsEligible(e.target.checked)} style={{ width: "auto", minHeight: "auto" }} />
                <span>Eligible for draws</span>
              </label>
              <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} style={{ width: "auto", minHeight: "auto" }} />
                <span>Available in deck</span>
              </label>
            </div>

            <label>
              Admin notes
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Internal card notes..." />
            </label>

            <div className="yarn-modal-actions">
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" className="yarn-button yarn-button-primary" disabled={saving}>
                {saving ? "Saving..." : editingCard ? "Save card" : "Add to library"}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <ConfirmModal
          open
          title="Delete tarot card?"
          message={`Permanently delete "${deleteTarget.name}" (${deleteTarget.copyCount || 1} deck copies) and any uploaded custom artwork?`}
          confirmLabel="Delete card"
          danger
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}
