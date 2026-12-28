import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type YarnLot,
  type YarnStockBatch,
  type YarnSkein,
  type YarnMovement,
  type YarnAllocation,
} from "../db/database";
import {
  Plus,
  Search,
  Package,
  Layers,
  Scale,
  History,
  RefreshCw,
  X,
} from "lucide-react";
import ConfirmModal from "./ConfirmModal";
import { playAtelierSound } from "../utils/lolaAssets";

type ConfirmTarget =
  | { kind: "archive"; lot: YarnLot }
  | { kind: "delete"; lot: YarnLot };

type InventoryTab = "overview" | "collection" | "history";

type InventoryData = {
  lots: YarnLot[];
  batches: YarnStockBatch[];
  skeins: YarnSkein[];
  movements: YarnMovement[];
  allocations: YarnAllocation[];
};

const emptyData: InventoryData = {
  lots: [],
  batches: [],
  skeins: [],
  movements: [],
  allocations: [],
};

function grams(value: number) {
  return `${Math.round(value * 10) / 10} g`;
}

export default function YarnInventory() {
  const [data, setData] = useState<InventoryData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<InventoryTab>("overview");
  const [search, setSearch] = useState("");
  const [showLotForm, setShowLotForm] = useState(false);
  const [showStockForm, setShowStockForm] = useState(false);
  const [editingLotId, setEditingLotId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [stockMode, setStockMode] = useState<"batch" | "skein">("batch");
  const [selectedLotId, setSelectedLotId] = useState("");

  const [brand, setBrand] = useState("");
  const [yarnName, setYarnName] = useState("");
  const [color, setColor] = useState("");
  const [colorCode, setColorCode] = useState("");
  const [weightCategory, setWeightCategory] = useState("");
  const [notes, setNotes] = useState("");

  const [quantity, setQuantity] = useState("1");
  const [skeinWeight, setSkeinWeight] = useState("100");
  const [remainingWeight, setRemainingWeight] = useState("100");

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget | null>(null);

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);

    try {
      const [lots, batches, skeins, movements, allocations] =
        await Promise.all([
          db.yarnLots.toArray(),
          db.yarnStockBatches.toArray(),
          db.yarnSkeins.toArray(),
          db.yarnMovements.toArray(),
          db.yarnAllocations.toArray(),
        ]);

      setData({ lots, batches, skeins, movements, allocations });

      if (!selectedLotId && lots.length > 0) {
        setSelectedLotId(lots[0].id);
      }
    } catch (err) {
      console.error("Could not load yarn inventory:", err);
      setError("We couldn't load your yarn inventory. Please refresh.");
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

  const stockByLot = useMemo(() => {
    return data.lots.map((lot) => {
      const batchStock = data.batches
        .filter((batch) => batch.yarnLotId === lot.id)
        .reduce(
          (total, batch) =>
            total + batch.quantity * batch.skeinWeightGrams,
          0
        );

      const skeinStock = data.skeins
        .filter(
          (skein) =>
            skein.yarnLotId === lot.id && skein.status !== "archived"
        )
        .reduce(
          (total, skein) => total + skein.remainingWeightGrams,
          0
        );

      const legacyStock =
        lot.legacyStockGrams ?? lot.remainingWeightGrams ?? 0;

      const physical = batchStock + skeinStock + legacyStock;

      const reserved = data.allocations
        .filter(
          (allocation) =>
            allocation.yarnLotId === lot.id &&
            (allocation.status === "reserved" ||
              allocation.status === "partially-consumed")
        )
        .reduce(
          (total, allocation) =>
            total +
            Math.max(
              0,
              allocation.reservedGrams - allocation.consumedGrams
            ),
          0
        );

      return {
        lot,
        batchStock,
        skeinStock,
        legacyStock,
        physical,
        reserved,
        available: Math.max(0, physical - reserved),
      };
    });
  }, [data]);

  const totals = useMemo(
    () =>
      stockByLot.reduce(
        (result, item) => ({
          physical: result.physical + item.physical,
          reserved: result.reserved + item.reserved,
          available: result.available + item.available,
        }),
        { physical: 0, reserved: 0, available: 0 }
      ),
    [stockByLot]
  );

  const filteredLots = stockByLot.filter((item) => {
  if (Boolean(item.lot.isArchived) !== showArchived) return false;
    const query = search.toLowerCase().trim();

    return (
      !query ||
      item.lot.brand.toLowerCase().includes(query) ||
      item.lot.yarnName.toLowerCase().includes(query) ||
      item.lot.color.toLowerCase().includes(query)
    );
  });
  function openEditLot(lot: YarnLot) {
  setBrand(lot.brand);
  setYarnName(lot.yarnName);
  setColor(lot.color);
  setColorCode(lot.colorCode ?? "");
  setWeightCategory(lot.weightCategory ?? "");
  setNotes(lot.notes ?? "");
  setEditingLotId(lot.id);
  setError("");
  setShowLotForm(true);
}


  function resetLotForm() {
    setBrand("");
    setYarnName("");
    setColor("");
    setColorCode("");
    setWeightCategory("");
    setNotes("");
  }

  async function addYarnLot(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  setError("");

  if (!brand.trim() || !yarnName.trim() || !color.trim()) {
    setError("Please enter the brand, yarn name and color.");
    return;
  }

  setSaving(true);

  try {
    const now = new Date().toISOString();

    if (editingLotId) {
      await db.yarnLots.update(editingLotId, {
        brand: brand.trim(),
        yarnName: yarnName.trim(),
        color: color.trim(),
        colorCode: colorCode.trim() || undefined,
        weightCategory: weightCategory.trim() || undefined,
        notes: notes.trim() || undefined,
        updatedAt: now,
      });
    } else {
      const lot: YarnLot = {
        id: createId(),
        brand: brand.trim(),
        yarnName: yarnName.trim(),
        color: color.trim(),
        colorCode: colorCode.trim() || undefined,
        weightCategory: weightCategory.trim() || undefined,
        totalWeightGrams: 0,
        remainingWeightGrams: 0,
        legacyStockGrams: 0,
        isArchived: false,
        notes: notes.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };

      await db.yarnLots.add(lot);
      setSelectedLotId(lot.id);
    }

    resetLotForm();
    setEditingLotId(null);
    setShowLotForm(false);

    await refresh();
  } catch (err) {
    console.error(err);
    setError("Could not save this yarn. Please try again.");
  } finally {
    setSaving(false);
  }
}

  function archiveYarn(lot: YarnLot) {
    setConfirmTarget({ kind: "archive", lot });
  }

  async function restoreYarn(lot: YarnLot) {
    await db.yarnLots.update(lot.id, {
      isArchived: false,
      updatedAt: new Date().toISOString(),
    });
    playAtelierSound("save");
    await refresh();
  }

  async function deleteYarn(lot: YarnLot) {
    const [batches, skeins, allocations, movements] = await Promise.all([
      db.yarnStockBatches.where("yarnLotId").equals(lot.id).count(),
      db.yarnSkeins.where("yarnLotId").equals(lot.id).count(),
      db.yarnAllocations.where("yarnLotId").equals(lot.id).count(),
      db.yarnMovements.where("yarnLotId").equals(lot.id).count(),
    ]);

    if (batches || skeins || allocations || movements) {
      setError(
        "This yarn has stock or history. Archive it instead to preserve your records."
      );
      return;
    }

    setConfirmTarget({ kind: "delete", lot });
  }

  async function executeConfirmedYarnAction() {
    if (!confirmTarget) return;
    const target = confirmTarget;
    setConfirmTarget(null);
    if (target.kind === "archive") {
      await db.yarnLots.update(target.lot.id, {
        isArchived: true,
        updatedAt: new Date().toISOString(),
      });
      playAtelierSound("save");
      await refresh();
    } else {
      await db.yarnLots.delete(target.lot.id);
      if (selectedLotId === target.lot.id) {
        setSelectedLotId("");
      }
      playAtelierSound("save");
      await refresh();
    }
  }
  async function addStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!selectedLotId) {
      setError("Choose a yarn first.");
      return;
    }

    const count = Number(quantity);
    const weight = Number(skeinWeight);
    const remaining = Number(remainingWeight);

    if (
      !Number.isFinite(count) ||
      !Number.isFinite(weight) ||
      count < 1 ||
      weight <= 0 ||
      !Number.isInteger(count)
    ) {
      setError("Enter a valid skein quantity and weight.");
      return;
    }

    if (
      stockMode === "skein" &&
      (!Number.isFinite(remaining) || remaining < 0 || remaining > weight)
    ) {
      setError("Remaining weight must be between zero and the initial weight.");
      return;
    }

    setSaving(true);

    try {
      const now = createTimestamps();
      const lot = await db.yarnLots.get(selectedLotId);

      if (!lot) {
        throw new Error("The selected yarn no longer exists.");
      }

      await db.transaction(
        "rw",
        [db.yarnLots, db.yarnStockBatches, db.yarnSkeins, db.yarnMovements],
        async () => {
          let refId: string | undefined;

          if (stockMode === "batch") {
            const batch: YarnStockBatch = {
              id: createId(),
              yarnLotId: selectedLotId,
              quantity: count,
              skeinWeightGrams: weight,
              notes: notes.trim() || undefined,
              ...now,
            };

            refId = batch.id;
            await db.yarnStockBatches.add(batch);
          } else {
            if (count !== 1) {
              throw new Error(
                "Add individually tracked skeins one at a time."
              );
            }

            const skein: YarnSkein = {
              id: createId(),
              yarnLotId: selectedLotId,
              initialWeightGrams: weight,
              remainingWeightGrams: remaining,
              status: remaining > 0 ? "available" : "depleted",
              openedAt: now.createdAt,
              notes: notes.trim() || undefined,
              ...now,
            };

            refId = skein.id;
            await db.yarnSkeins.add(skein);
          }

          const movement: YarnMovement = {
            id: createId(),
            yarnLotId: selectedLotId,
            type: "purchase",
            quantityGrams:
              stockMode === "batch" ? count * weight : remaining,
            quantitySkeins: count,
            referenceType: stockMode === "batch" ? "batch" : "skein",
            referenceId: refId,
            description:
              stockMode === "batch"
                ? `Added ${count} unopened skein(s)`
                : "Added an individually tracked skein",
            notes: notes.trim() || undefined,
            ...now,
          };

          await db.yarnMovements.add(movement);
        }
      );

      setQuantity("1");
      setSkeinWeight("100");
      setRemainingWeight("100");
      setNotes("");
      setShowStockForm(false);

      await refresh();
    } catch (err) {
      console.error(err);
      setError(
        err instanceof Error
          ? err.message
          : "Could not save the stock. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  const selectedYarn = data.lots.find((lot) => lot.id === selectedLotId);

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / MATERIALS</span>
          <h1>Yarn inventory</h1>
          <p>Your yarn collection, organized and ready for your next creation.</p>
        </div>

        <div className="yarn-heading-actions">
          <button
            className="yarn-button yarn-button-secondary"
            onClick={() => void refresh()}
            type="button"
            title="Refresh inventory"
          >
            <RefreshCw size={16} />
          </button>

          <button
            className="yarn-button yarn-button-primary"
            onClick={() => {
              setError("");
              setShowLotForm(true);
            }}
            type="button"
          >
            <Plus size={17} />
            Add yarn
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
          className={tab === "overview" ? "active" : ""}
          onClick={() => setTab("overview")}
          type="button"
        >
          <Layers size={16} /> Overview
        </button>
        <button
          className={tab === "collection" ? "active" : ""}
          onClick={() => setTab("collection")}
          type="button"
        >
          <Package size={16} /> Collection
        </button>
        <button
          className={tab === "history" ? "active" : ""}
          onClick={() => setTab("history")}
          type="button"
        >
          <History size={16} /> History
        </button>
      </div>

      {loading ? (
        <div className="yarn-empty">Loading your yarn collection...</div>
      ) : (
        <>
          {tab === "overview" && (
            <>
              <div className="yarn-stats">
                <article className="yarn-stat">
                  <span>Physical stock</span>
                  <strong>{grams(totals.physical)}</strong>
                  <small>All tracked yarn</small>
                </article>
                <article className="yarn-stat">
                  <span>Reserved</span>
                  <strong>{grams(totals.reserved)}</strong>
                  <small>Allocated to projects</small>
                </article>
                <article className="yarn-stat yarn-stat-highlight">
                  <span>Available</span>
                  <strong>{grams(totals.available)}</strong>
                  <small>Not yet allocated</small>
                </article>
              </div>

              <div className="yarn-section-heading">
                <div>
                  <h2>Your collection</h2>
                  <p>{data.lots.length} yarn types registered</p>
                </div>
                <button
                  className="yarn-text-button"
                  onClick={() => setTab("collection")}
                  type="button"
                >
                  View all
                </button>
              </div>

              {data.lots.length === 0 ? (
                <div className="yarn-empty">
                  <Package size={30} />
                  <h3>Your yarn shelf is waiting</h3>
                  <p>Add your first yarn to start organizing your materials.</p>
                  <button
                    className="yarn-button yarn-button-primary"
                    onClick={() => setShowLotForm(true)}
                    type="button"
                  >
                    <Plus size={16} /> Add your first yarn
                  </button>
                </div>
              ) : (
                <div className="yarn-list">
                  {stockByLot.slice(0, 6).map((item) => (
                    <YarnRow key={item.lot.id} item={item} />
                  ))}
                </div>
              )}
            </>
          )}

          {tab === "collection" && (
            <>
              <div className="yarn-collection-toolbar">
                <div className="yarn-search">
                  <Search size={17} />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search brand, yarn or color..."
                  />
                </div>
 		<button
  className="yarn-button yarn-button-secondary"
  onClick={() => setShowArchived((value) => !value)}
  type="button"
>
  {showArchived ? "Active collection" : "Archived yarn"}
</button>

                <button
                  className="yarn-button yarn-button-primary"
                  onClick={() => {
                    setError("");
                    setShowStockForm(true);
                  }}
                  disabled={data.lots.length === 0}
                  type="button"
                >
                  <Plus size={16} /> Add stock
                </button>
              </div>

              {filteredLots.length === 0 ? (
                <div className="yarn-empty">
                  {data.lots.length === 0
                    ? "Add a yarn type before recording stock."
                    : "No yarn matches your search."}
                </div>
              ) : (
                <div className="yarn-list">
                  {filteredLots.map((item) => (
  <YarnRow
    key={item.lot.id}
    item={item}
    onEdit={() => openEditLot(item.lot)}
    onArchive={() => void archiveYarn(item.lot)}
    onRestore={() => void restoreYarn(item.lot)}
    onDelete={() => void deleteYarn(item.lot)}
    archived={showArchived}
  />
))}
                </div>
              )}
            </>
          )}

          {tab === "history" && (
            <div className="yarn-history">
              {data.movements.length === 0 ? (
                <div className="yarn-empty">
                  <History size={28} />
                  <h3>No stock movements yet</h3>
                  <p>Purchases and inventory changes will appear here.</p>
                </div>
              ) : (
                [...data.movements]
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .map((movement) => {
                    const lot = data.lots.find(
                      (item) => item.id === movement.yarnLotId
                    );

                    return (
                      <article className="yarn-movement" key={movement.id}>
                        <div className="yarn-movement-icon">
                          <Scale size={17} />
                        </div>
                        <div>
                          <strong>{movement.description}</strong>
                          <p>
                            {lot
                              ? `${lot.brand} · ${lot.yarnName} · ${lot.color}`
                              : "Unknown yarn"}
                          </p>
                          <small>
                            {new Date(movement.createdAt).toLocaleString()}
                          </small>
                        </div>
                        <span>{grams(movement.quantityGrams)}</span>
                      </article>
                    );
                  })
              )}
            </div>
          )}
        </>
      )}

      {showLotForm && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowLotForm(false)}>
          <form
            className="yarn-modal"
            onSubmit={addYarnLot}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">NEW MATERIAL</span>
                <h2>{editingLotId ? "Edit yarn details" : "Add a yarn type"}</h2>
              </div>
              <button type="button" onClick={() => setShowLotForm(false)}>
                <X size={19} />
              </button>
            </div>

            <label>
              Brand *
              <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. UNIFIL" required />
            </label>

            <label>
              Yarn name *
              <input value={yarnName} onChange={(e) => setYarnName(e.target.value)} placeholder="e.g. Acrylic DK" required />
            </label>

            <div className="yarn-form-grid">
              <label>
                Color *
                <input value={color} onChange={(e) => setColor(e.target.value)} placeholder="e.g. Plum" required />
              </label>
              <label>
                Color code
                <input value={colorCode} onChange={(e) => setColorCode(e.target.value)} placeholder="Optional" />
              </label>
            </div>

            <label>
              Yarn weight category
              <input value={weightCategory} onChange={(e) => setWeightCategory(e.target.value)} placeholder="e.g. DK / Light worsted" />
            </label>

            <label>
              Notes
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Fiber, hook recommendations, supplier..." rows={3} />
            </label>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => {
  setShowLotForm(false);
  setEditingLotId(null);
  resetLotForm();
}}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">
                {saving ? "Saving..." : editingLotId ? "Save changes" : "Save yarn"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showStockForm && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowStockForm(false)}>
          <form
            className="yarn-modal"
            onSubmit={addStock}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">STOCK MANAGEMENT</span>
                <h2>Add yarn stock</h2>
              </div>
              <button type="button" onClick={() => setShowStockForm(false)}>
                <X size={19} />
              </button>
            </div>

            <label>
              Yarn
              <select value={selectedLotId} onChange={(e) => setSelectedLotId(e.target.value)} required>
                {data.lots.map((lot) => (
                  <option key={lot.id} value={lot.id}>
                    {lot.brand} · {lot.yarnName} · {lot.color}
                  </option>
                ))}
              </select>
            </label>

            {selectedYarn && (
              <p className="yarn-selected-hint">
                Adding stock to {selectedYarn.brand} / {selectedYarn.color}
              </p>
            )}

            <div className="yarn-choice">
              <button type="button" className={stockMode === "batch" ? "active" : ""} onClick={() => setStockMode("batch")}>
                <Layers size={16} /> Unopened batch
              </button>
              <button type="button" className={stockMode === "skein" ? "active" : ""} onClick={() => setStockMode("skein")}>
                <Scale size={16} /> Individual skein
              </button>
            </div>

            {stockMode === "batch" && (
              <label>
                Number of skeins
                <input type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
              </label>
            )}

            <label>
              {stockMode === "batch" ? "Weight per skein (g)" : "Initial skein weight (g)"}
              <input type="number" min="1" step="0.1" value={skeinWeight} onChange={(e) => setSkeinWeight(e.target.value)} required />
            </label>

            {stockMode === "skein" && (
              <label>
                Remaining weight (g)
                <input type="number" min="0" step="0.1" max={skeinWeight} value={remainingWeight} onChange={(e) => setRemainingWeight(e.target.value)} required />
              </label>
            )}

            <label>
              Notes
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Purchase details or skein notes..." rows={2} />
            </label>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowStockForm(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">
                {saving ? "Saving..." : "Save stock"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmTarget)}
        title={confirmTarget?.kind === "archive" ? "Archive yarn lot?" : "Delete yarn lot?"}
        message={
          confirmTarget?.kind === "archive"
            ? `Archive ${confirmTarget.lot.brand} · ${confirmTarget.lot.yarnName} · ${confirmTarget.lot.color}? Its stock and history will be preserved.`
            : confirmTarget
            ? `Permanently delete ${confirmTarget.lot.brand} · ${confirmTarget.lot.yarnName} · ${confirmTarget.lot.color}? This cannot be undone.`
            : ""
        }
        confirmLabel={confirmTarget?.kind === "archive" ? "Archive yarn" : "Delete permanently"}
        danger={confirmTarget?.kind === "delete"}
        onConfirm={() => void executeConfirmedYarnAction()}
        onCancel={() => setConfirmTarget(null)}
      />
    </section>
  );
}

function YarnRow({
  item,
  onEdit,
  onArchive,
  onRestore,
  onDelete,
  archived = false,
}: {
  item: {
    lot: YarnLot;
    batchStock: number;
    skeinStock: number;
    legacyStock: number;
    physical: number;
    reserved: number;
    available: number;
  };
  onEdit?: () => void;
  onArchive?: () => void;
  onRestore?: () => void;
  onDelete?: () => void;
  archived?: boolean;
}) {
  return (
    <article className="yarn-row">
      <div className="yarn-swatch" aria-hidden="true" />

      <div className="yarn-row-main">
        <strong>{item.lot.brand} · {item.lot.yarnName}</strong>
        <p>
          {item.lot.color}
          {item.lot.colorCode ? ` · ${item.lot.colorCode}` : ""}
          {item.lot.weightCategory ? ` · ${item.lot.weightCategory}` : ""}
        </p>
        <small>
          {item.batchStock > 0
            ? `${grams(item.batchStock)} in unopened batches`
            : ""}
          {item.batchStock > 0 && item.skeinStock > 0 ? " · " : ""}
          {item.skeinStock > 0
            ? `${grams(item.skeinStock)} in individual skeins`
            : ""}
          {item.legacyStock > 0
            ? `${grams(item.legacyStock)} legacy stock`
            : ""}
        </small>
      </div>

      <div className="yarn-row-stock">
        <strong>{grams(item.available)}</strong>
        <small>available</small>
        {!archived && item.available <= 100 && (
          <span className="status-badge pending" style={{ marginTop: 4 }}>
            {item.available <= 0 ? "Out of stock" : "Low stock"}
          </span>
        )}
        {item.reserved > 0 && (
          <small>{grams(item.reserved)} reserved</small>
        )}
      </div>

      <div className="yarn-row-actions">
        <button type="button" onClick={onEdit} title="Edit yarn">
          Edit
        </button>

        {archived ? (
          <button type="button" onClick={onRestore} title="Restore yarn">
            Restore
          </button>
        ) : (
          <button type="button" onClick={onArchive} title="Archive yarn">
            Archive
          </button>
        )}

        {!archived && (
          <button
            type="button"
            onClick={onDelete}
            title="Delete yarn permanently"
          >
            Delete
          </button>
        )}
      </div>
    </article>
  );
}