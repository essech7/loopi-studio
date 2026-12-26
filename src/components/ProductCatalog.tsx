import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type Product,
} from "../db/database";
import {
  Plus,
  Search,
  Boxes,
  RefreshCw,
  X,
  Edit3,
  Trash2,
} from "lucide-react";
import ConfirmModal from "./ConfirmModal";
import { formatTnd } from "../utils/format";

export default function ProductCatalog() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Form fields (costs left empty by default — never invent costs!)
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Keychain");
  const [description, setDescription] = useState("");
  const [basePrice, setBasePrice] = useState("");
  const [productionCost, setProductionCost] = useState("");
  const [material, setMaterial] = useState("");
  const [colorTheme, setColorTheme] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [scoopEligible, setScoopEligible] = useState(true);
  const [rarity, setRarity] = useState<"standard" | "purple" | "gold">("standard");
  const [isGoldUpgradeEligible, setIsGoldUpgradeEligible] = useState(false);

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);
    try {
      const items = await db.products.toArray();
      setProducts(items);
    } catch (err) {
      console.error("Could not load product catalog:", err);
      setError("Could not load products. Please refresh.");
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

  function resetForm() {
    setSku("");
    setName("");
    setCategory("Keychain");
    setDescription("");
    setBasePrice("");
    setProductionCost("");
    setMaterial("");
    setColorTheme("");
    setIsActive(true);
    setScoopEligible(true);
    setRarity("standard");
    setIsGoldUpgradeEligible(false);
    setEditingId(null);
  }

  function openEdit(prod: Product) {
    setSku(prod.sku ?? "");
    setName(prod.name);
    setCategory(prod.category ?? "Keychain");
    setDescription(prod.description ?? "");
    setBasePrice(prod.basePriceMillimes !== undefined ? String(prod.basePriceMillimes / 1000) : "");
    setProductionCost(prod.productionCostMillimes !== undefined ? String(prod.productionCostMillimes / 1000) : "");
    setMaterial(prod.material ?? "");
    setColorTheme(prod.colorTheme ?? "");
    setIsActive(prod.isActive);
    setScoopEligible(prod.scoopEligible !== false);
    setRarity(prod.rarity ?? "standard");
    setIsGoldUpgradeEligible(Boolean(prod.isGoldUpgradeEligible));
    setEditingId(prod.id);
    setError("");
    setShowForm(true);
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!name.trim()) {
      setError("Please enter a product name.");
      return;
    }

    setSaving(true);

    try {
      const now = createTimestamps();
      const priceMillimes = basePrice.trim() !== "" ? Math.round(Number(basePrice) * 1000) : undefined;
      const costMillimes = productionCost.trim() !== "" ? Math.round(Number(productionCost) * 1000) : undefined;

      const fields = {
        sku: sku.trim() || undefined,
        name: name.trim(),
        category: category.trim() || undefined,
        description: description.trim() || undefined,
        basePriceMillimes: priceMillimes,
        productionCostMillimes: costMillimes,
        material: material.trim() || undefined,
        colorTheme: colorTheme.trim() || undefined,
        isActive,
        scoopEligible,
        rarity,
        isGoldUpgradeEligible,
      };

      if (editingId) {
        await db.products.update(editingId, { ...fields, updatedAt: now.updatedAt });
      } else {
        await db.products.add({ id: createId(), ...fields, ...now });
      }

      resetForm();
      setShowForm(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not save product. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteProduct() {
    if (!deleteTarget) return;
    try {
      await db.products.delete(deleteTarget.id);
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not delete product.");
    }
  }

  const filteredProducts = products.filter((p) => {
    const q = search.toLowerCase().trim();
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.sku && p.sku.toLowerCase().includes(q)) ||
      (p.category && p.category.toLowerCase().includes(q)) ||
      (p.colorTheme && p.colorTheme.toLowerCase().includes(q))
    );
  });

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / CATALOG</span>
          <h1>Product catalog</h1>
          <p>Define reusable crochet items, real pricing &amp; costs, materials, and Mystery Scoop eligibility.</p>
        </div>

        <div className="yarn-heading-actions">
          <button className="yarn-button yarn-button-secondary" onClick={() => void refresh()} type="button" title="Refresh catalog">
            <RefreshCw size={16} />
          </button>
          <button
            className="yarn-button yarn-button-primary"
            onClick={() => { resetForm(); setError(""); setShowForm(true); }}
            type="button"
          >
            <Plus size={17} /> Add product
          </button>
        </div>
      </header>

      {error && (
        <div className="yarn-error" role="alert">
          {error}
          <button onClick={() => setError("")} type="button" aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}

      <div className="yarn-collection-toolbar">
        <div className="yarn-search">
          <Search size={17} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, SKU, category or theme..." />
        </div>
      </div>

      {loading ? (
        <div className="yarn-empty">Loading product catalog...</div>
      ) : filteredProducts.length === 0 ? (
        <div className="yarn-empty">
          <Boxes size={32} />
          <h3>No products defined yet</h3>
          <p>Add your first crochet product definition to start batch production.</p>
          <button className="yarn-button yarn-button-primary" onClick={() => { resetForm(); setShowForm(true); }} type="button">
            <Plus size={16} /> Add product definition
          </button>
        </div>
      ) : (
        <div className="yarn-list">
          {filteredProducts.map((p) => (
            <article className="yarn-row" key={p.id}>
              <div className="yarn-swatch" aria-hidden="true"><Boxes size={18} style={{ margin: "10px" }} /></div>
              <div className="yarn-row-main">
                <strong>{p.name}</strong>
                <p>
                  {p.category ?? "General"}
                  {p.sku ? ` · SKU: ${p.sku}` : ""}
                  {p.colorTheme ? ` · Theme: ${p.colorTheme}` : ""}
                  {p.rarity && p.rarity !== "standard" ? ` · ${p.rarity.toUpperCase()}` : ""}
                </p>
                <small>
                  {p.basePriceMillimes !== undefined ? `Price: ${formatTnd(p.basePriceMillimes)}` : "Price: unset"}
                  {" · "}
                  {p.productionCostMillimes !== undefined ? `Cost: ${formatTnd(p.productionCostMillimes)}` : "Cost: unset"}
                  {p.scoopEligible === false ? " · Excluded from scoops" : ""}
                </small>
              </div>
              <div className="yarn-row-stock">
                <span className={`status-badge ${p.isActive ? "good" : ""}`}>{p.isActive ? "Active" : "Inactive"}</span>
              </div>
              <div className="yarn-row-actions">
                <button type="button" onClick={() => openEdit(p)}><Edit3 size={14} /> Edit</button>
                <button type="button" onClick={() => setDeleteTarget(p)}><Trash2 size={14} /> Delete</button>
              </div>
            </article>
          ))}
        </div>
      )}

      {showForm && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowForm(false)}>
          <form className="yarn-modal" onSubmit={saveProduct} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div><span className="yarn-eyebrow">PRODUCT CATALOG</span><h2>{editingId ? "Edit product" : "New product"}</h2></div>
              <button type="button" onClick={() => setShowForm(false)}><X size={19} /></button>
            </div>

            <div className="yarn-form-grid">
              <label>Product Name *<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Daisy Keychain" required /></label>
              <label>SKU / Code<input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="e.g. KEY-DAISY-01" /></label>
            </div>
            <div className="yarn-form-grid">
              <label>Category<input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Keychain, Plushie, Bag" /></label>
              <label>Color Theme<input value={colorTheme} onChange={(e) => setColorTheme(e.target.value)} placeholder="Pastel, Dusty Rose" /></label>
            </div>
            <div className="yarn-form-grid">
              <label>Base Price (TND, optional)<input type="number" step="0.5" min="0" value={basePrice} onChange={(e) => setBasePrice(e.target.value)} placeholder="Leave empty if unset" /></label>
              <label>Production Cost (TND, optional)<input type="number" step="0.5" min="0" value={productionCost} onChange={(e) => setProductionCost(e.target.value)} placeholder="Actual cost only" /></label>
            </div>
            <div className="yarn-form-grid">
              <label>
                Mystery Scoop Rarity
                <select value={rarity} onChange={(e) => setRarity(e.target.value as "standard" | "purple" | "gold")}>
                  <option value="standard">Standard</option>
                  <option value="purple">Purple Lucky Bonus</option>
                  <option value="gold">Gold Upgrade</option>
                </select>
              </label>
              <label>Material / Yarn Details<input value={material} onChange={(e) => setMaterial(e.target.value)} placeholder="e.g. Cotton DK 100%" /></label>
            </div>
            <label>Description<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} /></label>

            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} style={{ width: "auto", minHeight: "auto" }} />
                <span>Active</span>
              </label>
              <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <input type="checkbox" checked={scoopEligible} onChange={(e) => setScoopEligible(e.target.checked)} style={{ width: "auto", minHeight: "auto" }} />
                <span>Scoop eligible</span>
              </label>
              <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <input type="checkbox" checked={isGoldUpgradeEligible} onChange={(e) => setIsGoldUpgradeEligible(e.target.checked)} style={{ width: "auto", minHeight: "auto" }} />
                <span>Gold upgrade eligible</span>
              </label>
            </div>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowForm(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">{saving ? "Saving..." : editingId ? "Save changes" : "Create product"}</button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <ConfirmModal
          open
          title="Delete product?"
          message={`Permanently delete "${deleteTarget.name}" from the Product Catalog?`}
          confirmLabel="Delete product"
          danger
          onConfirm={() => void confirmDeleteProduct()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}
