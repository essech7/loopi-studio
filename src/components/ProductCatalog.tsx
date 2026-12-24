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

export default function ProductCatalog() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Form fields
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Keychain");
  const [description, setDescription] = useState("");
  const [basePrice, setBasePrice] = useState("15");
  const [productionCost, setProductionCost] = useState("5");
  const [material, setMaterial] = useState("");
  const [colorTheme, setColorTheme] = useState("");
  const [isActive, setIsActive] = useState(true);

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
    setBasePrice("15");
    setProductionCost("5");
    setMaterial("");
    setColorTheme("");
    setIsActive(true);
    setEditingId(null);
  }

  function openEdit(prod: Product) {
    setSku(prod.sku ?? "");
    setName(prod.name);
    setCategory(prod.category ?? "Keychain");
    setDescription(prod.description ?? "");
    setBasePrice(prod.basePriceMillimes ? (prod.basePriceMillimes / 1000).toString() : "15");
    setProductionCost(prod.productionCostMillimes ? (prod.productionCostMillimes / 1000).toString() : "5");
    setMaterial(prod.material ?? "");
    setColorTheme(prod.colorTheme ?? "");
    setIsActive(prod.isActive);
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
      const priceMillimes = Math.round(Number(basePrice) * 1000) || 0;
      const costMillimes = Math.round(Number(productionCost) * 1000) || 0;

      if (editingId) {
        await db.products.update(editingId, {
          sku: sku.trim() || undefined,
          name: name.trim(),
          category: category.trim() || undefined,
          description: description.trim() || undefined,
          basePriceMillimes: priceMillimes,
          productionCostMillimes: costMillimes,
          material: material.trim() || undefined,
          colorTheme: colorTheme.trim() || undefined,
          isActive,
          updatedAt: now.updatedAt,
        });
      } else {
        const product: Product = {
          id: createId(),
          sku: sku.trim() || undefined,
          name: name.trim(),
          category: category.trim() || undefined,
          description: description.trim() || undefined,
          basePriceMillimes: priceMillimes,
          productionCostMillimes: costMillimes,
          material: material.trim() || undefined,
          colorTheme: colorTheme.trim() || undefined,
          isActive,
          ...now,
        };
        await db.products.add(product);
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

  async function deleteProduct(id: string) {
    if (!window.confirm("Permanently delete this product definition?")) return;
    try {
      await db.products.delete(id);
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
          <p>Define reusable crochet items, pricing, materials, and categories for Loopi.</p>
        </div>

        <div className="yarn-heading-actions">
          <button
            className="yarn-button yarn-button-secondary"
            onClick={() => void refresh()}
            type="button"
            title="Refresh catalog"
          >
            <RefreshCw size={16} />
          </button>

          <button
            className="yarn-button yarn-button-primary"
            onClick={() => {
              resetForm();
              setError("");
              setShowForm(true);
            }}
            type="button"
          >
            <Plus size={17} />
            Add product
          </button>
        </div>
      </header>

      {error && (
        <div className="yarn-error" role="alert">
          {error}
          <button onClick={() => setError("")} type="button" aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="yarn-collection-toolbar">
        <div className="yarn-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, SKU, category or theme..."
          />
        </div>
      </div>

      {loading ? (
        <div className="yarn-empty">Loading product catalog...</div>
      ) : filteredProducts.length === 0 ? (
        <div className="yarn-empty">
          <Boxes size={32} />
          <h3>No products defined yet</h3>
          <p>Add your first crochet product definition to start batch production.</p>
          <button
            className="yarn-button yarn-button-primary"
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            type="button"
          >
            <Plus size={16} /> Add product definition
          </button>
        </div>
      ) : (
        <div className="yarn-list">
          {filteredProducts.map((p) => (
            <article className="yarn-row" key={p.id}>
              <div className="yarn-swatch" aria-hidden="true">
                <Boxes size={18} style={{ margin: "10px" }} />
              </div>
              <div className="yarn-row-main">
                <strong>{p.name}</strong>
                <p>
                  {p.category ?? "General"}
                  {p.sku ? ` · SKU: ${p.sku}` : ""}
                  {p.colorTheme ? ` · Theme: ${p.colorTheme}` : ""}
                </p>
                <small>
                  {p.material ? `Material: ${p.material}` : ""}
                  {p.material && p.basePriceMillimes ? " · " : ""}
                  {p.basePriceMillimes ? `Price: ${p.basePriceMillimes / 1000} TND` : ""}
                  {p.productionCostMillimes ? ` · Cost: ${p.productionCostMillimes / 1000} TND` : ""}
                </small>
              </div>
              <div className="yarn-row-stock">
                <span className={`badge ${p.isActive ? "active" : ""}`}>
                  {p.isActive ? "Active" : "Inactive"}
                </span>
              </div>
              <div className="yarn-row-actions">
                <button type="button" onClick={() => openEdit(p)} title="Edit product">
                  <Edit3 size={14} /> Edit
                </button>
                <button type="button" onClick={() => void deleteProduct(p.id)} title="Delete product">
                  <Trash2 size={14} /> Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {showForm && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowForm(false)}>
          <form
            className="yarn-modal"
            onSubmit={saveProduct}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">PRODUCT CATALOG</span>
                <h2>{editingId ? "Edit product definition" : "New product definition"}</h2>
              </div>
              <button type="button" onClick={() => setShowForm(false)}>
                <X size={19} />
              </button>
            </div>

            <div className="yarn-form-grid">
              <label>
                Product Name *
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Daisy Keychain"
                  required
                />
              </label>
              <label>
                SKU / Code
                <input
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="e.g. KEY-DAISY-01"
                />
              </label>
            </div>

            <div className="yarn-form-grid">
              <label>
                Category
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="e.g. Keychain, Plushie, Bag"
                />
              </label>
              <label>
                Color Theme
                <input
                  value={colorTheme}
                  onChange={(e) => setColorTheme(e.target.value)}
                  placeholder="e.g. Pastel, Pink, Neutral"
                />
              </label>
            </div>

            <div className="yarn-form-grid">
              <label>
                Base Price (TND)
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={basePrice}
                  onChange={(e) => setBasePrice(e.target.value)}
                />
              </label>
              <label>
                Production Cost (TND)
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={productionCost}
                  onChange={(e) => setProductionCost(e.target.value)}
                />
              </label>
            </div>

            <label>
              Material / Yarn Details
              <input
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="e.g. Cotton DK 100%"
              />
            </label>

            <label>
              Description
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief description of the finished piece..."
                rows={2}
              />
            </label>

            <label style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                style={{ width: "auto", minHeight: "auto" }}
              />
              <span>Active in catalog</span>
            </label>

            <div className="yarn-modal-actions">
              <button
                className="yarn-button yarn-button-secondary"
                type="button"
                onClick={() => setShowForm(false)}
              >
                Cancel
              </button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">
                {saving ? "Saving..." : editingId ? "Save changes" : "Create product"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
