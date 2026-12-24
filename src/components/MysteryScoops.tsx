import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type ScoopTier,
  type ScoopOrder,
  type ScoopCardFlip,
  type ScoopCardAllocation,
  type FinishedStockItem,
  type Product,
  type Customer,
} from "../db/database";
import {
  Sparkles,
  Plus,
  RefreshCw,
  X,
  Layers,
  ShoppingBag,
  CheckCircle2,
} from "lucide-react";

export default function MysteryScoops() {
  const [tiers, setTiers] = useState<ScoopTier[]>([]);
  const [orders, setOrders] = useState<ScoopOrder[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [finishedStock, setFinishedStock] = useState<FinishedStockItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [subTab, setSubTab] = useState<"tiers" | "orders" | "intake" | "fulfillment">("tiers");

  // Tier modal
  const [showTierModal, setShowTierModal] = useState(false);
  const [tierName, setTierName] = useState("Mini");
  const [tierDescription, setTierDescription] = useState("");
  const [startCardCount, setStartCardCount] = useState("10");
  const [tierPrice, setTierPrice] = useState("35");

  // Intake modal / form
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [selectedTierId, setSelectedTierId] = useState("");
  const [colorThemePref, setColorThemePref] = useState("");
  const [skipList, setSkipList] = useState("");
  const [orderNotes, setOrderNotes] = useState("");

  // Active fulfillment / card flipping session
  const [activeScoopOrder, setActiveScoopOrder] = useState<ScoopOrder | null>(null);
  const [cardFlips, setCardFlips] = useState<ScoopCardFlip[]>([]);
  const [cardAllocations, setCardAllocations] = useState<ScoopCardAllocation[]>([]);
  const [selectedFlipForAllocation, setSelectedFlipForAllocation] = useState<ScoopCardFlip | null>(null);

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh() {
    try {
      const [t, o, c, fs, p] = await Promise.all([
        db.scoopTiers.toArray(),
        db.scoopOrders.toArray(),
        db.customers.toArray(),
        db.finishedStock.toArray(),
        db.products.toArray(),
      ]);

      // Seed default tiers if none exist
      if (t.length === 0) {
        const defaults: ScoopTier[] = [
          { id: createId(), name: "Mini", description: "10 starting cards", startCardCount: 10, priceMillimes: 35000, isActive: true, ...createTimestamps() },
          { id: createId(), name: "Medium", description: "18 starting cards", startCardCount: 18, priceMillimes: 60000, isActive: true, ...createTimestamps() },
          { id: createId(), name: "Large", description: "25 starting cards", startCardCount: 25, priceMillimes: 85000, isActive: true, ...createTimestamps() },
          { id: createId(), name: "VIP", description: "49 starting cards with max gold upgrades", startCardCount: 49, priceMillimes: 150000, isActive: true, ...createTimestamps() },
        ];
        await db.scoopTiers.bulkAdd(defaults);
        setTiers(defaults);
      } else {
        setTiers(t);
      }

      setOrders(o);
      setCustomers(c);
      setFinishedStock(fs);
      setProducts(p);

      if (t.length > 0 && !selectedTierId) setSelectedTierId(t[0].id);
      if (c.length > 0 && !selectedCustomerId) setSelectedCustomerId(c[0].id);
    } catch (err) {
      console.error(err);
      setError("Could not load mystery scoop data.");
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSaveTier(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const count = Number(startCardCount);
    const price = Math.round(Number(tierPrice) * 1000);

    if (!Number.isFinite(count) || count < 1 || !Number.isFinite(price) || price < 0) {
      setError("Enter valid card count and price.");
      return;
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const newTier: ScoopTier = {
        id: createId(),
        name: tierName.trim(),
        description: tierDescription.trim() || undefined,
        startCardCount: count,
        priceMillimes: price,
        isActive: true,
        ...now,
      };
      await db.scoopTiers.add(newTier);
      setShowTierModal(false);
      setTierDescription("");
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not save tier.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateScoopOrder(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    if (!selectedCustomerId || !selectedTierId) {
      setError("Select a customer and scoop tier.");
      return;
    }

    const tier = tiers.find((t) => t.id === selectedTierId);
    if (!tier) {
      setError("Selected tier not found.");
      return;
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const orderId = createId();
      const orderNumber = `SCOOP-${Math.floor(1000 + Math.random() * 9000)}`;

      const newOrder: ScoopOrder = {
        id: orderId,
        orderNumber,
        customerId: selectedCustomerId,
        tierId: selectedTierId,
        colorThemePreference: colorThemePref.trim() || undefined,
        skipList: skipList.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        status: "ordered",
        totalMillimes: tier.priceMillimes,
        ...now,
      };

      const flips: ScoopCardFlip[] = [];
      for (let i = 0; i < tier.startCardCount; i++) {
        const rand = Math.random();
        let cardType: ScoopCardFlip["cardType"] = "standard";
        let isUpgraded = false;

        if (rand < 0.12) {
          cardType = "gold";
          isUpgraded = true;
        } else if (rand < 0.32) {
          cardType = "purple";
        }

        flips.push({
          id: createId(),
          scoopOrderId: orderId,
          cardIndex: i,
          cardType,
          isUpgraded,
          ...now,
        });
      }

      await db.transaction("rw", [db.scoopOrders, db.scoopCardFlips], async () => {
        await db.scoopOrders.add(newOrder);
        await db.scoopCardFlips.bulkAdd(flips);
      });

      await db.transactions.add({
        id: createId(),
        type: "income",
        category: "Mystery Scoop Sales",
        description: `Mystery Scoop ${orderNumber} (${tier.name} Tier)`,
        amountMillimes: tier.priceMillimes,
        date: new Date().toISOString().slice(0, 10),
        notes: `Customer scoop order`,
        ...now,
      });

      setColorThemePref("");
      setSkipList("");
      setOrderNotes("");
      setActiveScoopOrder(newOrder);
      setCardFlips(flips);
      setCardAllocations([]);
      setSubTab("fulfillment");
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not create scoop order.");
    } finally {
      setSaving(false);
    }
  }

  async function loadScoopSession(order: ScoopOrder) {
    setActiveScoopOrder(order);
    const [flips, allocs] = await Promise.all([
      db.scoopCardFlips.where("scoopOrderId").equals(order.id).toArray(),
      db.scoopCardAllocations.toArray(),
    ]);
    setCardFlips(flips);
    const flipIds = new Set(flips.map((f) => f.id));
    setCardAllocations(allocs.filter((a) => flipIds.has(a.scoopCardFlipId)));
    setSubTab("fulfillment");
  }

  async function allocateItemToFlip(flipId: string, finishedStockId: string, allocationType: ScoopCardAllocation["allocationType"]) {
    try {
      const now = createTimestamps();
      const stockItem = finishedStock.find((s) => s.id === finishedStockId);
      if (!stockItem) return;

      const available = stockItem.quantityOnHand - stockItem.quantityReserved;
      if (available <= 0) {
        alert("Selected finished stock item is out of available inventory.");
        return;
      }

      await db.transaction("rw", [db.finishedStock, db.stockMovements, db.scoopCardAllocations, db.scoopOrders], async () => {
        const newAlloc: ScoopCardAllocation = {
          id: createId(),
          scoopCardFlipId: flipId,
          finishedStockId,
          allocationType,
          ...now,
        };
        await db.scoopCardAllocations.add(newAlloc);

        await db.finishedStock.update(stockItem.id, {
          quantityReserved: stockItem.quantityReserved + 1,
          updatedAt: now.updatedAt,
        });

        await db.stockMovements.add({
          id: createId(),
          finishedStockId: stockItem.id,
          type: "reservation",
          quantityChange: -1,
          referenceType: "scoop",
          referenceId: activeScoopOrder?.id,
          notes: `Reserved for scoop order ${activeScoopOrder?.orderNumber}`,
          ...now,
        });

        if (activeScoopOrder) {
          await db.scoopOrders.update(activeScoopOrder.id, {
            status: "flipping",
            updatedAt: now.updatedAt,
          });
        }
      });

      setSelectedFlipForAllocation(null);
      await refresh();
      if (activeScoopOrder) {
        const updatedOrder = await db.scoopOrders.get(activeScoopOrder.id);
        if (updatedOrder) setActiveScoopOrder(updatedOrder);
        const allAllocs = await db.scoopCardAllocations.toArray();
        const flipIds = new Set(cardFlips.map((f) => f.id));
        setCardAllocations(allAllocs.filter((a) => flipIds.has(a.scoopCardFlipId)));
      }
    } catch (err) {
      console.error(err);
      alert("Could not allocate item.");
    }
  }

  async function completeScoopOrder(orderId: string) {
    if (!window.confirm("Complete this mystery scoop order and fulfill reserved items?")) return;
    try {
      const now = createTimestamps();
      await db.transaction("rw", [db.scoopOrders, db.finishedStock, db.stockMovements], async () => {
        const order = await db.scoopOrders.get(orderId);
        if (!order) return;

        const flips = await db.scoopCardFlips.where("scoopOrderId").equals(orderId).toArray();
        const flipIds = flips.map((f) => f.id);
        const allAllocs = await db.scoopCardAllocations.toArray();
        const orderAllocs = allAllocs.filter((a) => flipIds.includes(a.scoopCardFlipId));

        for (const alloc of orderAllocs) {
          const stock = await db.finishedStock.get(alloc.finishedStockId);
          if (stock) {
            await db.finishedStock.update(stock.id, {
              quantityOnHand: Math.max(0, stock.quantityOnHand - 1),
              quantityReserved: Math.max(0, stock.quantityReserved - 1),
              quantitySold: stock.quantitySold + 1,
              updatedAt: now.updatedAt,
            });
          }
        }

        await db.scoopOrders.update(orderId, {
          status: "completed",
          updatedAt: now.updatedAt,
        });
      });

      await refresh();
      if (activeScoopOrder && activeScoopOrder.id === orderId) {
        const updated = await db.scoopOrders.get(orderId);
        if (updated) setActiveScoopOrder(updated);
      }
      alert("Mystery scoop order completed successfully!");
    } catch (err) {
      console.error(err);
      alert("Could not complete order.");
    }
  }

  const selectedTier = tiers.find((t) => t.id === selectedTierId);

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / MYSTERY SCOOPS</span>
          <h1>Mystery crochet scoops</h1>
          <p>Manage scoop tiers, customer preferences, card flipping, and inventory allocations.</p>
        </div>

        <div className="yarn-heading-actions">
          <button
            className="yarn-button yarn-button-secondary"
            onClick={() => void refresh()}
            type="button"
            title="Refresh scoops"
          >
            <RefreshCw size={16} />
          </button>

          <button
            className="yarn-button yarn-button-primary"
            onClick={() => setSubTab("intake")}
            type="button"
          >
            <Plus size={17} />
            New scoop order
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
          className={subTab === "tiers" ? "active" : ""}
          onClick={() => setSubTab("tiers")}
          type="button"
        >
          <Layers size={16} /> Scoop Tiers
        </button>
        <button
          className={subTab === "orders" ? "active" : ""}
          onClick={() => setSubTab("orders")}
          type="button"
        >
          <ShoppingBag size={16} /> Scoop Orders ({orders.length})
        </button>
        <button
          className={subTab === "intake" ? "active" : ""}
          onClick={() => setSubTab("intake")}
          type="button"
        >
          <Sparkles size={16} /> New Scoop Intake
        </button>
        {activeScoopOrder && (
          <button
            className={subTab === "fulfillment" ? "active" : ""}
            onClick={() => setSubTab("fulfillment")}
            type="button"
          >
            <CheckCircle2 size={16} /> Card Flipping & Allocation
          </button>
        )}
      </div>

      {subTab === "tiers" && (
        <>
          <div className="yarn-section-heading">
            <div>
              <h2>Configurable scoop tiers</h2>
              <p>Configure starting card counts, pricing, and tier names (Mini, Medium, Large, VIP).</p>
            </div>
            <button
              className="yarn-button yarn-button-primary"
              onClick={() => setShowTierModal(true)}
              type="button"
            >
              <Plus size={16} /> Add tier
            </button>
          </div>

          <div className="yarn-list">
            {tiers.map((tier) => (
              <article className="yarn-row" key={tier.id}>
                <div className="yarn-swatch" aria-hidden="true">
                  <Sparkles size={18} style={{ margin: "10px" }} />
                </div>
                <div className="yarn-row-main">
                  <strong>{tier.name} Tier</strong>
                  <p>{tier.description ?? `${tier.startCardCount} starting cards`}</p>
                  <small>Starting cards: {tier.startCardCount}</small>
                </div>
                <div className="yarn-row-stock">
                  <strong>{tier.priceMillimes / 1000} TND</strong>
                  <small>Selling price</small>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {subTab === "orders" && (
        <div className="yarn-list">
          {orders.length === 0 ? (
            <div className="yarn-empty">
              <ShoppingBag size={30} />
              <h3>No scoop orders yet</h3>
              <p>Create a customer scoop order to begin card flipping and product allocation.</p>
            </div>
          ) : (
            orders.map((ord) => {
              const cust = customers.find((c) => c.id === ord.customerId);
              const tier = tiers.find((t) => t.id === ord.tierId);
              return (
                <article className="yarn-row" key={ord.id}>
                  <div className="yarn-swatch" aria-hidden="true">
                    <ShoppingBag size={18} style={{ margin: "10px" }} />
                  </div>
                  <div className="yarn-row-main">
                    <strong>{ord.orderNumber} — {cust ? cust.name : "Walk-in Customer"}</strong>
                    <p>
                      Tier: {tier ? tier.name : "Custom"}
                      {ord.colorThemePreference ? ` · Theme: ${ord.colorThemePreference}` : ""}
                      {ord.skipList ? ` · Skip: ${ord.skipList}` : ""}
                    </p>
                    <small>Created: {new Date(ord.createdAt).toLocaleDateString()} · Status: <span style={{ textTransform: "uppercase", fontWeight: 700 }}>{ord.status}</span></small>
                  </div>
                  <div className="yarn-row-stock">
                    <strong>{ord.totalMillimes / 1000} TND</strong>
                    <small>{ord.status}</small>
                  </div>
                  <div className="yarn-row-actions">
                    <button type="button" onClick={() => void loadScoopSession(ord)}>
                      Open Session
                    </button>
                    {ord.status !== "completed" && (
                      <button type="button" onClick={() => void completeScoopOrder(ord.id)}>
                        Complete
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {subTab === "intake" && (
        <form className="yarn-modal" onSubmit={handleCreateScoopOrder} style={{ maxWidth: 650, margin: "0 auto", background: "var(--white)", border: "1px solid var(--line)" }}>
          <div className="yarn-modal-heading">
            <div>
              <span className="yarn-eyebrow">NEW MYSTERY SCOOP ORDER</span>
              <h2>Configure customer scoop intake</h2>
            </div>
          </div>

          <label>
            Customer *
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              required
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ""}
                </option>
              ))}
            </select>
          </label>

          <label>
            Scoop Tier *
            <select
              value={selectedTierId}
              onChange={(e) => setSelectedTierId(e.target.value)}
              required
            >
              {tiers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.startCardCount} cards) — {t.priceMillimes / 1000} TND
                </option>
              ))}
            </select>
          </label>

          {selectedTier && (
            <p className="yarn-selected-hint">
              Selected {selectedTier.name} Tier includes {selectedTier.startCardCount} starting cards at {selectedTier.priceMillimes / 1000} TND.
            </p>
          )}

          <label>
            Preferred Color / Theme
            <input
              value={colorThemePref}
              onChange={(e) => setColorThemePref(e.target.value)}
              placeholder="e.g. Pastel pink, Autumn warm tones, Lavender"
            />
          </label>

          <label>
            Skip List (Items or categories to avoid)
            <input
              value={skipList}
              onChange={(e) => setSkipList(e.target.value)}
              placeholder="e.g. No frogs, avoid yellow keychains"
            />
          </label>

          <label>
            Special Notes / Requests
            <textarea
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="Wish color preferences, gift notes..."
              rows={3}
            />
          </label>

          <div className="yarn-modal-actions">
            <button className="yarn-button yarn-button-primary" disabled={saving || customers.length === 0} type="submit">
              {saving ? "Creating..." : "Create Scoop Order & Shuffle Deck"}
            </button>
          </div>
        </form>
      )}

      {subTab === "fulfillment" && activeScoopOrder && (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div className="panel" style={{ padding: 20 }}>
            <h3>Scoop Session: {activeScoopOrder.orderNumber}</h3>
            <p>Flip cards below and assign available finished stock items. Standard cards = 1 item, Purple Lucky = bonus item, Gold = upgraded item.</p>
            <div style={{ display: "flex", gap: 15, marginTop: 10 }}>
              <span>Status: <strong>{activeScoopOrder.status}</strong></span>
              <span>Cards: <strong>{cardFlips.length}</strong></span>
              <span>Allocated items: <strong>{cardAllocations.length}</strong></span>
            </div>
          </div>

          <div className="yarn-list">
            {cardFlips.map((flip, idx) => {
              const allocs = cardAllocations.filter((a) => a.scoopCardFlipId === flip.id);
              return (
                <div className="yarn-row" key={flip.id} style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
                  <div className="yarn-swatch" style={{ background: flip.cardType === "gold" ? "#fef3c7" : flip.cardType === "purple" ? "#f3e8ff" : "var(--purple-soft)" }}>
                    <span style={{ fontWeight: 700, fontSize: 13, color: "var(--plum)" }}>#{idx + 1}</span>
                  </div>
                  <div className="yarn-row-main">
                    <strong>Card Type: <span style={{ textTransform: "uppercase" }}>{flip.cardType}</span> {flip.isUpgraded ? "★ UPGRADED" : ""}</strong>
                    <p>Allocated finished items:</p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                      {allocs.length === 0 ? (
                        <small style={{ color: "var(--muted)" }}>No item assigned yet.</small>
                      ) : (
                        allocs.map((al) => {
                          const stockItem = finishedStock.find((s) => s.id === al.finishedStockId);
                          const prod = products.find((p) => p.id === stockItem?.productId);
                          return (
                            <span key={al.id} style={{ background: "var(--purple-soft)", padding: "3px 8px", borderRadius: 6, fontSize: 11, fontWeight: 600 }}>
                              {prod ? prod.name : "Item"} ({al.allocationType})
                            </span>
                          );
                        })
                      )}
                    </div>
                  </div>
                  <div className="yarn-row-actions">
                    <button type="button" onClick={() => setSelectedFlipForAllocation(flip)}>
                      Assign Item
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {selectedFlipForAllocation && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setSelectedFlipForAllocation(null)}>
          <div className="yarn-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">PRODUCT ALLOCATION</span>
                <h2>Assign finished stock to Card #{selectedFlipForAllocation.cardIndex + 1}</h2>
              </div>
              <button type="button" onClick={() => setSelectedFlipForAllocation(null)}>
                <X size={19} />
              </button>
            </div>

            <p className="yarn-selected-hint">
              Card type: {selectedFlipForAllocation.cardType} {selectedFlipForAllocation.isUpgraded ? "(Upgraded)" : ""}
            </p>

            <div className="yarn-list" style={{ maxHeight: 300, overflowY: "auto" }}>
              {finishedStock.map((stock) => {
                const prod = products.find((p) => p.id === stock.productId);
                const available = stock.quantityOnHand - stock.quantityReserved;
                return (
                  <div className="yarn-row" key={stock.id} style={{ padding: 10 }}>
                    <div className="yarn-row-main">
                      <strong>{prod ? prod.name : "Product"}</strong>
                      <small>Available: {available} (On hand: {stock.quantityOnHand})</small>
                    </div>
                    <div className="yarn-row-actions">
                      <button
                        type="button"
                        disabled={available <= 0}
                        onClick={() => void allocateItemToFlip(selectedFlipForAllocation.id, stock.id, selectedFlipForAllocation.cardType === "purple" ? "bonus" : selectedFlipForAllocation.cardType === "gold" ? "upgrade" : "primary")}
                      >
                        Select Primary
                      </button>
                      {selectedFlipForAllocation.cardType === "purple" && (
                        <button
                          type="button"
                          disabled={available <= 0}
                          onClick={() => void allocateItemToFlip(selectedFlipForAllocation.id, stock.id, "bonus")}
                        >
                          Select Bonus
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {showTierModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowTierModal(false)}>
          <form className="yarn-modal" onSubmit={handleSaveTier} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">SCOOP TIERS</span>
                <h2>Create new scoop tier</h2>
              </div>
              <button type="button" onClick={() => setShowTierModal(false)}>
                <X size={19} />
              </button>
            </div>

            <label>
              Tier Name *
              <input value={tierName} onChange={(e) => setTierName(e.target.value)} placeholder="e.g. Mega" required />
            </label>
            <label>
              Description
              <input value={tierDescription} onChange={(e) => setTierDescription(e.target.value)} placeholder="e.g. 33 starting cards" />
            </label>
            <div className="yarn-form-grid">
              <label>
                Starting Card Count *
                <input type="number" min="1" value={startCardCount} onChange={(e) => setStartCardCount(e.target.value)} required />
              </label>
              <label>
                Price (TND) *
                <input type="number" min="0" step="0.5" value={tierPrice} onChange={(e) => setTierPrice(e.target.value)} required />
              </label>
            </div>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowTierModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">{saving ? "Saving..." : "Save tier"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
