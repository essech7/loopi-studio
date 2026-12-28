import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  normalizeScoopStatus,
  type ScoopTier,
  type ScoopPack,
  type ScoopOrder,
  type ScoopOrderStatus,
  type PackagingStatus,
  type DeliveryStatus,
  type ScoopCard,
  type ScoopCardFlip,
  type ScoopCardAllocation,
  type ScoopSelectionSnapshot,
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
  Edit3,
  Archive,
  Trash2,
  PackageCheck,
  Eye,
  Check,
  RotateCcw,
  CreditCard,
  Search,
  Lock,
  Play,
  BarChart3,
  Shuffle,
  SlidersHorizontal,
} from "lucide-react";
import { formatTnd, parseTndToMillimes, todayIso, logActivity } from "../utils/format";
import {
  computeScoopProfitability,
  createAndSaveScoopSnapshot,
  lockScoopSnapshot,
} from "../utils/scoopRandomizer";
import ConfirmModal from "./ConfirmModal";
import CardRevealTheatre from "./CardRevealTheatre";
import ScoopPrepStudio from "./ScoopPrepStudio";

type ScoopTab = "dashboard" | "orders" | "prep" | "intake" | "tiers" | "packs" | "session";

const STATUS_FLOW: Exclude<ScoopOrderStatus, "ordered" | "flipping" | "packed" | "shipped" | "completed">[] = [
  "pending",
  "approved",
  "preparing",
  "packaged",
  "ready-for-delivery",
  "delivered",
  "cancelled",
];

function statusLabel(s: string): string {
  return s.replace(/-/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

type ConfirmState = {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
} | null;

export default function MysteryScoops() {
  const [tiers, setTiers] = useState<ScoopTier[]>([]);
  const [packs, setPacks] = useState<ScoopPack[]>([]);
  const [orders, setOrders] = useState<ScoopOrder[]>([]);
  const [snapshots, setSnapshots] = useState<ScoopSelectionSnapshot[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [finishedStock, setFinishedStock] = useState<FinishedStockItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [scoopCards, setScoopCards] = useState<ScoopCard[]>([]);

  const [subTab, setSubTab] = useState<ScoopTab>("dashboard");
  const [showArchivedTiers, setShowArchivedTiers] = useState(false);
  const [showArchivedPacks, setShowArchivedPacks] = useState(false);

  // Orders filtering & sorting
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");
  const [orderSort, setOrderSort] = useState<"newest" | "oldest" | "price-desc">("newest");

  // Tier create/edit modal
  const [showTierModal, setShowTierModal] = useState(false);
  const [editingTier, setEditingTier] = useState<ScoopTier | null>(null);
  const [tierName, setTierName] = useState("");
  const [tierDescription, setTierDescription] = useState("");
  const [startCardCount, setStartCardCount] = useState("10");
  const [tierPrice, setTierPrice] = useState("35");
  const [tierTheme, setTierTheme] = useState("");
  const [tierEligibleCats, setTierEligibleCats] = useState("");
  const [tierMaxGold, setTierMaxGold] = useState("");
  const [tierExtraRules, setTierExtraRules] = useState("");
  const [tierFreebieRules, setTierFreebieRules] = useState("");
  const [tierActive, setTierActive] = useState(true);

  // Pack create/edit modal
  const [showPackModal, setShowPackModal] = useState(false);
  const [editingPack, setEditingPack] = useState<ScoopPack | null>(null);
  const [packName, setPackName] = useState("");
  const [packDescription, setPackDescription] = useState("");
  const [packTierId, setPackTierId] = useState("");
  const [packCardCount, setPackCardCount] = useState("10");
  const [packPrice, setPackPrice] = useState("35");
  const [packTheme, setPackTheme] = useState("");
  const [packIncludedNotes, setPackIncludedNotes] = useState("");
  const [packActive, setPackActive] = useState(true);

  // View orders referencing tier/pack
  const [viewOrdersFor, setViewOrdersFor] = useState<{ label: string; orders: ScoopOrder[] } | null>(null);

  // Record payment modal
  const [paymentOrder, setPaymentOrder] = useState<ScoopOrder | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Cash");

  // Intake form
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [selectedTierId, setSelectedTierId] = useState("");
  const [selectedPackId, setSelectedPackId] = useState("");
  const [intakePaymentStatus, setIntakePaymentStatus] = useState<"paid" | "partial" | "unpaid">("unpaid");
  const [intakePaidAmount, setIntakePaidAmount] = useState("");
  const [intakeDeadline, setIntakeDeadline] = useState("");
  const [intakeLuckyColor, setIntakeLuckyColor] = useState("");
  const [intakePrefColors, setIntakePrefColors] = useState("");
  const [intakePrefStyles, setIntakePrefStyles] = useState("");
  const [skipList, setSkipList] = useState("");
  const [orderNotes, setOrderNotes] = useState("");

  // Active order session / reveal theatre
  const [activeScoopOrder, setActiveScoopOrder] = useState<ScoopOrder | null>(null);
  const [activeSnapshot, setActiveSnapshot] = useState<ScoopSelectionSnapshot | null>(null);
  const [orderSnapshotHistory, setOrderSnapshotHistory] = useState<ScoopSelectionSnapshot[]>([]);
  const [cardFlips, setCardFlips] = useState<ScoopCardFlip[]>([]);
  const [cardAllocations, setCardAllocations] = useState<ScoopCardAllocation[]>([]);
  const [selectedFlipForAllocation, setSelectedFlipForAllocation] = useState<ScoopCardFlip | null>(null);
  const [theatreOpen, setTheatreOpen] = useState(false);
  const [theatrePresentation, setTheatrePresentation] = useState(false);

  // Cost & admin notes editor on active order
  const [costPackInput, setCostPackInput] = useState("");
  const [costExtraInput, setCostExtraInput] = useState("");
  const [costManualProdInput, setCostManualProdInput] = useState("");
  const [adminNotesInput, setAdminNotesInput] = useState("");
  const [estDeliveryInput, setEstDeliveryInput] = useState("");
  const [actualDeliveryInput, setActualDeliveryInput] = useState("");

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3600);
  }

  async function refresh() {
    try {
      const [t, pk, o, snaps, c, fs, p, sc] = await Promise.all([
        db.scoopTiers.toArray(),
        db.scoopPacks.toArray(),
        db.scoopOrders.toArray(),
        db.scoopSelectionSnapshots.toArray(),
        db.customers.toArray(),
        db.finishedStock.toArray(),
        db.products.toArray(),
        db.scoopCards.toArray(),
      ]);

      let activeTiers = t;
      if (t.length === 0) {
        const now = createTimestamps();
        const defaults: ScoopTier[] = [
          {
            id: createId(),
            name: "Mini",
            description: "10 starting cards focused on mini charms (bag charms, keychains, mini bookmarks).",
            startCardCount: 10,
            priceMillimes: 35000,
            eligibleCategories: ["Keychain", "Bag Charm", "Bookmark", "Mini Charm"],
            maxGoldUpgrades: 1,
            isActive: true,
            ...now,
          },
          {
            id: createId(),
            name: "Medium",
            description: "18 starting cards with expanded charms and cozy accessories.",
            startCardCount: 18,
            priceMillimes: 60000,
            maxGoldUpgrades: 2,
            isActive: true,
            ...now,
          },
          {
            id: createId(),
            name: "Large",
            description: "25 starting cards with generous variety and bonus upgrades.",
            startCardCount: 25,
            priceMillimes: 85000,
            maxGoldUpgrades: 3,
            isActive: true,
            ...now,
          },
          {
            id: createId(),
            name: "VIP",
            description: "49 starting cards with the maximum available gold upgrades.",
            startCardCount: 49,
            priceMillimes: 150000,
            maxGoldUpgrades: 8,
            isActive: true,
            ...now,
          },
        ];
        await db.scoopTiers.bulkAdd(defaults);
        activeTiers = defaults;
      }

      setTiers(activeTiers);
      setPacks(pk);
      setOrders(o.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setSnapshots(snaps);
      setCustomers(c);
      setFinishedStock(fs);
      setProducts(p);
      setScoopCards(sc);

      const firstOpenTier = activeTiers.find((tier) => tier.isActive && !tier.isArchived) ?? activeTiers[0];
      if (firstOpenTier && !selectedTierId) setSelectedTierId(firstOpenTier.id);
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

  function syncOrderEditors(ord: ScoopOrder) {
    setCostPackInput(ord.packagingCostMillimes !== undefined ? String(ord.packagingCostMillimes / 1000) : "");
    setCostExtraInput(ord.additionalCostMillimes !== undefined ? String(ord.additionalCostMillimes / 1000) : "");
    setCostManualProdInput(ord.manualProductCostOverrideMillimes !== undefined ? String(ord.manualProductCostOverrideMillimes / 1000) : "");
    setAdminNotesInput(ord.adminNotes ?? "");
    setEstDeliveryInput(ord.estimatedDeliveryDate ?? ord.deadline ?? "");
    setActualDeliveryInput(ord.actualDeliveryDate ?? "");
  }

  // Tier CRUD
  function openNewTierModal() {
    setEditingTier(null);
    setTierName("");
    setTierDescription("");
    setStartCardCount("10");
    setTierPrice("35");
    setTierTheme("");
    setTierEligibleCats("");
    setTierMaxGold("");
    setTierExtraRules("");
    setTierFreebieRules("");
    setTierActive(true);
    setShowTierModal(true);
  }

  function openEditTierModal(tier: ScoopTier) {
    setEditingTier(tier);
    setTierName(tier.name);
    setTierDescription(tier.description ?? "");
    setStartCardCount(String(tier.startCardCount));
    setTierPrice(String(tier.priceMillimes / 1000));
    setTierTheme(tier.theme ?? "");
    setTierEligibleCats((tier.eligibleCategories ?? []).join(", "));
    setTierMaxGold(tier.maxGoldUpgrades !== undefined ? String(tier.maxGoldUpgrades) : "");
    setTierExtraRules(tier.extraProductRules ?? "");
    setTierFreebieRules(tier.freebieRules ?? "");
    setTierActive(tier.isActive);
    setShowTierModal(true);
  }

  async function handleSaveTier(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const count = Number(startCardCount);
    const price = parseTndToMillimes(tierPrice);
    if (!tierName.trim() || !Number.isFinite(count) || count < 1 || price < 0) {
      setError("Enter a valid tier name, starting card count, and price.");
      return;
    }

    const cats = tierEligibleCats
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const maxGold = tierMaxGold.trim() !== "" ? Math.max(0, Math.round(Number(tierMaxGold))) : undefined;

    setSaving(true);
    try {
      const now = createTimestamps();
      const fields = {
        name: tierName.trim(),
        description: tierDescription.trim() || undefined,
        startCardCount: count,
        priceMillimes: price,
        theme: tierTheme.trim() || undefined,
        eligibleCategories: cats.length > 0 ? cats : undefined,
        maxGoldUpgrades: maxGold,
        extraProductRules: tierExtraRules.trim() || undefined,
        freebieRules: tierFreebieRules.trim() || undefined,
        isActive: tierActive,
      };
      if (editingTier) {
        await db.scoopTiers.update(editingTier.id, { ...fields, updatedAt: now.updatedAt });
        await logActivity("update", "scoopTier", `Updated tier "${fields.name}"`, editingTier.id);
        showNotice("Tier updated. Existing orders preserve their confirmed snapshot price.");
      } else {
        const newTier: ScoopTier = { id: createId(), ...fields, isArchived: false, ...now };
        await db.scoopTiers.add(newTier);
        await logActivity("create", "scoopTier", `Created tier "${newTier.name}"`, newTier.id);
        showNotice("Scoop tier created.");
      }
      setShowTierModal(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not save tier.");
    } finally {
      setSaving(false);
    }
  }

  function requestDeleteOrArchiveTier(tier: ScoopTier) {
    const refOrders = orders.filter((o) => o.tierId === tier.id);
    if (refOrders.length > 0) {
      setConfirmState({
        title: "Archive referenced tier",
        message: `"${tier.name}" is used by ${refOrders.length} existing order(s). It will be archived safely instead of deleted.`,
        confirmLabel: "Archive tier",
        onConfirm: async () => {
          await db.scoopTiers.update(tier.id, { isActive: false, isArchived: true, updatedAt: new Date().toISOString() });
          setConfirmState(null);
          await refresh();
          showNotice(`"${tier.name}" archived.`);
        },
      });
    } else {
      setConfirmState({
        title: "Delete scoop tier",
        message: `Delete "${tier.name}" permanently?`,
        confirmLabel: "Delete tier",
        danger: true,
        onConfirm: async () => {
          await db.scoopTiers.delete(tier.id);
          setConfirmState(null);
          await refresh();
          showNotice(`"${tier.name}" deleted.`);
        },
      });
    }
  }

  // Packs CRUD
  function openNewPackModal() {
    setEditingPack(null);
    setPackName("");
    setPackDescription("");
    setPackTierId("");
    setPackCardCount("10");
    setPackPrice("40");
    setPackTheme("");
    setPackIncludedNotes("");
    setPackActive(true);
    setShowPackModal(true);
  }

  function openEditPackModal(pack: ScoopPack) {
    setEditingPack(pack);
    setPackName(pack.name);
    setPackDescription(pack.description ?? "");
    setPackTierId(pack.tierId ?? "");
    setPackCardCount(String(pack.cardCount));
    setPackPrice(String(pack.priceMillimes / 1000));
    setPackTheme(pack.theme ?? "");
    setPackIncludedNotes(pack.includedNotes ?? "");
    setPackActive(pack.isActive);
    setShowPackModal(true);
  }

  async function handleSavePack(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const count = Number(packCardCount);
    const price = parseTndToMillimes(packPrice);
    if (!packName.trim() || !Number.isFinite(count) || count < 1 || price < 0) {
      setError("Enter a valid pack name, card count, and price.");
      return;
    }
    setSaving(true);
    try {
      const now = createTimestamps();
      if (editingPack) {
        await db.scoopPacks.update(editingPack.id, {
          name: packName.trim(),
          description: packDescription.trim() || undefined,
          tierId: packTierId || undefined,
          cardCount: count,
          priceMillimes: price,
          theme: packTheme.trim() || undefined,
          includedNotes: packIncludedNotes.trim() || undefined,
          isActive: packActive,
          updatedAt: now.updatedAt,
        });
        showNotice("Scoop pack updated.");
      } else {
        await db.scoopPacks.add({
          id: createId(),
          name: packName.trim(),
          description: packDescription.trim() || undefined,
          tierId: packTierId || undefined,
          cardCount: count,
          priceMillimes: price,
          theme: packTheme.trim() || undefined,
          includedNotes: packIncludedNotes.trim() || undefined,
          isActive: packActive,
          isArchived: false,
          ...now,
        });
        showNotice("Scoop pack created.");
      }
      setShowPackModal(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not save scoop pack.");
    } finally {
      setSaving(false);
    }
  }

  // Create Order + Pre-persist Snapshot BEFORE Animation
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

    const pack = packs.find((p) => p.id === selectedPackId);
    const effectiveTotal = pack ? pack.priceMillimes : tier.priceMillimes;
    const effectiveCards = pack ? pack.cardCount : tier.startCardCount;

    let paidMillimes = 0;
    if (intakePaymentStatus === "paid") paidMillimes = effectiveTotal;
    else if (intakePaymentStatus === "partial") {
      paidMillimes = Math.min(effectiveTotal, Math.max(0, parseTndToMillimes(intakePaidAmount)));
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const orderId = createId();
      const randBuf = new Uint32Array(1);
      crypto.getRandomValues(randBuf);
      const orderNumber = `SCOOP-${1000 + (randBuf[0] % 9000)}`;

      const newOrder: ScoopOrder = {
        id: orderId,
        orderNumber,
        customerId: selectedCustomerId,
        tierId: selectedTierId,
        packId: pack?.id,
        tierSnapshotName: tier.name,
        tierSnapshotCardCount: effectiveCards,
        tierSnapshotPriceMillimes: effectiveTotal,
        packSnapshotName: pack?.name,
        luckyColor: intakeLuckyColor.trim() || undefined,
        colorThemePreference: intakePrefColors.trim() || intakeLuckyColor.trim() || undefined,
        preferredColors: intakePrefColors.split(",").map((s) => s.trim()).filter(Boolean),
        preferredStyles: intakePrefStyles.split(",").map((s) => s.trim()).filter(Boolean),
        skipList: skipList.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        customerNotes: orderNotes.trim() || undefined,
        status: "pending",
        packagingStatus: "not-started",
        deliveryStatus: "not-scheduled",
        totalMillimes: effectiveTotal,
        paymentStatus: paidMillimes >= effectiveTotal ? "paid" : paidMillimes > 0 ? "partial" : "unpaid",
        paidAmountMillimes: paidMillimes,
        deadline: intakeDeadline || undefined,
        estimatedDeliveryDate: intakeDeadline || undefined,
        selectionLocked: false,
        ...now,
      };

      await db.transaction("rw", [db.scoopOrders, db.transactions], async () => {
        await db.scoopOrders.add(newOrder);
        if (paidMillimes > 0) {
          await db.transactions.add({
            id: createId(),
            type: "income",
            category: "Mystery Scoop Sales",
            orderType: "scoop",
            scoopOrderId: orderId,
            description: `Mystery Scoop ${orderNumber} (${pack ? pack.name : tier.name})`,
            amountMillimes: paidMillimes,
            date: todayIso(),
            ...now,
          });
        }
      });

      const { warnings } = await createAndSaveScoopSnapshot(orderId, "Initial order selection");
      await logActivity("create", "scoopOrder", `Created scoop order ${orderNumber}`, orderId);

      setIntakeLuckyColor("");
      setIntakePrefColors("");
      setIntakePrefStyles("");
      setSkipList("");
      setOrderNotes("");
      setIntakeDeadline("");
      setIntakePaidAmount("");
      setSelectedPackId("");

      await refresh();
      const freshOrder = await db.scoopOrders.get(orderId);
      if (freshOrder) {
        await loadScoopSession(freshOrder);
      }
      showNotice(
        warnings.length > 0
          ? `Order ${orderNumber} created. Note: ${warnings[0]}`
          : `Order ${orderNumber} created and reveal selection saved.`
      );
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Could not create scoop order.");
    } finally {
      setSaving(false);
    }
  }

  async function loadScoopSession(
    order: ScoopOrder,
    options?: { targetTab?: "session" | "prep"; preserveView?: boolean }
  ) {
    setActiveScoopOrder(order);
    syncOrderEditors(order);
    const [flips, allocs, snaps] = await Promise.all([
      db.scoopCardFlips.where("scoopOrderId").equals(order.id).toArray(),
      db.scoopCardAllocations.toArray(),
      db.scoopSelectionSnapshots.where("scoopOrderId").equals(order.id).toArray(),
    ]);
    flips.sort((a, b) => a.cardIndex - b.cardIndex);
    snaps.sort((a, b) => b.version - a.version);
    setCardFlips(flips);
    setOrderSnapshotHistory(snaps);
    const activeSnap = snaps.find((s) => s.id === order.activeSnapshotId) ?? snaps.find((s) => s.isActive) ?? snaps[0] ?? null;
    setActiveSnapshot(activeSnap);
    const flipIds = new Set(flips.map((f) => f.id));
    setCardAllocations(allocs.filter((a) => flipIds.has(a.scoopCardFlipId)));
    if (!options?.preserveView) {
      setTheatreOpen(false);
      setSubTab(options?.targetTab ?? "session");
    }
  }

  async function executeGenerateOrRegenerate(note: string, preserveTab = false) {
    if (!activeScoopOrder) return;
    setError("");
    setSaving(true);
    try {
      const { snapshot, warnings } = await createAndSaveScoopSnapshot(activeScoopOrder.id, note);
      await logActivity("regenerate", "scoopOrder", `Regenerated selection v${snapshot.version} for ${activeScoopOrder.orderNumber}`, activeScoopOrder.id);
      await refresh();
      const updated = await db.scoopOrders.get(activeScoopOrder.id);
      if (updated) {
        await loadScoopSession(
          updated,
          preserveTab ? { targetTab: subTab === "prep" ? "prep" : "session" } : undefined
        );
      }
      showNotice(
        warnings.length > 0
          ? `Saved selection v${snapshot.version}. ${warnings[0]}`
          : `Saved new selection v${snapshot.version}. Previous version retained in history.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate selection.");
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateOrRegenerate(note: string, preserveTab = false) {
    if (!activeScoopOrder) return;
    const flippedCount = cardFlips.filter((f) => Boolean(f.flippedAt)).length;
    if (flippedCount > 0) {
      setConfirmState({
        title: "Replace draft with reveal history?",
        message: `${flippedCount} card flip(s) are already recorded on the current draft snapshot for ${activeScoopOrder.orderNumber}. Regenerating will archive the old snapshot and reset the active reveal deck.`,
        confirmLabel: "Regenerate draft",
        danger: true,
        onConfirm: async () => {
          setConfirmState(null);
          await executeGenerateOrRegenerate(note, preserveTab);
        },
      });
      return;
    }
    await executeGenerateOrRegenerate(note, preserveTab);
  }

  async function handleLockSelection(preserveTab = false) {
    if (!activeScoopOrder || !activeSnapshot) return;
    await lockScoopSnapshot(activeScoopOrder.id, activeSnapshot.id);
    if (normalizeScoopStatus(activeScoopOrder.status) === "pending") {
      await db.scoopOrders.update(activeScoopOrder.id, { status: "approved", updatedAt: new Date().toISOString() });
    }
    await refresh();
    const updated = await db.scoopOrders.get(activeScoopOrder.id);
    if (updated) {
      await loadScoopSession(
        updated,
        preserveTab ? { targetTab: subTab === "prep" ? "prep" : "session" } : undefined
      );
    }
    showNotice("Selection locked and approved! Replay will always show this exact reveal.");
  }

  async function updateOrderStatuses(
    orderId: string,
    patch: Partial<Pick<ScoopOrder, "status" | "packagingStatus" | "deliveryStatus" | "actualDeliveryDate">>
  ) {
    // Packaging NEVER automatically sets deliveryStatus to delivered
    const now = new Date().toISOString();
    await db.scoopOrders.update(orderId, { ...patch, updatedAt: now });
    await refresh();
    if (activeScoopOrder?.id === orderId) {
      const updated = await db.scoopOrders.get(orderId);
      if (updated) setActiveScoopOrder(updated);
    }
    showNotice("Order status updated.");
  }

  async function saveCostAndAdminDetails(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeScoopOrder) return;
    const patch: Partial<ScoopOrder> = {
      packagingCostMillimes: costPackInput.trim() !== "" ? parseTndToMillimes(costPackInput) : undefined,
      additionalCostMillimes: costExtraInput.trim() !== "" ? parseTndToMillimes(costExtraInput) : undefined,
      manualProductCostOverrideMillimes: costManualProdInput.trim() !== "" ? parseTndToMillimes(costManualProdInput) : undefined,
      adminNotes: adminNotesInput.trim() || undefined,
      estimatedDeliveryDate: estDeliveryInput || undefined,
      actualDeliveryDate: actualDeliveryInput || undefined,
      updatedAt: new Date().toISOString(),
    };
    await db.scoopOrders.update(activeScoopOrder.id, patch);
    await refresh();
    const updated = await db.scoopOrders.get(activeScoopOrder.id);
    if (updated) setActiveScoopOrder(updated);
    showNotice("Order costs & notes saved.");
  }

  async function handleRecordPayment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!paymentOrder) return;
    const amt = parseTndToMillimes(paymentAmount);
    const alreadyPaid = paymentOrder.paidAmountMillimes ?? (paymentOrder.paymentStatus === "paid" ? paymentOrder.totalMillimes : 0);
    const remaining = Math.max(0, paymentOrder.totalMillimes - alreadyPaid);
    if (amt <= 0 || amt > remaining) {
      setError(`Enter a valid amount up to ${formatTnd(remaining)}.`);
      return;
    }
    const now = createTimestamps();
    const newPaid = alreadyPaid + amt;
    await db.transaction("rw", [db.scoopOrders, db.transactions], async () => {
      await db.scoopOrders.update(paymentOrder.id, {
        paidAmountMillimes: newPaid,
        paymentStatus: newPaid >= paymentOrder.totalMillimes ? "paid" : "partial",
        updatedAt: now.updatedAt,
      });
      await db.transactions.add({
        id: createId(),
        type: "income",
        category: "Mystery Scoop Sales",
        orderType: "scoop",
        scoopOrderId: paymentOrder.id,
        paymentMethod,
        description: `Payment for ${paymentOrder.orderNumber}`,
        amountMillimes: amt,
        date: todayIso(),
        ...now,
      });
    });
    setPaymentOrder(null);
    setPaymentAmount("");
    await refresh();
    showNotice("Payment recorded and synced to Finances.");
  }

  async function allocateItemToFlip(
    flipId: string,
    finishedStockId: string,
    allocationType: ScoopCardAllocation["allocationType"]
  ) {
    try {
      const now = createTimestamps();
      await db.transaction("rw", [db.finishedStock, db.stockMovements, db.scoopCardAllocations, db.scoopOrders], async () => {
        const stockItem = await db.finishedStock.get(finishedStockId);
        if (!stockItem || stockItem.quantityOnHand - stockItem.quantityReserved <= 0) {
          throw new Error("Selected item is out of available stock — cannot oversell.");
        }
        await db.scoopCardAllocations.add({
          id: createId(),
          scoopCardFlipId: flipId,
          finishedStockId,
          allocationType,
          ...now,
        });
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
          notes: `Reserved for ${activeScoopOrder?.orderNumber}`,
          ...now,
        });
      });
      setSelectedFlipForAllocation(null);
      await refresh();
      if (activeScoopOrder) await loadScoopSession(activeScoopOrder);
      showNotice("Inventory item reserved cleanly.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not allocate item.");
    }
  }

  function requestFulfillOrder(order: ScoopOrder) {
    setConfirmState({
      title: "Finalize & fulfill stock",
      message: `Deduct reserved finished stock items for ${order.orderNumber} and mark as delivered?`,
      confirmLabel: "Fulfill & mark delivered",
      onConfirm: async () => {
        const now = createTimestamps();
        await db.transaction("rw", [db.scoopOrders, db.finishedStock, db.stockMovements], async () => {
          const flips = await db.scoopCardFlips.where("scoopOrderId").equals(order.id).toArray();
          const flipIds = new Set(flips.map((f) => f.id));
          const allAllocs = await db.scoopCardAllocations.toArray();
          const orderAllocs = allAllocs.filter((a) => flipIds.has(a.scoopCardFlipId));
          for (const alloc of orderAllocs) {
            const stock = await db.finishedStock.get(alloc.finishedStockId);
            if (stock) {
              await db.finishedStock.update(stock.id, {
                quantityOnHand: Math.max(0, stock.quantityOnHand - 1),
                quantityReserved: Math.max(0, stock.quantityReserved - 1),
                quantitySold: stock.quantitySold + 1,
                updatedAt: now.updatedAt,
              });
              await db.stockMovements.add({
                id: createId(),
                finishedStockId: stock.id,
                type: "fulfillment",
                quantityChange: -1,
                referenceType: "scoop",
                referenceId: order.id,
                notes: `Fulfilled for ${order.orderNumber}`,
                ...now,
              });
            }
          }
          await db.scoopOrders.update(order.id, {
            status: "delivered",
            deliveryStatus: "delivered",
            actualDeliveryDate: todayIso(),
            updatedAt: now.updatedAt,
          });
        });
        setConfirmState(null);
        await refresh();
        if (activeScoopOrder?.id === order.id) {
          const updated = await db.scoopOrders.get(order.id);
          if (updated) setActiveScoopOrder(updated);
        }
        showNotice(`${order.orderNumber} fulfilled and marked delivered.`);
      },
    });
  }

  // Dashboard metrics
  const normalizedOrders = orders.map((o) => ({ ...o, normStatus: normalizeScoopStatus(o.status) }));
  const countBy = (st: string) => normalizedOrders.filter((o) => o.normStatus === st).length;
  const nonCancelled = normalizedOrders.filter((o) => o.normStatus !== "cancelled");
  const totalRevenue = nonCancelled.reduce((s, o) => s + o.totalMillimes, 0);

  let knownCostTotal = 0;
  let knownProfitOrders = 0;
  let estimatedProfitSum = 0;
  for (const o of nonCancelled) {
    const snap = snapshots.find((s) => s.id === o.activeSnapshotId) ?? snapshots.find((s) => s.scoopOrderId === o.id && s.isActive);
    const prof = computeScoopProfitability(o, snap);
    if (prof.productCostMillimes !== null) {
      knownCostTotal += prof.productCostMillimes + prof.packagingCostMillimes + prof.additionalCostMillimes;
    }
    if (prof.estimatedProfitMillimes !== null) {
      estimatedProfitSum += prof.estimatedProfitMillimes;
      knownProfitOrders += 1;
    }
  }

  const filteredOrders = normalizedOrders
    .filter((o) => {
      if (orderStatusFilter !== "all" && o.normStatus !== orderStatusFilter) return false;
      const q = orderSearch.trim().toLowerCase();
      if (!q) return true;
      const cust = customers.find((c) => c.id === o.customerId);
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (cust?.name ?? "").toLowerCase().includes(q) ||
        (o.tierSnapshotName ?? "").toLowerCase().includes(q) ||
        (o.luckyColor ?? "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (orderSort === "oldest") return a.createdAt.localeCompare(b.createdAt);
      if (orderSort === "price-desc") return b.totalMillimes - a.totalMillimes;
      return b.createdAt.localeCompare(a.createdAt);
    });

  const visibleTiers = tiers.filter((t) => (showArchivedTiers ? Boolean(t.isArchived) : !t.isArchived));
  const visiblePacks = packs.filter((p) => (showArchivedPacks ? Boolean(p.isArchived) : !p.isArchived));
  const activeTiersForSelect = tiers.filter((t) => t.isActive && !t.isArchived);
  const activePacksForSelect = packs.filter((p) => p.isActive && !p.isArchived);
  const selectedTier = tiers.find((t) => t.id === selectedTierId);
  const selectedPack = packs.find((p) => p.id === selectedPackId);

  const activeProfit = activeScoopOrder ? computeScoopProfitability(activeScoopOrder, activeSnapshot) : null;

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / MYSTERY SCOOPS</span>
          <h1>Mystery <span className="brand-accent-script">Scoops</span></h1>
          <p>Manage configurable tiers, orders, independent packaging &amp; delivery, profitability, and Victorian card reveals.</p>
        </div>
        <div className="yarn-heading-actions">
          <button className="yarn-button yarn-button-secondary" onClick={() => void refresh()} type="button" aria-label="Refresh scoops">
            <RefreshCw size={16} />
          </button>
          <button className="yarn-button yarn-button-primary" onClick={() => setSubTab("intake")} type="button">
            <Plus size={17} /> New scoop order
          </button>
        </div>
      </header>

      {error && (
        <div className="yarn-error" role="alert">
          {error}
          <button onClick={() => setError("")} type="button" aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}
      {notice && (
        <div className="inline-success" role="status"><Check size={16} /> {notice}</div>
      )}

      <div className="yarn-tabs">
        <button className={subTab === "dashboard" ? "active" : ""} onClick={() => setSubTab("dashboard")} type="button">
          <BarChart3 size={15} /> Dashboard
        </button>
        <button className={subTab === "prep" ? "active" : ""} onClick={() => setSubTab("prep")} type="button">
          <SlidersHorizontal size={15} /> Prep Studio
        </button>
        <button className={subTab === "orders" ? "active" : ""} onClick={() => setSubTab("orders")} type="button">
          <ShoppingBag size={15} /> Orders ({orders.length})
        </button>
        <button className={subTab === "intake" ? "active" : ""} onClick={() => setSubTab("intake")} type="button">
          <Sparkles size={15} /> New Intake
        </button>
        <button className={subTab === "tiers" ? "active" : ""} onClick={() => setSubTab("tiers")} type="button">
          <Layers size={15} /> Tiers ({tiers.filter((t) => !t.isArchived).length})
        </button>
        <button className={subTab === "packs" ? "active" : ""} onClick={() => setSubTab("packs")} type="button">
          <PackageCheck size={15} /> Packs ({packs.filter((p) => !p.isArchived).length})
        </button>
        {activeScoopOrder && (
          <button className={subTab === "session" ? "active" : ""} onClick={() => setSubTab("session")} type="button">
            <Play size={15} /> Session: {activeScoopOrder.orderNumber}
          </button>
        )}
      </div>

      {/* Shared Recording Theatre (usable from both Prep Studio and Session without losing flip progress) */}
      {theatreOpen && activeScoopOrder && activeSnapshot && (subTab === "prep" || subTab === "session") && (
        <CardRevealTheatre
          order={activeScoopOrder}
          snapshot={activeSnapshot}
          defaultPresentationMode={theatrePresentation}
          onFlipPersisted={() => void loadScoopSession(activeScoopOrder, { preserveView: true })}
          onClose={() => setTheatreOpen(false)}
        />
      )}

      {/* DASHBOARD TAB */}
      {subTab === "dashboard" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="loopi-kpi-grid">
            <div className="loopi-kpi-card highlight"><span>Total Orders</span><strong>{orders.length}</strong><small>All scoop orders</small></div>
            <div className="loopi-kpi-card"><span>Order value</span><strong>{formatTnd(totalRevenue)}</strong><small>Excl. cancelled · not cash collected</small></div>
            <div className="loopi-kpi-card"><span>Est. Costs</span><strong>{knownProfitOrders > 0 ? formatTnd(knownCostTotal) : "Not set"}</strong><small>From recorded costs</small></div>
            <div className="loopi-kpi-card"><span>Est. Profit</span><strong>{knownProfitOrders > 0 ? formatTnd(estimatedProfitSum) : "Not set"}</strong><small>{knownProfitOrders} order(s) costed</small></div>
          </div>
          <div className="loopi-kpi-grid">
            <div className="loopi-kpi-card"><span>Pending</span><strong>{countBy("pending")}</strong></div>
            <div className="loopi-kpi-card"><span>Approved</span><strong>{countBy("approved")}</strong></div>
            <div className="loopi-kpi-card"><span>Preparing</span><strong>{countBy("preparing")}</strong></div>
            <div className="loopi-kpi-card"><span>Packaged</span><strong>{countBy("packaged")}</strong></div>
            <div className="loopi-kpi-card"><span>Ready for Delivery</span><strong>{countBy("ready-for-delivery")}</strong></div>
            <div className="loopi-kpi-card"><span>Delivered</span><strong>{countBy("delivered")}</strong></div>
            <div className="loopi-kpi-card"><span>Cancelled</span><strong>{countBy("cancelled")}</strong></div>
          </div>
          <div className="panel" style={{ padding: 18 }}>
            <div className="section-heading" style={{ marginBottom: 12 }}>
              <div><div className="eyebrow">TIER LINEUP</div><h2>Active scoop tiers</h2></div>
              <button className="yarn-text-button" type="button" onClick={() => setSubTab("tiers")}>Configure tiers</button>
            </div>
            <div className="loopi-kpi-grid">
              {activeTiersForSelect.map((t) => (
                <div className="loopi-kpi-card" key={t.id}>
                  <span>{t.name} Tier</span>
                  <strong>{formatTnd(t.priceMillimes)}</strong>
                  <small>{t.startCardCount}+ starting cards{t.maxGoldUpgrades !== undefined ? ` · up to ${t.maxGoldUpgrades} Gold` : ""}</small>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TIERS TAB */}
      {subTab === "tiers" && (
        <>
          <div className="yarn-section-heading">
            <div>
              <h2>Configurable scoop tiers</h2>
              <p>Starting card count is the minimum. Edit eligible categories, gold upgrade limits, and bonus/freebie rules freely.</p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="yarn-button yarn-button-secondary" onClick={() => setShowArchivedTiers((v) => !v)} type="button">
                {showArchivedTiers ? "Active tiers" : "Archived tiers"}
              </button>
              <button className="yarn-button yarn-button-primary" onClick={openNewTierModal} type="button">
                <Plus size={16} /> Add tier
              </button>
            </div>
          </div>
          <div className="yarn-list">
            {visibleTiers.map((tier) => {
              const refOrders = orders.filter((o) => o.tierId === tier.id);
              return (
                <article className="yarn-row" key={tier.id}>
                  <div className="yarn-swatch" aria-hidden="true"><Sparkles size={18} style={{ margin: "10px" }} /></div>
                  <div className="yarn-row-main">
                    <strong>{tier.name} Tier {!tier.isActive && !tier.isArchived && <span className="status-badge">Inactive</span>}</strong>
                    <p>{tier.description ?? `${tier.startCardCount} starting cards`}</p>
                    <small>
                      Min cards: {tier.startCardCount}
                      {tier.maxGoldUpgrades !== undefined ? ` · Max Gold: ${tier.maxGoldUpgrades}` : ""}
                      {tier.eligibleCategories?.length ? ` · Categories: ${tier.eligibleCategories.join(", ")}` : ""}
                      {` · ${refOrders.length} order(s)`}
                    </small>
                  </div>
                  <div className="yarn-row-stock">
                    <strong>{formatTnd(tier.priceMillimes)}</strong>
                    <small>Tier price</small>
                  </div>
                  <div className="yarn-row-actions">
                    {refOrders.length > 0 && (
                      <button type="button" onClick={() => setViewOrdersFor({ label: `${tier.name} Tier`, orders: refOrders })}>
                        <Eye size={13} /> Orders ({refOrders.length})
                      </button>
                    )}
                    {!tier.isArchived ? (
                      <>
                        <button type="button" onClick={() => openEditTierModal(tier)}><Edit3 size={13} /> Edit</button>
                        <button type="button" onClick={() => requestDeleteOrArchiveTier(tier)}>
                          {refOrders.length > 0 ? <Archive size={13} /> : <Trash2 size={13} />} {refOrders.length > 0 ? "Archive" : "Delete"}
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => void db.scoopTiers.update(tier.id, { isArchived: false, isActive: true, updatedAt: new Date().toISOString() }).then(refresh)}>
                        <RotateCcw size={13} /> Restore
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* PACKS TAB */}
      {subTab === "packs" && (
        <>
          <div className="yarn-section-heading">
            <div>
              <h2>Mystery scoop packs</h2>
              <p>Optional themed packs linked to tiers for seasonal or limited-edition drops.</p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="yarn-button yarn-button-secondary" onClick={() => setShowArchivedPacks((v) => !v)} type="button">
                {showArchivedPacks ? "Active packs" : "Archived packs"}
              </button>
              <button className="yarn-button yarn-button-primary" onClick={openNewPackModal} type="button">
                <Plus size={16} /> Add pack
              </button>
            </div>
          </div>
          {visiblePacks.length === 0 ? (
            <div className="yarn-empty">
              <PackageCheck size={30} />
              <h3>No scoop packs yet</h3>
              <p>Create themed packs like Pastel Bunny Edition or Seasonal Drops.</p>
            </div>
          ) : (
            <div className="yarn-list">
              {visiblePacks.map((pack) => (
                <article className="yarn-row" key={pack.id}>
                  <div className="yarn-swatch" aria-hidden="true"><PackageCheck size={18} style={{ margin: "10px" }} /></div>
                  <div className="yarn-row-main">
                    <strong>{pack.name}</strong>
                    <p>{pack.description ?? `${pack.cardCount} cards`}</p>
                    <small>{pack.cardCount} cards{pack.theme ? ` · Theme: ${pack.theme}` : ""}</small>
                  </div>
                  <div className="yarn-row-stock">
                    <strong>{formatTnd(pack.priceMillimes)}</strong>
                    <small>Pack price</small>
                  </div>
                  <div className="yarn-row-actions">
                    <button type="button" onClick={() => openEditPackModal(pack)}><Edit3 size={13} /> Edit</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* ORDERS TAB */}
      {subTab === "orders" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="yarn-collection-toolbar" style={{ flexWrap: "wrap", gap: 10 }}>
            <div className="yarn-search">
              <Search size={17} />
              <input value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} placeholder="Search order #, customer, tier, lucky color..." />
            </div>
            <select value={orderSort} onChange={(e) => setOrderSort(e.target.value as "newest" | "oldest" | "price-desc")} style={{ minHeight: 40, borderRadius: 10, padding: "0 10px", border: "1.5px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="price-desc">Highest price</option>
            </select>
          </div>

          <div className="filter-chips">
            <button type="button" className={`filter-chip ${orderStatusFilter === "all" ? "active" : ""}`} onClick={() => setOrderStatusFilter("all")}>All ({orders.length})</button>
            {STATUS_FLOW.map((st) => (
              <button key={st} type="button" className={`filter-chip ${orderStatusFilter === st ? "active" : ""}`} onClick={() => setOrderStatusFilter(st)}>
                {statusLabel(st)} ({countBy(st)})
              </button>
            ))}
          </div>

          {filteredOrders.length === 0 ? (
            <div className="yarn-empty">
              <ShoppingBag size={30} />
              <h3>No matching scoop orders</h3>
              <p>Create a new Mystery Scoop intake or clear your filters.</p>
            </div>
          ) : (
            <div className="yarn-list">
              {filteredOrders.map((ord) => {
                const cust = customers.find((c) => c.id === ord.customerId);
                const payStatus = ord.paymentStatus ?? "unknown";
                const paidAmt = ord.paidAmountMillimes ?? (payStatus === "paid" ? ord.totalMillimes : 0);
                const remaining =
                  payStatus === "unpaid" || payStatus === "partial"
                    ? Math.max(0, ord.totalMillimes - paidAmt)
                    : 0;
                return (
                  <article className="yarn-row" key={ord.id}>
                    <div className="yarn-swatch" aria-hidden="true"><ShoppingBag size={18} style={{ margin: "10px" }} /></div>
                    <div className="yarn-row-main">
                      <strong>{ord.orderNumber} — {cust ? cust.name : "Walk-in"}</strong>
                      <p style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        <span className={`status-badge ${ord.normStatus === "delivered" ? "good" : ord.normStatus === "cancelled" ? "danger" : ""}`}>{statusLabel(ord.normStatus)}</span>
                        <span className="status-badge">Pack: {statusLabel(ord.packagingStatus ?? "not-started")}</span>
                        <span className="status-badge">Delivery: {statusLabel(ord.deliveryStatus ?? "not-scheduled")}</span>
                        {ord.selectionLocked && <span className="status-badge gold"><Lock size={11} /> Locked</span>}
                      </p>
                      <small>
                        {ord.tierSnapshotName ?? "Scoop"} ({ord.tierSnapshotCardCount ?? "?"} cards)
                        {ord.luckyColor ? ` · Lucky: ${ord.luckyColor}` : ""}
                        {ord.skipList ? ` · Skip: ${ord.skipList}` : ""}
                      </small>
                    </div>
                    <div className="yarn-row-stock">
                      <strong>{formatTnd(ord.totalMillimes)}</strong>
                      <small>
                        {payStatus === "paid"
                          ? "Paid"
                          : payStatus === "unknown"
                          ? "Unknown payment"
                          : `${formatTnd(paidAmt)} paid`}
                      </small>
                    </div>
                    <div className="yarn-row-actions">
                      <button type="button" onClick={() => void loadScoopSession(ord, { targetTab: "prep" })}>
                        <SlidersHorizontal size={13} /> Prepare
                      </button>
                      <button type="button" onClick={() => void loadScoopSession(ord)}>Manage / Reveal</button>
                      {payStatus !== "paid" && ord.normStatus !== "cancelled" && (
                        <button type="button" onClick={() => { setPaymentOrder(ord); setPaymentAmount(payStatus === "unknown" ? "" : String(remaining / 1000)); }}>
                          <CreditCard size={13} /> Pay
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* INTAKE TAB */}
      {subTab === "intake" && (
        <form className="yarn-modal" onSubmit={handleCreateScoopOrder} style={{ maxWidth: 680, margin: "0 auto" }}>
          <div className="yarn-modal-heading">
            <div>
              <span className="yarn-eyebrow">NEW MYSTERY SCOOP ORDER</span>
              <h2>Create scoop intake</h2>
            </div>
          </div>

          <label>
            Customer *
            <select value={selectedCustomerId} onChange={(e) => setSelectedCustomerId(e.target.value)} required>
              {customers.length === 0 && <option value="">Add a customer first in Orders &amp; customers</option>}
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name} {c.phone ? `(${c.phone})` : ""}</option>
              ))}
            </select>
          </label>

          <div className="yarn-form-grid">
            <label>
              Scoop Tier *
              <select value={selectedTierId} onChange={(e) => setSelectedTierId(e.target.value)} required>
                {activeTiersForSelect.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.startCardCount}+ cards) — {formatTnd(t.priceMillimes)}</option>
                ))}
              </select>
            </label>
            <label>
              Optional Scoop Pack
              <select value={selectedPackId} onChange={(e) => setSelectedPackId(e.target.value)}>
                <option value="">None (use tier defaults)</option>
                {activePacksForSelect.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.cardCount} cards) — {formatTnd(p.priceMillimes)}</option>
                ))}
              </select>
            </label>
          </div>

          {(selectedPack || selectedTier) && (
            <p className="yarn-selected-hint">
              Confirmed snapshot: {selectedPack ? selectedPack.cardCount : selectedTier?.startCardCount} starting cards at {formatTnd(selectedPack ? selectedPack.priceMillimes : selectedTier?.priceMillimes)}.
            </p>
          )}

          <div className="yarn-form-grid">
            <label>
              Payment Status
              <select value={intakePaymentStatus} onChange={(e) => setIntakePaymentStatus(e.target.value as "paid" | "partial" | "unpaid")}>
                <option value="unpaid">Unpaid</option>
                <option value="partial">Partial deposit</option>
                <option value="paid">Paid in full</option>
              </select>
            </label>
            <label>
              Estimated Delivery Date
              <input type="date" value={intakeDeadline} onChange={(e) => setIntakeDeadline(e.target.value)} />
            </label>
          </div>

          {intakePaymentStatus === "partial" && (
            <label>
              Deposit Paid (TND)
              <input type="number" min="0" step="0.5" value={intakePaidAmount} onChange={(e) => setIntakePaidAmount(e.target.value)} required />
            </label>
          )}

          <div className="yarn-form-grid">
            <label>
              Lucky Color
              <input value={intakeLuckyColor} onChange={(e) => setIntakeLuckyColor(e.target.value)} placeholder="e.g. Lavender, Dusty Rose" />
            </label>
            <label>
              Preferred Styles
              <input value={intakePrefStyles} onChange={(e) => setIntakePrefStyles(e.target.value)} placeholder="e.g. Coquette, cottagecore" />
            </label>
          </div>

          <label>
            Preferred Colors (comma separated)
            <input value={intakePrefColors} onChange={(e) => setIntakePrefColors(e.target.value)} placeholder="e.g. Lilac, Cream, Blush pink" />
          </label>
          <label>
            Skip List (colors or items to avoid)
            <input value={skipList} onChange={(e) => setSkipList(e.target.value)} placeholder="e.g. No frogs, avoid yellow" />
          </label>
          <label>
            Customer Notes
            <textarea value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} rows={2} placeholder="Special requests, gift message..." />
          </label>

          <div className="yarn-modal-actions">
            <button className="yarn-button yarn-button-primary" disabled={saving || customers.length === 0 || activeTiersForSelect.length === 0} type="submit">
              {saving ? "Creating & saving draw..." : "Create Order & Save Reveal Draw"}
            </button>
          </div>
        </form>
      )}

      {/* OPERATOR PREP STUDIO TAB */}
      {subTab === "prep" && (
        <ScoopPrepStudio
          tiers={tiers}
          packs={packs}
          orders={orders}
          snapshots={snapshots}
          customers={customers}
          scoopCards={scoopCards}
          products={products}
          finishedStock={finishedStock}
          activeScoopOrder={activeScoopOrder}
          activeSnapshot={activeSnapshot}
          cardFlips={cardFlips}
          saving={saving}
          onSelectOrder={async (ord) => {
            await loadScoopSession(ord, { targetTab: "prep" });
          }}
          onRefresh={refresh}
          onReloadSessionKeepPrep={async (ord) => {
            await loadScoopSession(ord, { targetTab: "prep" });
          }}
          onOpenTheatre={(presentationMode) => {
            setTheatrePresentation(presentationMode);
            setTheatreOpen(true);
          }}
          onGenerateOrRegenerate={async (note) => {
            await handleGenerateOrRegenerate(note, true);
          }}
          onLockSelection={async () => {
            await handleLockSelection(true);
          }}
          onOpenPackaging={() => {
            setTheatreOpen(false);
            setSubTab("session");
          }}
          onShowNotice={showNotice}
          onShowError={setError}
        />
      )}

      {/* SESSION / REVEAL / FULFILLMENT TAB */}
      {subTab === "session" && activeScoopOrder && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="panel" style={{ padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
              <div>
                <span className="yarn-eyebrow">ORDER SESSION</span>
                <h2 style={{ margin: "4px 0" }}>{activeScoopOrder.orderNumber}</h2>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>
                  {customers.find((c) => c.id === activeScoopOrder.customerId)?.name ?? "Walk-in"} · {activeScoopOrder.tierSnapshotName} ({activeScoopOrder.tierSnapshotCardCount} cards)
                  {activeScoopOrder.luckyColor ? ` · Lucky: ${activeScoopOrder.luckyColor}` : ""}
                </p>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {activeSnapshot && (
                  <>
                    <button type="button" className="yarn-button yarn-button-primary" onClick={() => { setTheatrePresentation(false); setTheatreOpen(true); }}>
                      <Play size={15} /> Open Card Reveal
                    </button>
                    <button type="button" className="yarn-button yarn-button-secondary" onClick={() => { setTheatrePresentation(true); setTheatreOpen(true); }}>
                      <Eye size={15} /> Recording Mode
                    </button>
                  </>
                )}
                {!activeScoopOrder.selectionLocked && (
                  <button type="button" className="yarn-button yarn-button-secondary" disabled={saving} onClick={() => void handleGenerateOrRegenerate("Manual admin regeneration before approval")}>
                    <Shuffle size={15} /> {activeSnapshot ? "Regenerate Draft" : "Generate Selection"}
                  </button>
                )}
                {activeSnapshot && !activeScoopOrder.selectionLocked && (
                  <button type="button" className="yarn-button yarn-button-secondary" onClick={() => void handleLockSelection()}>
                    <Lock size={15} /> Lock &amp; Approve
                  </button>
                )}
                {normalizeScoopStatus(activeScoopOrder.status) !== "delivered" && (
                  <button type="button" className="yarn-button yarn-button-secondary" onClick={() => requestFulfillOrder(activeScoopOrder)}>
                    <CheckCircle2 size={15} /> Fulfill &amp; Deliver
                  </button>
                )}
                {!activeScoopOrder.selectionLocked && (
                  <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setSubTab("prep")}>
                    <SlidersHorizontal size={15} /> Prep Studio
                  </button>
                )}
              </div>
            </div>

            {/* Independent Lifecycle, Packaging & Delivery Controls */}
            <div className="yarn-form-grid" style={{ marginTop: 16, gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
              <label>
                Order Status
                <select
                  value={normalizeScoopStatus(activeScoopOrder.status)}
                  onChange={(e) => void updateOrderStatuses(activeScoopOrder.id, { status: e.target.value as ScoopOrderStatus })}
                >
                  {STATUS_FLOW.map((st) => <option key={st} value={st}>{statusLabel(st)}</option>)}
                </select>
              </label>
              <label>
                Packaging Status (separate)
                <select
                  value={activeScoopOrder.packagingStatus ?? "not-started"}
                  onChange={(e) => void updateOrderStatuses(activeScoopOrder.id, { packagingStatus: e.target.value as PackagingStatus })}
                >
                  <option value="not-started">Not started</option>
                  <option value="in-progress">In progress</option>
                  <option value="packaged">Packaged</option>
                </select>
              </label>
              <label>
                Delivery Status (separate)
                <select
                  value={activeScoopOrder.deliveryStatus ?? "not-scheduled"}
                  onChange={(e) => void updateOrderStatuses(activeScoopOrder.id, { deliveryStatus: e.target.value as DeliveryStatus })}
                >
                  <option value="not-scheduled">Not scheduled</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="ready-for-delivery">Ready for delivery</option>
                  <option value="out-for-delivery">Out for delivery</option>
                  <option value="delivered">Delivered</option>
                </select>
              </label>
            </div>
          </div>

          {/* Profitability & Costs Panel */}
          {activeProfit && (
            <form className="panel" onSubmit={saveCostAndAdminDetails} style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="section-heading" style={{ marginBottom: 4 }}>
                <div><div className="eyebrow">ORDER PROFITABILITY</div><h3>Costs &amp; Margin</h3></div>
              </div>
              <div className="loopi-kpi-grid">
                <div className="loopi-kpi-card"><span>Selling Price</span><strong>{formatTnd(activeProfit.revenueMillimes)}</strong></div>
                <div className="loopi-kpi-card"><span>Product Cost</span><strong>{activeProfit.productCostMillimes !== null ? formatTnd(activeProfit.productCostMillimes) : "Not set"}</strong></div>
                <div className="loopi-kpi-card"><span>Packaging + Extra</span><strong>{formatTnd(activeProfit.packagingCostMillimes + activeProfit.additionalCostMillimes)}</strong></div>
                <div className="loopi-kpi-card highlight">
                  <span>Est. Profit</span>
                  <strong>{activeProfit.estimatedProfitMillimes !== null ? formatTnd(activeProfit.estimatedProfitMillimes) : "Enter cost"}</strong>
                  <small>{activeProfit.marginPercent !== null ? `${activeProfit.marginPercent}% margin` : "Manual override supported"}</small>
                </div>
              </div>
              <div className="yarn-form-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
                <label>Manual Product Cost Override (TND)<input type="number" step="0.5" min="0" value={costManualProdInput} onChange={(e) => setCostManualProdInput(e.target.value)} placeholder="Leave blank to sum products" /></label>
                <label>Packaging Cost (TND)<input type="number" step="0.5" min="0" value={costPackInput} onChange={(e) => setCostPackInput(e.target.value)} placeholder="0" /></label>
                <label>Additional Costs (TND)<input type="number" step="0.5" min="0" value={costExtraInput} onChange={(e) => setCostExtraInput(e.target.value)} placeholder="0" /></label>
                <label>Est. Delivery Date<input type="date" value={estDeliveryInput} onChange={(e) => setEstDeliveryInput(e.target.value)} /></label>
                <label>Actual Delivery Date<input type="date" value={actualDeliveryInput} onChange={(e) => setActualDeliveryInput(e.target.value)} /></label>
              </div>
              <label>Internal Admin Notes<textarea value={adminNotesInput} onChange={(e) => setAdminNotesInput(e.target.value)} rows={2} /></label>
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="submit" className="yarn-button yarn-button-primary">Save costs &amp; notes</button>
              </div>
            </form>
          )}

          {/* Drawn Cards & Stock Allocation */}
          <div className="panel" style={{ padding: 20 }}>
            <div className="section-heading" style={{ marginBottom: 12 }}>
              <div><div className="eyebrow">PRE-SAVED DRAW &amp; STOCK RESERVATIONS</div><h3>Cards ({cardFlips.length}) · Reserved Stock ({cardAllocations.length})</h3></div>
            </div>
            <div className="yarn-list">
              {cardFlips.map((flip) => {
                const allocs = cardAllocations.filter((a) => a.scoopCardFlipId === flip.id);
                return (
                  <article className="yarn-row" key={flip.id}>
                    <div className="yarn-row-main">
                      <strong>
                        #{flip.cardIndex + 1} · {flip.cardTitleSnapshot ?? "Mystery Card"}{" "}
                        <span className={`status-badge ${flip.cardType === "gold" ? "gold" : flip.cardType === "purple" ? "" : ""}`}>{flip.cardType}</span>
                      </strong>
                      <small>
                        {flip.productNameSnapshot ? `Suggested: ${flip.productNameSnapshot}` : "Unlinked"}
                        {flip.allocationReason ? ` · ${flip.allocationReason}` : ""}
                        {flip.flippedAt ? ` · Revealed ${new Date(flip.flippedAt).toLocaleString()}` : " · Not flipped yet"}
                        {allocs.length > 0 ? ` · ${allocs.length} stock item(s) reserved` : " · No stock reserved yet"}
                      </small>
                    </div>
                    <div className="yarn-row-actions">
                      {flip.flippedAt && <span className="status-badge good">Revealed</span>}
                      <button type="button" onClick={() => setSelectedFlipForAllocation(flip)}>Reserve Stock</button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Selection Snapshot Audit History */}
          {orderSnapshotHistory.length > 1 && (
            <div className="panel" style={{ padding: 18 }}>
              <div className="eyebrow" style={{ marginBottom: 8 }}>SELECTION AUDIT HISTORY ({orderSnapshotHistory.length} VERSIONS)</div>
              <div className="yarn-list">
                {orderSnapshotHistory.map((snap) => (
                  <div className="yarn-row" key={snap.id}>
                    <div className="yarn-row-main">
                      <strong>Version {snap.version} {snap.isActive ? "(Active)" : "(Replaced)"} {snap.isLocked ? "🔒 Locked" : ""}</strong>
                      <small>{new Date(snap.createdAt).toLocaleString()} · {snap.auditNote ?? "Generated"} · Gold: {snap.goldCount} · Lucky: {snap.purpleCount}</small>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tier Modal */}
      {showTierModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowTierModal(false)}>
          <form className="yarn-modal" onSubmit={handleSaveTier} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div><span className="yarn-eyebrow">SCOOP TIER</span><h2>{editingTier ? "Edit tier" : "New tier"}</h2></div>
              <button type="button" onClick={() => setShowTierModal(false)}><X size={19} /></button>
            </div>
            <label>Tier Name *<input value={tierName} onChange={(e) => setTierName(e.target.value)} required /></label>
            <div className="yarn-form-grid">
              <label>Starting Card Count (min) *<input type="number" min="1" value={startCardCount} onChange={(e) => setStartCardCount(e.target.value)} required /></label>
              <label>Price (TND) *<input type="number" step="0.5" min="0" value={tierPrice} onChange={(e) => setTierPrice(e.target.value)} required /></label>
            </div>
            <div className="yarn-form-grid">
              <label>Max Gold Upgrades<input type="number" min="0" value={tierMaxGold} onChange={(e) => setTierMaxGold(e.target.value)} placeholder="Auto if blank" /></label>
              <label>Theme (optional)<input value={tierTheme} onChange={(e) => setTierTheme(e.target.value)} placeholder="e.g. Mini Charms" /></label>
            </div>
            <label>Eligible Product Categories (comma separated)<input value={tierEligibleCats} onChange={(e) => setTierEligibleCats(e.target.value)} placeholder="Leave blank for all categories" /></label>
            <label>Bonus / Extra Product Rules<input value={tierExtraRules} onChange={(e) => setTierExtraRules(e.target.value)} placeholder="e.g. Purple card = +1 free charm" /></label>
            <label>Freebie Rules<input value={tierFreebieRules} onChange={(e) => setTierFreebieRules(e.target.value)} placeholder="e.g. 2 stickers + thank-you card" /></label>
            <label>Description<textarea value={tierDescription} onChange={(e) => setTierDescription(e.target.value)} rows={2} /></label>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input type="checkbox" checked={tierActive} onChange={(e) => setTierActive(e.target.checked)} style={{ width: "auto", minHeight: "auto" }} />
              <span>Available for new orders</span>
            </label>
            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowTierModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" type="submit" disabled={saving}>Save tier</button>
            </div>
          </form>
        </div>
      )}

      {/* Pack Modal */}
      {showPackModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowPackModal(false)}>
          <form className="yarn-modal" onSubmit={handleSavePack} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div><span className="yarn-eyebrow">SCOOP PACK</span><h2>{editingPack ? "Edit pack" : "New pack"}</h2></div>
              <button type="button" onClick={() => setShowPackModal(false)}><X size={19} /></button>
            </div>
            <label>Pack Name *<input value={packName} onChange={(e) => setPackName(e.target.value)} required /></label>
            <div className="yarn-form-grid">
              <label>Cards<input type="number" min="1" value={packCardCount} onChange={(e) => setPackCardCount(e.target.value)} required /></label>
              <label>Price (TND)<input type="number" step="0.5" min="0" value={packPrice} onChange={(e) => setPackPrice(e.target.value)} required /></label>
            </div>
            <label>Description<textarea value={packDescription} onChange={(e) => setPackDescription(e.target.value)} rows={2} /></label>
            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowPackModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" type="submit" disabled={saving}>Save pack</button>
            </div>
          </form>
        </div>
      )}

      {/* Allocate Finished Stock Modal */}
      {selectedFlipForAllocation && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setSelectedFlipForAllocation(null)}>
          <div className="yarn-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div><span className="yarn-eyebrow">RESERVE FINISHED STOCK</span><h2>Card #{selectedFlipForAllocation.cardIndex + 1} · {selectedFlipForAllocation.cardTitleSnapshot}</h2></div>
              <button type="button" onClick={() => setSelectedFlipForAllocation(null)}><X size={19} /></button>
            </div>
            {finishedStock.filter((s) => s.quantityOnHand - s.quantityReserved > 0).length === 0 ? (
              <p style={{ color: "var(--muted)", fontSize: 13 }}>No available finished stock right now. Add stock in Finished Stock to prevent overselling.</p>
            ) : (
              <div className="yarn-list">
                {finishedStock.filter((s) => s.quantityOnHand - s.quantityReserved > 0).map((s) => {
                  const prod = products.find((p) => p.id === s.productId);
                  const avail = s.quantityOnHand - s.quantityReserved;
                  return (
                    <div className="yarn-row" key={s.id}>
                      <div className="yarn-row-main">
                        <strong>{prod?.name ?? "Stock Item"}</strong>
                        <small>{avail} available (reserved: {s.quantityReserved})</small>
                      </div>
                      <button
                        type="button"
                        className="yarn-button yarn-button-primary"
                        onClick={() => void allocateItemToFlip(selectedFlipForAllocation.id, s.id, selectedFlipForAllocation.cardType === "gold" ? "upgrade" : selectedFlipForAllocation.cardType === "purple" ? "bonus" : "primary")}
                      >
                        Reserve
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {paymentOrder && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setPaymentOrder(null)}>
          <form className="yarn-modal" onSubmit={handleRecordPayment} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div><span className="yarn-eyebrow">RECORD PAYMENT</span><h2>{paymentOrder.orderNumber}</h2></div>
              <button type="button" onClick={() => setPaymentOrder(null)}><X size={19} /></button>
            </div>
            <label>Amount (TND)<input type="number" min="0.1" step="0.5" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} required /></label>
            <label>Method<select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}><option>Cash</option><option>Bank Transfer</option><option>D17 / Flouci</option></select></label>
            <div className="yarn-modal-actions">
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setPaymentOrder(null)}>Cancel</button>
              <button type="submit" className="yarn-button yarn-button-primary">Record payment</button>
            </div>
          </form>
        </div>
      )}

      {/* Referenced orders modal */}
      {viewOrdersFor && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setViewOrdersFor(null)}>
          <div className="yarn-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div><span className="yarn-eyebrow">REFERENCED ORDERS</span><h2>{viewOrdersFor.label}</h2></div>
              <button type="button" onClick={() => setViewOrdersFor(null)}><X size={19} /></button>
            </div>
            <div className="yarn-list">
              {viewOrdersFor.orders.map((o) => (
                <div className="yarn-row" key={o.id}>
                  <div className="yarn-row-main">
                    <strong>{o.orderNumber}</strong>
                    <small>{formatTnd(o.totalMillimes)} · {statusLabel(normalizeScoopStatus(o.status))}</small>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {confirmState && (
        <ConfirmModal
          open
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          danger={confirmState.danger}
          onConfirm={() => void confirmState.onConfirm()}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </section>
  );
}
