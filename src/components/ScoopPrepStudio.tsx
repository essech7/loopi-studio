import { useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Lock,
  PackageCheck,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Shuffle,
  Sparkles,
  UserPlus,
} from "lucide-react";
import {
  createId,
  createTimestamps,
  db,
  normalizeScoopStatus,
  type Customer,
  type FinishedStockItem,
  type Product,
  type ScoopCard,
  type ScoopCardFlip,
  type ScoopOrder,
  type ScoopPack,
  type ScoopSelectionSnapshot,
  type ScoopTier,
} from "../db/database";
import { formatTnd, logActivity } from "../utils/format";
import { evaluateScoopEligibility } from "../utils/scoopRandomizer";

type ScoopPrepStudioProps = {
  tiers: ScoopTier[];
  packs: ScoopPack[];
  orders: ScoopOrder[];
  snapshots: ScoopSelectionSnapshot[];
  customers: Customer[];
  scoopCards: ScoopCard[];
  products: Product[];
  finishedStock: FinishedStockItem[];
  activeScoopOrder: ScoopOrder | null;
  activeSnapshot: ScoopSelectionSnapshot | null;
  cardFlips: ScoopCardFlip[];
  saving: boolean;
  onSelectOrder: (order: ScoopOrder) => Promise<void>;
  onRefresh: () => Promise<void>;
  onReloadSessionKeepPrep: (order: ScoopOrder) => Promise<void>;
  onOpenTheatre: (presentationMode: boolean) => void;
  onGenerateOrRegenerate: (note: string) => Promise<void>;
  onLockSelection: () => Promise<void>;
  onOpenPackaging: () => void;
  onShowNotice: (msg: string) => void;
  onShowError: (msg: string) => void;
};

type BriefDraft = {
  tierId: string;
  packId: string;
  luckyColor: string;
  preferredColors: string;
  preferredStyles: string;
  skipList: string;
  customerNotes: string;
  estimatedDeliveryDate: string;
};

function orderToBrief(order: ScoopOrder): BriefDraft {
  return {
    tierId: order.tierId,
    packId: order.packId ?? "",
    luckyColor: order.luckyColor ?? "",
    preferredColors: (order.preferredColors ?? []).join(", "),
    preferredStyles: (order.preferredStyles ?? []).join(", "),
    skipList: order.skipList ?? "",
    customerNotes: order.customerNotes ?? order.notes ?? "",
    estimatedDeliveryDate: order.estimatedDeliveryDate ?? order.deadline ?? "",
  };
}

function statusLabel(s: string): string {
  return s.replace(/-/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function parseCsvList(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function ScoopPrepStudio({
  tiers,
  packs,
  orders,
  snapshots,
  customers,
  scoopCards,
  products,
  finishedStock,
  activeScoopOrder,
  activeSnapshot,
  cardFlips,
  saving,
  onSelectOrder,
  onRefresh,
  onReloadSessionKeepPrep,
  onOpenTheatre,
  onGenerateOrRegenerate,
  onLockSelection,
  onOpenPackaging,
  onShowNotice,
  onShowError,
}: ScoopPrepStudioProps) {
  const activeTiers = useMemo(
    () => tiers.filter((t) => t.isActive && !t.isArchived),
    [tiers]
  );
  const activePacks = useMemo(
    () => packs.filter((p) => p.isActive && !p.isArchived),
    [packs]
  );

  const [showNewSession, setShowNewSession] = useState(false);
  const [newCustomerMode, setNewCustomerMode] = useState<"existing" | "new">(
    customers.length > 0 ? "existing" : "new"
  );
  const [newCustomerId, setNewCustomerId] = useState(customers[0]?.id ?? "");
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newTierId, setNewTierId] = useState(activeTiers[0]?.id ?? tiers[0]?.id ?? "");
  const [newPackId, setNewPackId] = useState("");
  const [newLuckyColor, setNewLuckyColor] = useState("");
  const [newPrefColors, setNewPrefColors] = useState("");
  const [newPrefStyles, setNewPrefStyles] = useState("");
  const [newSkipList, setNewSkipList] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [creating, setCreating] = useState(false);
  const [savingBrief, setSavingBrief] = useState(false);

  const [previewMode, setPreviewMode] = useState<"eligible" | "excluded">("eligible");

  // Track editable brief keyed to the active order id so switching orders resets cleanly
  const [briefState, setBriefState] = useState<{ orderId: string; draft: BriefDraft } | null>(
    activeScoopOrder ? { orderId: activeScoopOrder.id, draft: orderToBrief(activeScoopOrder) } : null
  );

  const brief: BriefDraft | null = useMemo(() => {
    if (!activeScoopOrder) return null;
    if (briefState && briefState.orderId === activeScoopOrder.id) return briefState.draft;
    return orderToBrief(activeScoopOrder);
  }, [activeScoopOrder, briefState]);

  function updateBriefField<K extends keyof BriefDraft>(key: K, value: BriefDraft[K]) {
    if (!activeScoopOrder) return;
    const base = briefState?.orderId === activeScoopOrder.id ? briefState.draft : orderToBrief(activeScoopOrder);
    setBriefState({ orderId: activeScoopOrder.id, draft: { ...base, [key]: value } });
  }

  const effectivePreviewTier: ScoopTier | undefined = useMemo(() => {
    if (showNewSession) {
      return tiers.find((t) => t.id === newTierId) ?? activeTiers[0];
    }
    if (brief) {
      return tiers.find((t) => t.id === brief.tierId) ?? activeTiers[0];
    }
    return activeTiers[0];
  }, [showNewSession, newTierId, brief, tiers, activeTiers]);

  const effectivePreviewPack: ScoopPack | undefined = useMemo(() => {
    if (showNewSession) return packs.find((p) => p.id === newPackId);
    if (brief) return packs.find((p) => p.id === brief.packId);
    return undefined;
  }, [showNewSession, newPackId, brief, packs]);

  const previewCardCount = useMemo(() => {
    if (effectivePreviewPack) return effectivePreviewPack.cardCount;
    if (effectivePreviewTier) return effectivePreviewTier.startCardCount;
    return 10;
  }, [effectivePreviewPack, effectivePreviewTier]);

  const eligibility = useMemo(() => {
    if (!effectivePreviewTier) return null;
    const orderInput = showNewSession
      ? {
          luckyColor: newLuckyColor.trim() || undefined,
          colorThemePreference: newPrefColors.trim() || newLuckyColor.trim() || undefined,
          preferredColors: parseCsvList(newPrefColors),
          preferredStyles: parseCsvList(newPrefStyles),
          skipList: newSkipList.trim() || undefined,
        }
      : brief
      ? {
          luckyColor: brief.luckyColor.trim() || undefined,
          colorThemePreference: brief.preferredColors.trim() || brief.luckyColor.trim() || undefined,
          preferredColors: parseCsvList(brief.preferredColors),
          preferredStyles: parseCsvList(brief.preferredStyles),
          skipList: brief.skipList.trim() || undefined,
        }
      : {};

    return evaluateScoopEligibility({
      order: orderInput,
      tier: effectivePreviewTier,
      requestedCardCount: previewCardCount,
      cards: scoopCards,
      products,
      finishedStock,
    });
  }, [
    effectivePreviewTier,
    previewCardCount,
    showNewSession,
    newLuckyColor,
    newPrefColors,
    newPrefStyles,
    newSkipList,
    brief,
    scoopCards,
    products,
    finishedStock,
  ]);

  const hasUnsavedBriefChanges = useMemo(() => {
    if (!activeScoopOrder || !brief) return false;
    const saved = orderToBrief(activeScoopOrder);
    return (
      brief.tierId !== saved.tierId ||
      brief.packId !== saved.packId ||
      brief.luckyColor !== saved.luckyColor ||
      brief.preferredColors !== saved.preferredColors ||
      brief.preferredStyles !== saved.preferredStyles ||
      brief.skipList !== saved.skipList ||
      brief.customerNotes !== saved.customerNotes ||
      brief.estimatedDeliveryDate !== saved.estimatedDeliveryDate
    );
  }, [activeScoopOrder, brief]);

  const briefChangedAfterSnapshot = useMemo(() => {
    if (!activeScoopOrder || !activeSnapshot || activeScoopOrder.selectionLocked) return false;
    return activeScoopOrder.updatedAt > activeSnapshot.createdAt;
  }, [activeScoopOrder, activeSnapshot]);

  const revealedCount = useMemo(
    () => cardFlips.filter((f) => Boolean(f.flippedAt)).length,
    [cardFlips]
  );

  const selectedCustomer = useMemo(
    () => (activeScoopOrder ? customers.find((c) => c.id === activeScoopOrder.customerId) : undefined),
    [activeScoopOrder, customers]
  );

  const sortedOrders = useMemo(
    () => [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [orders]
  );

  async function handleSaveBrief(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeScoopOrder || !brief || activeScoopOrder.selectionLocked) return;
    const tier = tiers.find((t) => t.id === brief.tierId);
    if (!tier) {
      onShowError("Select a valid scoop tier before saving.");
      return;
    }
    const pack = brief.packId ? packs.find((p) => p.id === brief.packId) : undefined;
    const effectiveTotal = pack ? pack.priceMillimes : tier.priceMillimes;
    const effectiveCards = pack ? pack.cardCount : tier.startCardCount;
    const paidAmt = activeScoopOrder.paidAmountMillimes ?? (activeScoopOrder.paymentStatus === "paid" ? activeScoopOrder.totalMillimes : 0);
    const nextPaymentStatus = paidAmt >= effectiveTotal ? "paid" : paidAmt > 0 ? "partial" : "unpaid";

    setSavingBrief(true);
    try {
      const updatedAt = new Date().toISOString();
      await db.scoopOrders.update(activeScoopOrder.id, {
        tierId: tier.id,
        packId: pack?.id,
        tierSnapshotName: tier.name,
        tierSnapshotCardCount: effectiveCards,
        tierSnapshotPriceMillimes: effectiveTotal,
        packSnapshotName: pack?.name,
        totalMillimes: effectiveTotal,
        paymentStatus: nextPaymentStatus,
        luckyColor: brief.luckyColor.trim() || undefined,
        colorThemePreference: brief.preferredColors.trim() || brief.luckyColor.trim() || undefined,
        preferredColors: parseCsvList(brief.preferredColors),
        preferredStyles: parseCsvList(brief.preferredStyles),
        skipList: brief.skipList.trim() || undefined,
        notes: brief.customerNotes.trim() || undefined,
        customerNotes: brief.customerNotes.trim() || undefined,
        deadline: brief.estimatedDeliveryDate || undefined,
        estimatedDeliveryDate: brief.estimatedDeliveryDate || undefined,
        updatedAt,
      });
      await logActivity("update", "scoopOrder", `Updated preparation brief for ${activeScoopOrder.orderNumber}`, activeScoopOrder.id);
      await onRefresh();
      const fresh = await db.scoopOrders.get(activeScoopOrder.id);
      if (fresh) {
        setBriefState({ orderId: fresh.id, draft: orderToBrief(fresh) });
        await onReloadSessionKeepPrep(fresh);
      }
      onShowNotice("Preparation brief saved. Regenerate the draft snapshot to reflect any rule or preference changes.");
    } catch (err) {
      onShowError(err instanceof Error ? err.message : "Could not save preparation brief.");
    } finally {
      setSavingBrief(false);
    }
  }

  async function handleCreatePrepSession(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const tier = tiers.find((t) => t.id === newTierId) ?? activeTiers[0];
    if (!tier) {
      onShowError("Create or activate at least one scoop tier first.");
      return;
    }

    let customerId = newCustomerId;
    if (newCustomerMode === "new" || !customerId) {
      if (!newCustomerName.trim()) {
        onShowError("Enter a customer name or switch to an existing customer.");
        return;
      }
    }

    setCreating(true);
    try {
      const now = createTimestamps();
      if (newCustomerMode === "new" || !customerId) {
        const createdCustomer: Customer = {
          id: createId(),
          name: newCustomerName.trim(),
          phone: newCustomerPhone.trim() || undefined,
          notes: "Added from Mystery Scoop Prep Studio",
          ...now,
        };
        await db.customers.add(createdCustomer);
        customerId = createdCustomer.id;
      }

      const pack = newPackId ? packs.find((p) => p.id === newPackId) : undefined;
      const effectiveTotal = pack ? pack.priceMillimes : tier.priceMillimes;
      const effectiveCards = pack ? pack.cardCount : tier.startCardCount;

      const orderId = createId();
      const randBuf = new Uint32Array(1);
      crypto.getRandomValues(randBuf);
      const orderNumber = `SCOOP-${1000 + (randBuf[0] % 9000)}`;

      const newOrder: ScoopOrder = {
        id: orderId,
        orderNumber,
        customerId,
        tierId: tier.id,
        packId: pack?.id,
        tierSnapshotName: tier.name,
        tierSnapshotCardCount: effectiveCards,
        tierSnapshotPriceMillimes: effectiveTotal,
        packSnapshotName: pack?.name,
        luckyColor: newLuckyColor.trim() || undefined,
        colorThemePreference: newPrefColors.trim() || newLuckyColor.trim() || undefined,
        preferredColors: parseCsvList(newPrefColors),
        preferredStyles: parseCsvList(newPrefStyles),
        skipList: newSkipList.trim() || undefined,
        notes: newNotes.trim() || undefined,
        customerNotes: newNotes.trim() || undefined,
        status: "pending",
        packagingStatus: "not-started",
        deliveryStatus: "not-scheduled",
        totalMillimes: effectiveTotal,
        paymentStatus: "unpaid",
        paidAmountMillimes: 0,
        selectionLocked: false,
        ...now,
      };

      await db.scoopOrders.add(newOrder);
      await logActivity("create", "scoopOrder", `Started prep session ${orderNumber}`, orderId);

      setShowNewSession(false);
      setNewCustomerName("");
      setNewCustomerPhone("");
      setNewLuckyColor("");
      setNewPrefColors("");
      setNewPrefStyles("");
      setNewSkipList("");
      setNewNotes("");
      setNewPackId("");

      await onRefresh();
      const fresh = await db.scoopOrders.get(orderId);
      if (fresh) {
        setBriefState({ orderId: fresh.id, draft: orderToBrief(fresh) });
        await onReloadSessionKeepPrep(fresh);
      }
      onShowNotice(`Preparation session ${orderNumber} created. Review eligible cards below, then generate the snapshot.`);
    } catch (err) {
      onShowError(err instanceof Error ? err.message : "Could not start preparation session.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* STEP 1: Select existing order or create a new preparation session */}
      <div className="panel" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="section-heading" style={{ marginBottom: 0 }}>
          <div>
            <div className="eyebrow">STEP 1 · OPERATOR WORKSPACE</div>
            <h2 style={{ margin: "4px 0 0" }}>Prepare Mystery Scoop Order</h2>
            <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: 13 }}>
              Select an existing order or start a new preparation session before saving the card selection and opening the recording theatre.
            </p>
          </div>
          <button
            type="button"
            className={`yarn-button ${showNewSession ? "yarn-button-secondary" : "yarn-button-primary"}`}
            onClick={() => setShowNewSession((v) => !v)}
          >
            <Plus size={15} /> {showNewSession ? "Back to active order" : "New prep session"}
          </button>
        </div>

        {!showNewSession && (
          <div className="yarn-form-grid" style={{ gridTemplateColumns: "minmax(260px, 1.6fr) repeat(auto-fit, minmax(140px, 1fr))", alignItems: "end" }}>
            <label>
              Active Order / Preparation Session
              <select
                value={activeScoopOrder?.id ?? ""}
                onChange={(e) => {
                  const found = orders.find((o) => o.id === e.target.value);
                  if (found) {
                    setBriefState({ orderId: found.id, draft: orderToBrief(found) });
                    void onSelectOrder(found);
                  }
                }}
              >
                <option value="">Select an existing order…</option>
                {sortedOrders.map((ord) => {
                  const cust = customers.find((c) => c.id === ord.customerId);
                  const hasSnap = Boolean(
                    ord.activeSnapshotId || snapshots.some((s) => s.scoopOrderId === ord.id)
                  );
                  return (
                    <option key={ord.id} value={ord.id}>
                      {ord.orderNumber} — {cust?.name ?? "Walk-in"} · {ord.tierSnapshotName ?? "Scoop"} ({ord.tierSnapshotCardCount ?? "?"} cards) · {ord.selectionLocked ? "Locked" : hasSnap ? "Draft ready" : "Not generated"}
                    </option>
                  );
                })}
              </select>
            </label>

            {activeScoopOrder && (
              <div className="loopi-kpi-card" style={{ padding: "10px 14px" }}>
                <span>Status</span>
                <strong style={{ fontSize: 15 }}>{statusLabel(normalizeScoopStatus(activeScoopOrder.status))}</strong>
                <small>{activeScoopOrder.selectionLocked ? "Selection locked" : "Editable draft"}</small>
              </div>
            )}

            {activeScoopOrder && (
              <div className="loopi-kpi-card" style={{ padding: "10px 14px" }}>
                <span>Reveal Progress</span>
                <strong style={{ fontSize: 15 }}>
                  {activeSnapshot ? `${revealedCount} / ${activeSnapshot.actualCardCount}` : "—"}
                </strong>
                <small>{activeSnapshot ? `Snapshot v${activeSnapshot.version}` : "No snapshot yet"}</small>
              </div>
            )}
          </div>
        )}

        {showNewSession && (
          <form onSubmit={handleCreatePrepSession} style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 6, borderTop: "1px solid var(--line)" }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`filter-chip ${newCustomerMode === "existing" ? "active" : ""}`}
                onClick={() => setNewCustomerMode("existing")}
                disabled={customers.length === 0}
              >
                Existing customer ({customers.length})
              </button>
              <button
                type="button"
                className={`filter-chip ${newCustomerMode === "new" ? "active" : ""}`}
                onClick={() => setNewCustomerMode("new")}
              >
                <UserPlus size={13} /> Quick new customer
              </button>
            </div>

            {newCustomerMode === "existing" && customers.length > 0 ? (
              <label>
                Customer *
                <select value={newCustomerId} onChange={(e) => setNewCustomerId(e.target.value)} required>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} {c.phone ? `(${c.phone})` : ""}</option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="yarn-form-grid">
                <label>
                  Customer Name *
                  <input value={newCustomerName} onChange={(e) => setNewCustomerName(e.target.value)} placeholder="e.g. Amira B." required />
                </label>
                <label>
                  Phone (optional)
                  <input value={newCustomerPhone} onChange={(e) => setNewCustomerPhone(e.target.value)} placeholder="e.g. +216 …" />
                </label>
              </div>
            )}

            <div className="yarn-form-grid">
              <label>
                Scoop Tier *
                <select value={newTierId} onChange={(e) => setNewTierId(e.target.value)} required>
                  {activeTiers.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} ({t.startCardCount}+ cards) — {formatTnd(t.priceMillimes)}</option>
                  ))}
                </select>
              </label>
              <label>
                Optional Pack
                <select value={newPackId} onChange={(e) => setNewPackId(e.target.value)}>
                  <option value="">None (use tier defaults)</option>
                  {activePacks.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({p.cardCount} cards) — {formatTnd(p.priceMillimes)}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="yarn-form-grid">
              <label>Lucky Colour<input value={newLuckyColor} onChange={(e) => setNewLuckyColor(e.target.value)} placeholder="e.g. Lavender" /></label>
              <label>Favourite Colours<input value={newPrefColors} onChange={(e) => setNewPrefColors(e.target.value)} placeholder="e.g. Lilac, Cream, Rose" /></label>
              <label>Style Preferences<input value={newPrefStyles} onChange={(e) => setNewPrefStyles(e.target.value)} placeholder="e.g. Coquette, cottagecore" /></label>
            </div>
            <label>Skip List (items or colours to exclude)<input value={newSkipList} onChange={(e) => setNewSkipList(e.target.value)} placeholder="e.g. frog, yellow" /></label>
            <label>Customer Notes<textarea value={newNotes} onChange={(e) => setNewNotes(e.target.value)} rows={2} placeholder="Special requests or gift note (kept private from recording mode)…" /></label>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setShowNewSession(false)}>Cancel</button>
              <button type="submit" className="yarn-button yarn-button-primary" disabled={creating || activeTiers.length === 0}>
                {creating ? "Starting…" : "Create Draft Prep Session"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* STEP 2: Editable Customer Brief (for selected existing order) */}
      {!showNewSession && activeScoopOrder && brief && (
        <form className="panel" onSubmit={handleSaveBrief} style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="section-heading" style={{ marginBottom: 0 }}>
            <div>
              <div className="eyebrow">STEP 2 · ORDER BRIEF &amp; PREFERENCES</div>
              <h3 style={{ margin: "4px 0 0" }}>
                {activeScoopOrder.orderNumber} — {selectedCustomer?.name ?? "Walk-in"}
              </h3>
              <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: 13 }}>
                {activeScoopOrder.selectionLocked
                  ? "This selection is locked — preferences are read-only to preserve reveal integrity."
                  : "Adjust tier, colours, style notes, or skip list before generating and locking the final snapshot."}
              </p>
            </div>
            {activeScoopOrder.selectionLocked && (
              <span className="status-badge gold"><Lock size={12} /> Locked</span>
            )}
          </div>

          <div className="yarn-form-grid">
            <label>
              Tier
              <select
                value={brief.tierId}
                disabled={activeScoopOrder.selectionLocked}
                onChange={(e) => updateBriefField("tierId", e.target.value)}
              >
                {tiers
                  .filter((t) => !t.isArchived || t.id === brief.tierId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.startCardCount}+ cards) — {formatTnd(t.priceMillimes)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Optional Pack
              <select
                value={brief.packId}
                disabled={activeScoopOrder.selectionLocked}
                onChange={(e) => updateBriefField("packId", e.target.value)}
              >
                <option value="">None (use tier defaults)</option>
                {packs
                  .filter((p) => !p.isArchived || p.id === brief.packId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.cardCount} cards) — {formatTnd(p.priceMillimes)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Estimated Delivery
              <input
                type="date"
                value={brief.estimatedDeliveryDate}
                disabled={activeScoopOrder.selectionLocked}
                onChange={(e) => updateBriefField("estimatedDeliveryDate", e.target.value)}
              />
            </label>
          </div>

          <div className="yarn-form-grid">
            <label>
              Lucky Colour
              <input
                value={brief.luckyColor}
                disabled={activeScoopOrder.selectionLocked}
                onChange={(e) => updateBriefField("luckyColor", e.target.value)}
                placeholder="e.g. Lavender"
              />
            </label>
            <label>
              Favourite Colours (comma separated)
              <input
                value={brief.preferredColors}
                disabled={activeScoopOrder.selectionLocked}
                onChange={(e) => updateBriefField("preferredColors", e.target.value)}
                placeholder="e.g. Lilac, Cream, Blush"
              />
            </label>
            <label>
              Style Preferences (comma separated)
              <input
                value={brief.preferredStyles}
                disabled={activeScoopOrder.selectionLocked}
                onChange={(e) => updateBriefField("preferredStyles", e.target.value)}
                placeholder="e.g. Coquette, cottagecore"
              />
            </label>
          </div>

          <label>
            Skip List (colours or items to exclude)
            <input
              value={brief.skipList}
              disabled={activeScoopOrder.selectionLocked}
              onChange={(e) => updateBriefField("skipList", e.target.value)}
              placeholder="e.g. frog, yellow"
            />
          </label>

          <label>
            Customer Notes (private — never displayed in Recording Mode)
            <textarea
              value={brief.customerNotes}
              disabled={activeScoopOrder.selectionLocked}
              onChange={(e) => updateBriefField("customerNotes", e.target.value)}
              rows={2}
              placeholder="Gift request, delivery note, colour story…"
            />
          </label>

          {!activeScoopOrder.selectionLocked && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <small style={{ color: "var(--muted)" }}>
                {hasUnsavedBriefChanges
                  ? "Unsaved edits — eligibility preview below already reflects these changes."
                  : `Order total: ${formatTnd(effectivePreviewPack ? effectivePreviewPack.priceMillimes : effectivePreviewTier?.priceMillimes ?? activeScoopOrder.totalMillimes)} · ${previewCardCount} starting cards`}
              </small>
              <button type="submit" className="yarn-button yarn-button-primary" disabled={savingBrief || !hasUnsavedBriefChanges}>
                <Save size={15} /> {savingBrief ? "Saving…" : "Save Brief"}
              </button>
            </div>
          )}
        </form>
      )}

      {/* STEP 3: Live Eligible Cards & Applicable Tier Rules Preview */}
      {eligibility && (
        <div className="panel" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="section-heading" style={{ marginBottom: 0 }}>
            <div>
              <div className="eyebrow">STEP 3 · LIVE ELIGIBILITY &amp; TIER RULES PREVIEW</div>
              <h3 style={{ margin: "4px 0 0" }}>
                {eligibility.tierRules.tierName} Rules · {previewCardCount} Card Draw
              </h3>
              <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: 13 }}>
                Powered by the exact same filter, skip-list, gold-cap, and stock rules as the reveal generator.
              </p>
            </div>
            <span className="status-badge">
              {eligibility.source === "cards"
                ? "Source: Card Library"
                : eligibility.source === "products-fallback"
                ? "Source: Product Catalog Fallback"
                : "No Matching Cards"}
            </span>
          </div>

          <div className="loopi-kpi-grid">
            <div className="loopi-kpi-card">
              <span>Cards to Draw</span>
              <strong>{eligibility.tierRules.requestedCardCount}</strong>
              <small>Tier min: {eligibility.tierRules.startCardCount}</small>
            </div>
            <div className="loopi-kpi-card">
              <span>Max Gold Upgrades</span>
              <strong>{eligibility.tierRules.maxGoldUpgrades}</strong>
              <small>{eligibility.tierRules.isAutoGoldCap ? "Auto cap" : "Configured limit"}</small>
            </div>
            <div className="loopi-kpi-card highlight">
              <span>Drawable Pool</span>
              <strong>{eligibility.drawableItems.length}</strong>
              <small>{eligibility.drawableCopies} weighted copies</small>
            </div>
            <div className="loopi-kpi-card">
              <span>Excluded</span>
              <strong>{eligibility.excludedItems.length}</strong>
              <small>
                {eligibility.goldEligibleCount} Gold · {eligibility.purpleEligibleCount} Lucky eligible
              </small>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 12 }}>
            <span className="status-badge">
              Categories: {eligibility.tierRules.eligibleCategories.length > 0 ? eligibility.tierRules.eligibleCategories.join(", ") : "All categories"}
            </span>
            {eligibility.tierRules.extraProductRules && (
              <span className="status-badge">Bonus Rule: {eligibility.tierRules.extraProductRules}</span>
            )}
            {eligibility.tierRules.freebieRules && (
              <span className="status-badge">Freebies: {eligibility.tierRules.freebieRules}</span>
            )}
            {eligibility.skipTokens.length > 0 && (
              <span className="status-badge danger">Skip: {eligibility.skipTokens.join(", ")}</span>
            )}
            {eligibility.prefTokens.length > 0 && (
              <span className="status-badge gold">Boost (+3 weight): {eligibility.prefTokens.join(", ")}</span>
            )}
          </div>

          {eligibility.warnings.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {eligibility.warnings.map((w, i) => (
                <div key={i} className="yarn-error" role="status" style={{ marginBottom: 0 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <AlertTriangle size={15} /> {w}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="filter-chips">
            <button
              type="button"
              className={`filter-chip ${previewMode === "eligible" ? "active" : ""}`}
              onClick={() => setPreviewMode("eligible")}
            >
              Eligible ({eligibility.drawableItems.length})
            </button>
            <button
              type="button"
              className={`filter-chip ${previewMode === "excluded" ? "active" : ""}`}
              onClick={() => setPreviewMode("excluded")}
            >
              Excluded ({eligibility.excludedItems.length})
            </button>
          </div>

          {previewMode === "eligible" ? (
            eligibility.drawableItems.length === 0 ? (
              <p style={{ color: "var(--muted)", fontSize: 13, margin: 0 }}>
                No drawable cards match the current rules and stock. Add cards/stock or widen the tier categories/skip list.
              </p>
            ) : (
              <div className="yarn-list" style={{ maxHeight: 300, overflowY: "auto" }}>
                {eligibility.drawableItems.map((item) => (
                  <article className="yarn-row" key={item.key}>
                    <div className="yarn-row-main">
                      <strong>
                        {item.title}{" "}
                        <span className={`status-badge ${item.rarity === "gold" ? "gold" : ""}`}>{item.rarity}</span>
                        {item.preferenceScore > 0 && (
                          <span className="status-badge good" style={{ marginLeft: 6 }}>
                            <Sparkles size={11} /> Matches {item.matchedPrefs.join(", ")} (+{item.preferenceScore})
                          </span>
                        )}
                      </strong>
                      <small>
                        {item.category} · {item.copyCount} cop{item.copyCount === 1 ? "y" : "ies"} · Weight {item.weightPerCopy}/copy
                        {item.product ? ` · Linked: ${item.product.name}` : " · Unlinked card"}
                      </small>
                    </div>
                    <div className="yarn-row-stock">
                      <strong>{item.hasStockRecords ? `${item.availableStock} avail.` : "Untracked"}</strong>
                      <small>{item.hasStockRecords ? "Finished stock" : "No stock row"}</small>
                    </div>
                  </article>
                ))}
              </div>
            )
          ) : eligibility.excludedItems.length === 0 ? (
            <p style={{ color: "var(--muted)", fontSize: 13, margin: 0 }}>
              No cards or products are excluded by the current rules.
            </p>
          ) : (
            <div className="yarn-list" style={{ maxHeight: 300, overflowY: "auto" }}>
              {eligibility.excludedItems.map((item) => (
                <article className="yarn-row" key={`${item.key}-${item.reason}`}>
                  <div className="yarn-row-main">
                    <strong>
                      {item.title}{" "}
                      <span className={`status-badge ${item.rarity === "gold" ? "gold" : ""}`}>{item.rarity}</span>
                    </strong>
                    <small>{item.category} · {item.reason}</small>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STEPS 4–8: Persist Snapshot, Recording Theatre, Reveal History, Packaging Handoff */}
      {!showNewSession && activeScoopOrder && (
        <div className="panel" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="section-heading" style={{ marginBottom: 0 }}>
            <div>
              <div className="eyebrow">STEPS 4–8 · SNAPSHOT, RECORDING &amp; HANDOFF</div>
              <h3 style={{ margin: "4px 0 0" }}>
                {activeSnapshot
                  ? `Snapshot v${activeSnapshot.version} ${activeSnapshot.isLocked ? "(Locked)" : "(Draft)"}`
                  : "No Snapshot Saved Yet"}
              </h3>
              <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: 13 }}>
                {activeSnapshot
                  ? `${activeSnapshot.actualCardCount} cards saved · Gold: ${activeSnapshot.goldCount} · Lucky: ${activeSnapshot.purpleCount} · Wish Color: ${activeSnapshot.wishColorCount}`
                  : "Generate and persist the final selection before opening the recording theatre."}
              </p>
            </div>
            {activeSnapshot && (
              <span className={`status-badge ${activeSnapshot.isLocked ? "gold" : ""}`}>
                {activeSnapshot.isLocked ? <><Lock size={12} /> Ready to record</> : "Draft snapshot"}
              </span>
            )}
          </div>

          {hasUnsavedBriefChanges && (
            <div className="yarn-error" role="status" style={{ marginBottom: 0 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <AlertTriangle size={15} /> Save the updated brief above before generating the snapshot.
              </span>
            </div>
          )}

          {!hasUnsavedBriefChanges && briefChangedAfterSnapshot && (
            <div className="yarn-error" role="status" style={{ marginBottom: 0 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <AlertTriangle size={15} /> Order brief was edited after Snapshot v{activeSnapshot?.version}. Regenerate Draft to apply your changes.
              </span>
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {!activeScoopOrder.selectionLocked && (
              <button
                type="button"
                className="yarn-button yarn-button-secondary"
                disabled={saving || hasUnsavedBriefChanges}
                onClick={() => void onGenerateOrRegenerate("Generated from Prep Studio")}
              >
                <Shuffle size={15} /> {activeSnapshot ? "Regenerate Draft" : "Generate & Save Snapshot"}
              </button>
            )}

            {activeSnapshot && !activeScoopOrder.selectionLocked && (
              <button
                type="button"
                className="yarn-button yarn-button-primary"
                disabled={hasUnsavedBriefChanges}
                onClick={() => void onLockSelection()}
              >
                <Lock size={15} /> Lock &amp; Approve Selection
              </button>
            )}

            {activeSnapshot && (
              <>
                <button
                  type="button"
                  className="yarn-button yarn-button-primary"
                  onClick={() => onOpenTheatre(true)}
                >
                  <Eye size={15} /> Open Recording Mode (No Customer Info)
                </button>
                <button
                  type="button"
                  className="yarn-button yarn-button-secondary"
                  onClick={() => onOpenTheatre(false)}
                >
                  <Play size={15} /> Preview Reveal
                </button>
              </>
            )}

            <button
              type="button"
              className="yarn-button yarn-button-secondary"
              onClick={onOpenPackaging}
            >
              <PackageCheck size={15} /> Packaging &amp; Delivery Handoff
            </button>
          </div>

          {activeSnapshot && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--muted)" }}>
              <ShieldCheck size={15} />
              <span>
                Recording Mode hides order number, customer name, phone, notes, skip list, lucky colour, and snapshot metadata.
              </span>
            </div>
          )}

          {cardFlips.length > 0 && (
            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
              <div className="eyebrow" style={{ marginBottom: 8 }}>
                REVEAL HISTORY · {revealedCount} / {cardFlips.length} FLIPPED
              </div>
              <div className="yarn-list" style={{ maxHeight: 240, overflowY: "auto" }}>
                {cardFlips.map((flip) => (
                  <div className="yarn-row" key={flip.id}>
                    <div className="yarn-row-main">
                      <strong>
                        #{flip.cardIndex + 1} · {flip.cardTitleSnapshot ?? "Mystery Card"}{" "}
                        <span className={`status-badge ${flip.cardType === "gold" ? "gold" : ""}`}>{flip.cardType}</span>
                      </strong>
                      <small>
                        {flip.productNameSnapshot ? `${flip.productNameSnapshot} · ` : ""}
                        {flip.flippedAt
                          ? `Revealed ${new Date(flip.flippedAt).toLocaleString()}`
                          : "Queued — not flipped yet"}
                      </small>
                    </div>
                    <div className="yarn-row-stock">
                      {flip.flippedAt ? (
                        <span className="status-badge good"><CheckCircle2 size={12} /> Revealed</span>
                      ) : (
                        <span className="status-badge">Pending</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
