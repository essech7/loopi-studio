import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type Product,
  type FinishedStockItem,
  type StockMovement,
} from "../db/database";
import {
  Plus,
  Search,
  ShoppingBag,
  RefreshCw,
  X,
  History,
  Scale,
} from "lucide-react";

export default function FinishedStock() {
  const [products, setProducts] = useState<Product[]>([]);
  const [stockItems, setStockItems] = useState<FinishedStockItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<"inventory" | "history">("inventory");
  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [selectedStockItem, setSelectedStockItem] = useState<FinishedStockItem | null>(null);

  // Form states
  const [addQuantity, setAddQuantity] = useState("1");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [adjustAmount, setAdjustAmount] = useState("1");

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);
    try {
      const [prods, stock, movs] = await Promise.all([
        db.products.toArray(),
        db.finishedStock.toArray(),
        db.stockMovements.toArray(),
      ]);
      setProducts(prods);
      setStockItems(stock);
      setMovements(movs);
      if (!selectedProductId && prods.length > 0) {
        setSelectedProductId(prods[0].id);
      }
    } catch (err) {
      console.error("Could not load finished stock:", err);
      setError("Could not load finished stock inventory.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh(false);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleAddStock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    if (!selectedProductId) {
      setError("Please select a product.");
      return;
    }

    const qty = Number(addQuantity);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) {
      setError("Enter a valid quantity of items to add.");
      return;
    }

    setSaving(true);
    try {
      const now = createTimestamps();

      await db.transaction("rw", [db.finishedStock, db.stockMovements], async () => {
        const item = await db.finishedStock.where("productId").equals(selectedProductId).first();

        if (item) {
          const newOnHand = item.quantityOnHand + qty;
          await db.finishedStock.update(item.id, {
            quantityOnHand: newOnHand,
            location: location.trim() || item.location,
            updatedAt: now.updatedAt,
          });

          const mov: StockMovement = {
            id: createId(),
            finishedStockId: item.id,
            type: "addition",
            quantityChange: qty,
            notes: notes.trim() || `Added ${qty} units to ready stock`,
            ...now,
          };
          await db.stockMovements.add(mov);
        } else {
          const newItemId = createId();
          const newItem: FinishedStockItem = {
            id: newItemId,
            productId: selectedProductId,
            quantityOnHand: qty,
            quantityReserved: 0,
            quantitySold: 0,
            location: location.trim() || undefined,
            notes: notes.trim() || undefined,
            ...now,
          };
          await db.finishedStock.add(newItem);

          const mov: StockMovement = {
            id: createId(),
            finishedStockId: newItemId,
            type: "addition",
            quantityChange: qty,
            notes: notes.trim() || `Initial batch of ${qty} units`,
            ...now,
          };
          await db.stockMovements.add(mov);
        }
      });

      setAddQuantity("1");
      setLocation("");
      setNotes("");
      setShowAddModal(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not add stock.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAdjustStock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    if (!selectedStockItem) return;

    const change = Number(adjustAmount);
    if (!Number.isFinite(change) || change === 0 || !Number.isInteger(change)) {
      setError("Enter a valid quantity change (positive or negative).");
      return;
    }

    setSaving(true);
    try {
      const now = createTimestamps();

      await db.transaction("rw", [db.finishedStock, db.stockMovements], async () => {
        const item = await db.finishedStock.get(selectedStockItem.id);
        if (!item) throw new Error("Stock record not found.");

        const newOnHand = item.quantityOnHand + change;
        if (newOnHand < item.quantityReserved) {
          throw new Error("Cannot reduce physical stock below currently reserved quantity.");
        }

        await db.finishedStock.update(item.id, {
          quantityOnHand: newOnHand,
          updatedAt: now.updatedAt,
        });

        const mov: StockMovement = {
          id: createId(),
          finishedStockId: item.id,
          type: "adjustment",
          quantityChange: change,
          notes: notes.trim() || `Manual stock adjustment (${change > 0 ? `+${change}` : change})`,
          ...now,
        };
        await db.stockMovements.add(mov);
      });

      setAdjustAmount("1");
      setNotes("");
      setShowAdjustModal(false);
      setSelectedStockItem(null);
      await refresh();
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Could not adjust stock.");
    } finally {
      setSaving(false);
    }
  }

  const stockRows = products.map((prod) => {
    const stock = stockItems.find((s) => s.productId === prod.id) ?? {
      id: "",
      productId: prod.id,
      quantityOnHand: 0,
      quantityReserved: 0,
      quantitySold: 0,
      createdAt: "",
      updatedAt: "",
    };

    const available = Math.max(0, stock.quantityOnHand - stock.quantityReserved);

    return {
      product: prod,
      stock,
      available,
    };
  });

  const filteredRows = stockRows.filter(({ product }) => {
    const q = search.toLowerCase().trim();
    return (
      !q ||
      product.name.toLowerCase().includes(q) ||
      (product.sku && product.sku.toLowerCase().includes(q)) ||
      (product.category && product.category.toLowerCase().includes(q)) ||
      (product.colorTheme && product.colorTheme.toLowerCase().includes(q))
    );
  });

  const totalOnHand = stockRows.reduce((acc, r) => acc + r.stock.quantityOnHand, 0);
  const totalReserved = stockRows.reduce((acc, r) => acc + r.stock.quantityReserved, 0);
  const totalAvailable = stockRows.reduce((acc, r) => acc + r.available, 0);

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / INVENTORY</span>
          <h1>Finished stock</h1>
          <p>Ready-made crochet items available for mystery scoops and direct sales.</p>
        </div>

        <div className="yarn-heading-actions">
          <button
            className="yarn-button yarn-button-secondary"
            onClick={() => void refresh()}
            type="button"
            title="Refresh stock"
          >
            <RefreshCw size={16} />
          </button>

          <button
            className="yarn-button yarn-button-primary"
            onClick={() => {
              setError("");
              setShowAddModal(true);
            }}
            disabled={products.length === 0}
            type="button"
          >
            <Plus size={17} />
            Add finished stock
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

      <div className="yarn-tabs">
        <button
          className={subTab === "inventory" ? "active" : ""}
          onClick={() => setSubTab("inventory")}
          type="button"
        >
          <ShoppingBag size={16} /> Stock levels
        </button>
        <button
          className={subTab === "history" ? "active" : ""}
          onClick={() => setSubTab("history")}
          type="button"
        >
          <History size={16} /> Movement history
        </button>
      </div>

      {subTab === "inventory" && (
        <>
          <div className="yarn-stats">
            <article className="yarn-stat">
              <span>Total on hand</span>
              <strong>{totalOnHand}</strong>
              <small>Physical ready items</small>
            </article>
            <article className="yarn-stat">
              <span>Reserved</span>
              <strong>{totalReserved}</strong>
              <small>Allocated to active orders</small>
            </article>
            <article className="yarn-stat yarn-stat-highlight">
              <span>Available for scoops</span>
              <strong>{totalAvailable}</strong>
              <small>Ready to assign</small>
            </article>
          </div>

          <div className="yarn-collection-toolbar">
            <div className="yarn-search">
              <Search size={17} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search finished stock..."
              />
            </div>
          </div>

          {loading ? (
            <div className="yarn-empty">Loading finished stock...</div>
          ) : products.length === 0 ? (
            <div className="yarn-empty">
              <ShoppingBag size={32} />
              <h3>No products in catalog</h3>
              <p>Create product definitions in the Product Catalog before adding finished stock.</p>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="yarn-empty">No matching finished stock found.</div>
          ) : (
            <div className="yarn-list">
              {filteredRows.map(({ product, stock, available }) => (
                <article className="yarn-row" key={product.id}>
                  <div className="yarn-swatch" aria-hidden="true">
                    <ShoppingBag size={18} style={{ margin: "10px" }} />
                  </div>
                  <div className="yarn-row-main">
                    <strong>{product.name}</strong>
                    <p>
                      {product.category ?? "General"}
                      {product.sku ? ` · SKU: ${product.sku}` : ""}
                      {product.colorTheme ? ` · Theme: ${product.colorTheme}` : ""}
                    </p>
                    <small>
                      {stock.location ? `Location: ${stock.location}` : "Location: Unassigned"}
                      {product.basePriceMillimes ? ` · Price: ${product.basePriceMillimes / 1000} TND` : ""}
                    </small>
                  </div>
                  <div className="yarn-row-stock">
                    <strong>{available} available</strong>
                    <small>
                      {stock.quantityOnHand} on hand · {stock.quantityReserved} reserved
                    </small>
                  </div>
                  <div className="yarn-row-actions">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProductId(product.id);
                        setError("");
                        setShowAddModal(true);
                      }}
                      title="Batch produce / add stock"
                    >
                      Add stock
                    </button>
                    {stock.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStockItem(stock);
                          setError("");
                          setShowAdjustModal(true);
                        }}
                        title="Adjust inventory"
                      >
                        Adjust
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {subTab === "history" && (
        <div className="yarn-history">
          {movements.length === 0 ? (
            <div className="yarn-empty">
              <History size={28} />
              <h3>No stock movements recorded</h3>
              <p>Additions and inventory adjustments will appear here.</p>
            </div>
          ) : (
            [...movements]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .map((mov) => {
                const stockItem = stockItems.find((s) => s.id === mov.finishedStockId);
                const prod = products.find((p) => p.id === stockItem?.productId);

                return (
                  <article className="yarn-movement" key={mov.id}>
                    <div className="yarn-movement-icon">
                      <Scale size={17} />
                    </div>
                    <div>
                      <strong>{mov.notes}</strong>
                      <p>{prod ? prod.name : "Unknown product"}</p>
                      <small>{new Date(mov.createdAt).toLocaleString()}</small>
                    </div>
                    <span>{mov.quantityChange > 0 ? `+${mov.quantityChange}` : mov.quantityChange} units</span>
                  </article>
                );
              })
          )}
        </div>
      )}

      {showAddModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowAddModal(false)}>
          <form
            className="yarn-modal"
            onSubmit={handleAddStock}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">FINISHED STOCK</span>
                <h2>Batch produce ready-made stock</h2>
              </div>
              <button type="button" onClick={() => setShowAddModal(false)}>
                <X size={19} />
              </button>
            </div>

            <label>
              Product *
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                required
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.sku ? `(${p.sku})` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Quantity to Add *
              <input
                type="number"
                min="1"
                step="1"
                value={addQuantity}
                onChange={(e) => setAddQuantity(e.target.value)}
                required
              />
            </label>

            <label>
              Storage Location / Shelf
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Shelf A, Box 2"
              />
            </label>

            <label>
              Notes / Batch Details
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Production batch details..."
                rows={2}
              />
            </label>

            <div className="yarn-modal-actions">
              <button
                className="yarn-button yarn-button-secondary"
                type="button"
                onClick={() => setShowAddModal(false)}
              >
                Cancel
              </button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">
                {saving ? "Saving..." : "Add to finished stock"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showAdjustModal && selectedStockItem && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowAdjustModal(false)}>
          <form
            className="yarn-modal"
            onSubmit={handleAdjustStock}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">STOCK ADJUSTMENT</span>
                <h2>Adjust finished stock quantity</h2>
              </div>
              <button type="button" onClick={() => setShowAdjustModal(false)}>
                <X size={19} />
              </button>
            </div>

            <p className="yarn-selected-hint">
              Current on hand: {selectedStockItem.quantityOnHand} (Reserved: {selectedStockItem.quantityReserved})
            </p>

            <label>
              Quantity Change (+ or -) *
              <input
                type="number"
                step="1"
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                required
              />
              <small>Use positive to add stock, negative to remove damaged or lost items.</small>
            </label>

            <label>
              Reason / Notes *
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Reason for adjustment..."
                rows={2}
                required
              />
            </label>

            <div className="yarn-modal-actions">
              <button
                className="yarn-button yarn-button-secondary"
                type="button"
                onClick={() => setShowAdjustModal(false)}
              >
                Cancel
              </button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">
                {saving ? "Saving..." : "Apply adjustment"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
