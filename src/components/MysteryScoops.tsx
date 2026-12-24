import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type ScoopTier,
  type ScoopPack,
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
  Edit3,
  Archive,
  Trash2,
  PackageCheck,
  Eye,
  Check,
  RotateCcw,
  CreditCard,
} from "lucide-react";
import { formatTnd, parseTndToMillimes, todayIso, logActivity } from "../utils/format";
import ConfirmModal from "./ConfirmModal";

type ScoopTab = "tiers" | "packs" | "orders" | "intake" | "fulfillment";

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
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [finishedStock, setFinishedStock] = useState<FinishedStockItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [subTab, setSubTab] = useState<ScoopTab>("tiers");
  const [showArchivedTiers, setShowArchivedTiers] = useState(false);
  const [showArchivedPacks, setShowArchivedPacks] = useState(false);

  // Tier create/edit modal
  const [showTierModal, setShowTierModal] = useState(false);
  const [editingTier, setEditingTier] = useState<ScoopTier | null>(null);
  const [tierName, setTierName] = useState("");
  const [tierDescription, setTierDescription] = useState("");
  const [startCardCount, setStartCardCount] = useState("10");
  const [tierPrice, setTierPrice] = useState("35");
  const [tierTheme, setTierTheme] = useState("");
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
  const [colorThemePref, setColorThemePref] = useState("");
  const [skipList, setSkipList] = useState("");
  const [orderNotes, setOrderNotes] = useState("");

  // Active fulfillment / card flipping session
  const [activeScoopOrder, setActiveScoopOrder] = useState<ScoopOrder | null>(null);
  const [cardFlips, setCardFlips] = useState<ScoopCardFlip[]>([]);
  const [cardAllocations, setCardAllocations] = useState<ScoopCardAllocation[]>([]);
  const [selectedFlipForAllocation, setSelectedFlipForAllocation] = useState<ScoopCardFlip | null>(null);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3000);
  }

  async function refresh() {
    try {
      const [t, pk, o, c, fs, p] = await Promise.all([
        db.scoopTiers.toArray(),
        db.scoopPacks.toArray(),
        db.scoopOrders.toArray(),
        db.customers.toArray(),
        db.finishedStock.toArray(),
        db.products.toArray(),
      ]);

      let activeTiers = t;
      if (t.length === 0) {
        const defaults: ScoopTier[] = [
          { id: createId(), name: "Mini", description: "10 starting cards", startCardCount: 10, priceMillimes: 35000, isActive: true, ...createTimestamps() },
          { id: createId(), name: "Medium", description: "18 starting cards", startCardCount: 18, priceMillimes: 60000, isActive: true, ...createTimestamps() },
          { id: createId(), name: "Large", description: "25 starting cards", startCardCount: 25, priceMillimes: 85000, isActive: true, ...createTimestamps() },
          { id: createId(), name: "VIP", description: "49 starting cards with max gold upgrades", startCardCount: 49, priceMillimes: 150000, isActive: true, ...createTimestamps() },
        ];
        await db.scoopTiers.bulkAdd(defaults);
        activeTiers = defaults;
      }

      setTiers(activeTiers);
      setPacks(pk);
      setOrders(o.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setCustomers(c);
      setFinishedStock(fs);
      setProducts(p);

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

  function openNewTierModal() {
    setEditingTier(null);
    setTierName("");
    setTierDescription("");
    setStartCardCount("10");
    setTierPrice("35");
    setTierTheme("");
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

    setSaving(true);
    try {
      const now = createTimestamps();
      if (editingTier) {
        await db.scoopTiers.update(editingTier.id, {
          name: tierName.trim(),
          description: tierDescription.trim() || undefined,
          startCardCount: count,
          priceMillimes: price,
          theme: tierTheme.trim() || undefined,
          isActive: tierActive,
          updatedAt: now.updatedAt,
        });
        await logActivity("update", "scoopTier", `Updated tier "${tierName.trim()}"`, editingTier.id);
        showNotice("Tier updated. Existing orders keep their original confirmed price.");
      } else {
        const newTier: ScoopTier = {
          id: createId(),
          name: tierName.trim(),
          description: tierDescription.trim() || undefined,
          startCardCount: count,
          priceMillimes: price,
          theme: tierTheme.trim() || undefined,
          isActive: tierActive,
          isArchived: false,
          ...now,
        };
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
        message: `"${tier.name}" is used by ${refOrders.length} existing order${refOrders.length === 1 ? "" : "s"}. To protect order history, it will be archived and hidden from new orders instead of deleted.`,
        confirmLabel: "Archive tier",
        onConfirm: async () => {
          await db.scoopTiers.update(tier.id, {
            isActive: false,
            isArchived: true,
            updatedAt: new Date().toISOString(),
          });
          setConfirmState(null);
          await refresh();
          showNotice(`"${tier.name}" archived safely.`);
        },
      });
    } else {
      setConfirmState({
        title: "Delete scoop tier",
        message: `Delete "${tier.name}" permanently? No existing orders reference this tier.`,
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

  async function toggleTierActive(tier: ScoopTier) {
    await db.scoopTiers.update(tier.id, {
      isActive: !tier.isActive,
      updatedAt: new Date().toISOString(),
    });
    await refresh();
  }

  async function restoreTier(tier: ScoopTier) {
    await db.scoopTiers.update(tier.id, {
      isArchived: false,
      isActive: true,
      updatedAt: new Date().toISOString(),
    });
    await refresh();
    showNotice(`"${tier.name}" restored.`);
  }

  // Scoop Packs CRUD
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
    setError("");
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
        await logActivity("update", "scoopPack", `Updated scoop pack "${packName.trim()}"`, editingPack.id);
        showNotice("Scoop pack updated.");
      } else {
        const fresh: ScoopPack = {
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
        };
        await db.scoopPacks.add(fresh);
        await logActivity("create", "scoopPack", `Created scoop pack "${fresh.name}"`, fresh.id);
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

  function requestDeleteOrArchivePack(pack: ScoopPack) {
    const refOrders = orders.filter((o) => o.packId === pack.id);
    if (refOrders.length > 0) {
      setConfirmState({
        title: "Archive referenced pack",
        message: `"${pack.name}" is referenced by ${refOrders.length} existing order${refOrders.length === 1 ? "" : "s"}. It will be archived instead of deleted to preserve order history.`,
        confirmLabel: "Archive pack",
        onConfirm: async () => {
          await db.scoopPacks.update(pack.id, {
            isActive: false,
            isArchived: true,
            updatedAt: new Date().toISOString(),
          });
          setConfirmState(null);
          await refresh();
          showNotice(`"${pack.name}" archived safely.`);
        },
      });
    } else {
      setConfirmState({
        title: "Delete scoop pack",
        message: `Delete "${pack.name}" permanently?`,
        confirmLabel: "Delete pack",
        danger: true,
        onConfirm: async () => {
          await db.scoopPacks.delete(pack.id);
          setConfirmState(null);
          await refresh();
          showNotice(`"${pack.name}" deleted.`);
        },
      });
    }
  }

  async function restorePack(pack: ScoopPack) {
    await db.scoopPacks.update(pack.id, {
      isArchived: false,
      isActive: true,
      updatedAt: new Date().toISOString(),
    });
    await refresh();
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

    const pack = packs.find((p) => p.id === selectedPackId);
    const effectiveTotal = pack ? pack.priceMillimes : tier.priceMillimes;
    const effectiveCards = pack ? pack.cardCount : tier.startCardCount;

    let paidMillimes = 0;
    if (intakePaymentStatus === "paid") {
      paidMillimes = effectiveTotal;
    } else if (intakePaymentStatus === "partial") {
      paidMillimes = Math.min(effectiveTotal, Math.max(0, parseTndToMillimes(intakePaidAmount)));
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
        packId: pack?.id,
        tierSnapshotName: tier.name,
        tierSnapshotCardCount: effectiveCards,
        tierSnapshotPriceMillimes: effectiveTotal,
        packSnapshotName: pack?.name,
        colorThemePreference: colorThemePref.trim() || undefined,
        skipList: skipList.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        status: "ordered",
        totalMillimes: effectiveTotal,
        paymentStatus: paidMillimes >= effectiveTotal ? "paid" : paidMillimes > 0 ? "partial" : "unpaid",
        paidAmountMillimes: paidMillimes,
        deadline: intakeDeadline || undefined,
        ...now,
      };

      const flips: ScoopCardFlip[] = [];
      for (let i = 0; i < effectiveCards; i++) {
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

      await db.transaction("rw", [db.scoopOrders, db.scoopCardFlips, db.transactions], async () => {
        await db.scoopOrders.add(newOrder);
        await db.scoopCardFlips.bulkAdd(flips);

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
            notes: intakePaymentStatus === "partial" ? "Partial payment at order intake" : "Full payment at order intake",
            ...now,
          });
        }
      });

      await logActivity("create", "scoopOrder", `Created scoop order ${orderNumber}`, orderId);

      setColorThemePref("");
      setSkipList("");
      setOrderNotes("");
      setIntakeDeadline("");
      setIntakePaidAmount("");
      setSelectedPackId("");
      setActiveScoopOrder(newOrder);
      setCardFlips(flips);
      setCardAllocations([]);
      setSubTab("fulfillment");
      await refresh();
      showNotice(`Order ${orderNumber} created with ${effectiveCards} cards.`);
    } catch (err) {
      console.error(err);
      setError("Could not create scoop order.");
    } finally {
      setSaving(false);
    }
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
    const nextStatus: ScoopOrder["paymentStatus"] = newPaid >= paymentOrder.totalMillimes ? "paid" : "partial";

    await db.transaction("rw", [db.scoopOrders, db.transactions], async () => {
      await db.scoopOrders.update(paymentOrder.id, {
        paidAmountMillimes: newPaid,
        paymentStatus: nextStatus,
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

    await logActivity("payment", "scoopOrder", `Recorded ${formatTnd(amt)} for ${paymentOrder.orderNumber}`, paymentOrder.id);
    setPaymentOrder(null);
    setPaymentAmount("");
    await refresh();
    showNotice("Payment recorded and added to Finances.");
  }

  async function loadScoopSession(order: ScoopOrder) {
    setActiveScoopOrder(order);
    const [flips, allocs] = await Promise.all([
      db.scoopCardFlips.where("scoopOrderId").equals(order.id).toArray(),
      db.scoopCardAllocations.toArray(),
    ]);
    flips.sort((a, b) => a.cardIndex - b.cardIndex);
    setCardFlips(flips);
    const flipIds = new Set(flips.map((f) => f.id));
    setCardAllocations(allocs.filter((a) => flipIds.has(a.scoopCardFlipId)));
    setSubTab("fulfillment");
  }

  async function allocateItemToFlip(
    flipId: string,
    finishedStockId: string,
    allocationType: ScoopCardAllocation["allocationType"]
  ) {
    try {
      const now = createTimestamps();
      const stockItem = finishedStock.find((s) => s.id === finishedStockId);
      if (!stockItem) return;

      const available = stockItem.quantityOnHand - stockItem.quantityReserved;
      if (available <= 0) {
        setError("Selected finished stock item is out of available inventory.");
        return;
      }

      await db.transaction("rw", [db.finishedStock, db.stockMovements, db.scoopCardAllocations, db.scoopOrders], async () => {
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
          notes: `Reserved for scoop order ${activeScoopOrder?.orderNumber}`,
          ...now,
        });

        if (activeScoopOrder && activeScoopOrder.status === "ordered") {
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
      showNotice("Finished stock item allocated.");
    } catch (err) {
      console.error(err);
      setError("Could not allocate item.");
    }
  }

  function requestCompleteOrder(orderId: string, orderNumber: string) {
    setConfirmState({
      title: "Complete mystery scoop order",
      message: `Complete ${orderNumber} and finalize reserved finished stock items?`,
      confirmLabel: "Complete order",
      onConfirm: async () => {
        try {
          const now = createTimestamps();
          await db.transaction("rw", [db.scoopOrders, db.finishedStock, db.stockMovements], async () => {
            const flips = await db.scoopCardFlips.where("scoopOrderId").equals(orderId).toArray();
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
                  referenceId: orderId,
                  notes: `Fulfilled for scoop order ${orderNumber}`,
                  ...now,
                });
              }
            }

            await db.scoopOrders.update(orderId, {
              status: "completed",
              updatedAt: now.updatedAt,
            });
          });

          await logActivity("complete", "scoopOrder", `Completed scoop order ${orderNumber}`, orderId);
          setConfirmState(null);
          await refresh();
          if (activeScoopOrder?.id === orderId) {
            const updated = await db.scoopOrders.get(orderId);
            if (updated) setActiveScoopOrder(updated);
          }
          showNotice(`${orderNumber} completed and stock fulfilled.`);
        } catch (err) {
          console.error(err);
          setConfirmState(null);
          setError("Could not complete order.");
        }
      },
    });
  }

  const visibleTiers = tiers.filter((t) => (showArchivedTiers ? Boolean(t.isArchived) : !t.isArchived));
  const visiblePacks = packs.filter((p) => (showArchivedPacks ? Boolean(p.isArchived) : !p.isArchived));
  const activeTiersForSelect = tiers.filter((t) => t.isActive && !t.isArchived);
  const activePacksForSelect = packs.filter((p) => p.isActive && !p.isArchived);
  const selectedTier = tiers.find((t) => t.id === selectedTierId);
  const selectedPack = packs.find((p) => p.id === selectedPackId);

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / MYSTERY SCOOPS</span>
          <h1>Mystery crochet scoops</h1>
          <p>Manage scoop tiers, reusable scoop packs, customer orders, payments, and card flipping.</p>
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
            <Plus size={17} /> New scoop order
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

      {notice && (
        <div className="inline-success">
          <Check size={16} /> {notice}
        </div>
      )}

      <div className="yarn-tabs">
        <button className={subTab === "tiers" ? "active" : ""} onClick={() => setSubTab("tiers")} type="button">
          <Layers size={16} /> Scoop Tiers ({tiers.filter((t) => !t.isArchived).length})
        </button>
        <button className={subTab === "packs" ? "active" : ""} onClick={() => setSubTab("packs")} type="button">
          <PackageCheck size={16} /> Scoop Packs ({packs.filter((p) => !p.isArchived).length})
        </button>
        <button className={subTab === "orders" ? "active" : ""} onClick={() => setSubTab("orders")} type="button">
          <ShoppingBag size={16} /> Scoop Orders ({orders.length})
        </button>
        <button className={subTab === "intake" ? "active" : ""} onClick={() => setSubTab("intake")} type="button">
          <Sparkles size={16} /> New Scoop Intake
        </button>
        {activeScoopOrder && (
          <button className={subTab === "fulfillment" ? "active" : ""} onClick={() => setSubTab("fulfillment")} type="button">
            <CheckCircle2 size={16} /> Card Flipping
          </button>
        )}
      </div>

      {/* TIERS TAB */}
      {subTab === "tiers" && (
        <>
          <div className="yarn-section-heading">
            <div>
              <h2>Configurable scoop tiers</h2>
              <p>Editing a tier price never alters historical orders — original confirmed prices are preserved.</p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                className="yarn-button yarn-button-secondary"
                onClick={() => setShowArchivedTiers((v) => !v)}
                type="button"
              >
                {showArchivedTiers ? "Active tiers" : "Archived tiers"}
              </button>
              <button className="yarn-button yarn-button-primary" onClick={openNewTierModal} type="button">
                <Plus size={16} /> Add tier
              </button>
            </div>
          </div>

          {visibleTiers.length === 0 ? (
            <div className="yarn-empty">
              <Layers size={28} />
              <h3>{showArchivedTiers ? "No archived tiers" : "No scoop tiers yet"}</h3>
              <p>{showArchivedTiers ? "Archived tiers will appear here." : "Create your first scoop tier to begin."}</p>
            </div>
          ) : (
            <div className="yarn-list">
              {visibleTiers.map((tier) => {
                const refOrders = orders.filter((o) => o.tierId === tier.id);
                return (
                  <article className="yarn-row" key={tier.id}>
                    <div className="yarn-swatch" aria-hidden="true">
                      <Sparkles size={18} style={{ margin: "10px" }} />
                    </div>
                    <div className="yarn-row-main">
                      <strong>
                        {tier.name} Tier{" "}
                        {!tier.isActive && !tier.isArchived && <span className="status-tag muted">Inactive</span>}
                        {tier.isArchived && <span className="status-tag muted">Archived</span>}
                      </strong>
                      <p>{tier.description ?? `${tier.startCardCount} starting cards`}</p>
                      <small>
                        Starting cards: {tier.startCardCount}
                        {tier.theme ? ` · Theme: ${tier.theme}` : ""}
                        {` · Referenced by ${refOrders.length} order${refOrders.length === 1 ? "" : "s"}`}
                      </small>
                    </div>
                    <div className="yarn-row-stock">
                      <strong>{formatTnd(tier.priceMillimes)}</strong>
                      <small>Current price</small>
                    </div>
                    <div className="yarn-row-actions">
                      {refOrders.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setViewOrdersFor({ label: `${tier.name} Tier`, orders: refOrders })}
                        >
                          <Eye size={13} /> Orders ({refOrders.length})
                        </button>
                      )}
                      {!tier.isArchived ? (
                        <>
                          <button type="button" onClick={() => openEditTierModal(tier)}>
                            <Edit3 size={13} /> Edit
                          </button>
                          <button type="button" onClick={() => void toggleTierActive(tier)}>
                            {tier.isActive ? "Deactivate" : "Activate"}
                          </button>
                          <button type="button" onClick={() => requestDeleteOrArchiveTier(tier)}>
                            {refOrders.length > 0 ? <Archive size={13} /> : <Trash2 size={13} />}{" "}
                            {refOrders.length > 0 ? "Archive" : "Delete"}
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => void restoreTier(tier)}>
                          <RotateCcw size={13} /> Restore
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* PACKS TAB */}
      {subTab === "packs" && (
        <>
          <div className="yarn-section-heading">
            <div>
              <h2>Mystery scoop packs</h2>
              <p>Create themed or limited-edition scoop packs linked to tiers for quick order intake.</p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                className="yarn-button yarn-button-secondary"
                onClick={() => setShowArchivedPacks((v) => !v)}
                type="button"
              >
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
              <h3>{showArchivedPacks ? "No archived packs" : "No mystery scoop packs yet"}</h3>
              <p>Create reusable themed packs like Pastel Bunny Scoop, Berry Cozy Edition, or Seasonal Drops.</p>
              {!showArchivedPacks && (
                <button className="yarn-button yarn-button-primary" onClick={openNewPackModal} type="button">
                  <Plus size={15} /> Create first pack
                </button>
              )}
            </div>
          ) : (
            <div className="yarn-list">
              {visiblePacks.map((pack) => {
                const refOrders = orders.filter((o) => o.packId === pack.id);
                const linkedTier = tiers.find((t) => t.id === pack.tierId);
                return (
                  <article className="yarn-row" key={pack.id}>
                    <div className="yarn-swatch" aria-hidden="true">
                      <PackageCheck size={18} style={{ margin: "10px" }} />
                    </div>
                    <div className="yarn-row-main">
                      <strong>
                        {pack.name}{" "}
                        {!pack.isActive && !pack.isArchived && <span className="status-tag muted">Inactive</span>}
                        {pack.isArchived && <span className="status-tag muted">Archived</span>}
                      </strong>
                      <p>{pack.description ?? `${pack.cardCount} cards`}</p>
                      <small>
                        {pack.cardCount} cards
                        {linkedTier ? ` · Base tier: ${linkedTier.name}` : ""}
                        {pack.theme ? ` · Theme: ${pack.theme}` : ""}
                        {` · ${refOrders.length} order${refOrders.length === 1 ? "" : "s"}`}
                      </small>
                    </div>
                    <div className="yarn-row-stock">
                      <strong>{formatTnd(pack.priceMillimes)}</strong>
                      <small>Pack price</small>
                    </div>
                    <div className="yarn-row-actions">
                      {refOrders.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setViewOrdersFor({ label: pack.name, orders: refOrders })}
                        >
                          <Eye size={13} /> Orders ({refOrders.length})
                        </button>
                      )}
                      {!pack.isArchived ? (
                        <>
                          <button type="button" onClick={() => openEditPackModal(pack)}>
                            <Edit3 size={13} /> Edit
                          </button>
                          <button type="button" onClick={() => requestDeleteOrArchivePack(pack)}>
                            {refOrders.length > 0 ? <Archive size={13} /> : <Trash2 size={13} />}{" "}
                            {refOrders.length > 0 ? "Archive" : "Delete"}
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => void restorePack(pack)}>
                          <RotateCcw size={13} /> Restore
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ORDERS TAB */}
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
              const tierLabel = ord.tierSnapshotName ?? tiers.find((t) => t.id === ord.tierId)?.name ?? "Custom";
              const payStatus = ord.paymentStatus ?? "paid";
              const paidAmt = ord.paidAmountMillimes ?? (payStatus === "paid" ? ord.totalMillimes : 0);
              const remaining = Math.max(0, ord.totalMillimes - paidAmt);

              return (
                <article className="yarn-row" key={ord.id}>
                  <div className="yarn-swatch" aria-hidden="true">
                    <ShoppingBag size={18} style={{ margin: "10px" }} />
                  </div>
                  <div className="yarn-row-main">
                    <strong>
                      {ord.orderNumber} — {cust ? cust.name : "Walk-in Customer"}
                    </strong>
                    <p>
                      Tier: {tierLabel}
                      {ord.packSnapshotName ? ` · Pack: ${ord.packSnapshotName}` : ""}
                      {ord.colorThemePreference ? ` · Theme: ${ord.colorThemePreference}` : ""}
                      {ord.skipList ? ` · Skip: ${ord.skipList}` : ""}
                    </p>
                    <small>
                      Created: {new Date(ord.createdAt).toLocaleDateString()}
                      {ord.deadline ? ` · Due: ${ord.deadline}` : ""}
                      {` · Status: ${ord.status.toUpperCase()} · Payment: ${payStatus.toUpperCase()}`}
                      {payStatus !== "paid" ? ` (${formatTnd(remaining)} remaining)` : ""}
                    </small>
                  </div>
                  <div className="yarn-row-stock">
                    <strong>{formatTnd(ord.totalMillimes)}</strong>
                    <small>{payStatus === "paid" ? "Paid" : `${formatTnd(paidAmt)} paid`}</small>
                  </div>
                  <div className="yarn-row-actions">
                    <button type="button" onClick={() => void loadScoopSession(ord)}>
                      Open Session
                    </button>
                    {payStatus !== "paid" && ord.status !== "cancelled" && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentOrder(ord);
                          setPaymentAmount(String(remaining / 1000));
                        }}
                      >
                        <CreditCard size={13} /> Record payment
                      </button>
                    )}
                    {ord.status !== "completed" && ord.status !== "cancelled" && (
                      <button type="button" onClick={() => requestCompleteOrder(ord.id, ord.orderNumber)}>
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

      {/* INTAKE TAB */}
      {subTab === "intake" && (
        <form className="yarn-modal" onSubmit={handleCreateScoopOrder} style={{ maxWidth: 680, margin: "0 auto", background: "var(--white)", border: "1px solid var(--line)" }}>
          <div className="yarn-modal-heading">
            <div>
              <span className="yarn-eyebrow">NEW MYSTERY SCOOP ORDER</span>
              <h2>Configure customer scoop intake</h2>
            </div>
          </div>

          <label>
            Customer *
            <select value={selectedCustomerId} onChange={(e) => setSelectedCustomerId(e.target.value)} required>
              {customers.length === 0 && <option value="">Add a customer first in Orders & customers</option>}
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ""}
                </option>
              ))}
            </select>
          </label>

          <div className="yarn-form-grid">
            <label>
              Scoop Tier *
              <select value={selectedTierId} onChange={(e) => setSelectedTierId(e.target.value)} required>
                {activeTiersForSelect.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.startCardCount} cards) — {formatTnd(t.priceMillimes)}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Optional Scoop Pack
              <select value={selectedPackId} onChange={(e) => setSelectedPackId(e.target.value)}>
                <option value="">None (use tier defaults)</option>
                {activePacksForSelect.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.cardCount} cards) — {formatTnd(p.priceMillimes)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {(selectedPack || selectedTier) && (
            <p className="yarn-selected-hint">
              Confirmed snapshot: {selectedPack ? selectedPack.cardCount : selectedTier?.startCardCount} starting cards at{" "}
              {formatTnd(selectedPack ? selectedPack.priceMillimes : selectedTier?.priceMillimes)}.
            </p>
          )}

          <div className="yarn-form-grid">
            <label>
              Payment Status
              <select
                value={intakePaymentStatus}
                onChange={(e) => setIntakePaymentStatus(e.target.value as "paid" | "partial" | "unpaid")}
              >
                <option value="unpaid">Unpaid</option>
                <option value="partial">Partial deposit</option>
                <option value="paid">Paid in full</option>
              </select>
            </label>

            <label>
              Deadline (optional)
              <input type="date" value={intakeDeadline} onChange={(e) => setIntakeDeadline(e.target.value)} />
            </label>
          </div>

          {intakePaymentStatus === "partial" && (
            <label>
              Deposit Paid (TND)
              <input
                type="number"
                min="0"
                step="0.5"
                value={intakePaidAmount}
                onChange={(e) => setIntakePaidAmount(e.target.value)}
                placeholder="e.g. 20"
                required
              />
            </label>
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
            <button className="yarn-button yarn-button-primary" disabled={saving || customers.length === 0 || activeTiersForSelect.length === 0} type="submit">
              {saving ? "Creating..." : "Create Scoop Order & Shuffle Deck"}
            </button>
          </div>
        </form>
      )}

      {/* FULFILLMENT TAB */}
      {subTab === "fulfillment" && activeScoopOrder && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="panel" style={{ padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
              <div>
                <h3 style={{ margin: 0 }}>Scoop Session: {activeScoopOrder.orderNumber}</h3>
                <p style={{ margin: "6px 0 0", color: "var(--muted)", fontSize: 13 }}>
                  Standard = 1 item · Purple Lucky = +1 bonus free item · Gold = upgraded treasure.
                </p>
              </div>
              {activeScoopOrder.status !== "completed" && (
                <button
                  type="button"
                  className="yarn-button yarn-button-primary"
                  onClick={() => requestCompleteOrder(activeScoopOrder.id, activeScoopOrder.orderNumber)}
                >
                  <CheckCircle2 size={16} /> Complete & fulfill
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: 18, marginTop: 12, fontSize: 13, flexWrap: "wrap" }}>
              <span>Status: <strong>{activeScoopOrder.status}</strong></span>
              <span>Cards: <strong>{cardFlips.length}</strong></span>
              <span>Allocated items: <strong>{cardAllocations.length}</strong></span>
              <span>Total: <strong>{formatTnd(activeScoopOrder.totalMillimes)}</strong></span>
            </div>
          </div>

          <div className="yarn-list">
            {cardFlips.map((flip, idx) => {
              const allocs = cardAllocations.filter((a) => a.scoopCardFlipId === flip.id);
              return (
                <div className="yarn-row" key={flip.id} style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
                  <div
                    className="yarn-swatch"
                    style={{
                      display: "grid",
                      placeItems: "center",
                      background:
                        flip.cardType === "gold"
                          ? "#fef3c7"
                          : flip.cardType === "purple"
                          ? "#f3e8ff"
                          : "var(--purple-soft)",
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 12, color: "#49345e" }}>#{idx + 1}</span>
                  </div>
                  <div className="yarn-row-main">
                    <strong>
                      Card Type: <span style={{ textTransform: "uppercase" }}>{flip.cardType}</span>{" "}
                      {flip.isUpgraded ? "★ UPGRADED" : ""}
                    </strong>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                      {allocs.length === 0 ? (
                        <small style={{ color: "var(--muted)" }}>No item assigned yet.</small>
                      ) : (
                        allocs.map((al) => {
                          const stockItem = finishedStock.find((s) => s.id === al.finishedStockId);
                          const prod = products.find((p) => p.id === stockItem?.productId);
                          return (
                            <span
                              key={al.id}
                              style={{
                                background: "var(--purple-soft)",
                                color: "var(--plum)",
                                padding: "3px 8px",
                                borderRadius: 6,
                                fontSize: 11,
                                fontWeight: 600,
                              }}
                            >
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

      {/* Allocation Modal */}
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
              {finishedStock.length === 0 && (
                <div className="yarn-empty" style={{ minHeight: 110 }}>No finished stock available yet.</div>
              )}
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
                        onClick={() =>
                          void allocateItemToFlip(
                            selectedFlipForAllocation.id,
                            stock.id,
                            selectedFlipForAllocation.cardType === "gold" ? "upgrade" : "primary"
                          )
                        }
                      >
                        {selectedFlipForAllocation.cardType === "gold" ? "Select Upgrade" : "Select Primary"}
                      </button>
                      {selectedFlipForAllocation.cardType === "purple" && (
                        <button
                          type="button"
                          disabled={available <= 0}
                          onClick={() => void allocateItemToFlip(selectedFlipForAllocation.id, stock.id, "bonus")}
                        >
                          Add Bonus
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

      {/* Tier Modal */}
      {showTierModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowTierModal(false)}>
          <form className="yarn-modal" onSubmit={handleSaveTier} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">SCOOP TIERS</span>
                <h2>{editingTier ? "Edit scoop tier" : "Create new scoop tier"}</h2>
              </div>
              <button type="button" onClick={() => setShowTierModal(false)}><X size={19} /></button>
            </div>

            <label>
              Tier Name *
              <input value={tierName} onChange={(e) => setTierName(e.target.value)} placeholder="e.g. Mini, Medium, Large, VIP" required />
            </label>
            <label>
              Description
              <input value={tierDescription} onChange={(e) => setTierDescription(e.target.value)} placeholder="e.g. 18 starting cards with lucky bonuses" />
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
            <label>
              Suggested Theme / Notes
              <input value={tierTheme} onChange={(e) => setTierTheme(e.target.value)} placeholder="e.g. Pastel & lavender favorites" />
            </label>
            <label className="atelier-checkbox">
              <input type="checkbox" checked={tierActive} onChange={(e) => setTierActive(e.target.checked)} />
              Active (available for new orders)
            </label>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowTierModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">
                {saving ? "Saving..." : editingTier ? "Save changes" : "Save tier"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pack Modal */}
      {showPackModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowPackModal(false)}>
          <form className="yarn-modal" onSubmit={handleSavePack} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">SCOOP PACKS</span>
                <h2>{editingPack ? "Edit scoop pack" : "Create mystery scoop pack"}</h2>
              </div>
              <button type="button" onClick={() => setShowPackModal(false)}><X size={19} /></button>
            </div>

            <label>
              Pack Name *
              <input value={packName} onChange={(e) => setPackName(e.target.value)} placeholder="e.g. Strawberry Bunny Scoop" required />
            </label>
            <label>
              Description
              <input value={packDescription} onChange={(e) => setPackDescription(e.target.value)} placeholder="Short customer-facing summary" />
            </label>
            <div className="yarn-form-grid">
              <label>
                Linked Tier (optional)
                <select value={packTierId} onChange={(e) => setPackTierId(e.target.value)}>
                  <option value="">Standalone pack</option>
                  {tiers.filter((t) => !t.isArchived).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </label>
              <label>
                Color Theme
                <input value={packTheme} onChange={(e) => setPackTheme(e.target.value)} placeholder="e.g. Pink & cream" />
              </label>
            </div>
            <div className="yarn-form-grid">
              <label>
                Card Count *
                <input type="number" min="1" value={packCardCount} onChange={(e) => setPackCardCount(e.target.value)} required />
              </label>
              <label>
                Pack Price (TND) *
                <input type="number" min="0" step="0.5" value={packPrice} onChange={(e) => setPackPrice(e.target.value)} required />
              </label>
            </div>
            <label>
              Included Items / Notes
              <textarea value={packIncludedNotes} onChange={(e) => setPackIncludedNotes(e.target.value)} rows={2} placeholder="Special goodies, sticker extras, wrapping notes..." />
            </label>
            <label className="atelier-checkbox">
              <input type="checkbox" checked={packActive} onChange={(e) => setPackActive(e.target.checked)} />
              Active (available for new orders)
            </label>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowPackModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">
                {saving ? "Saving..." : editingPack ? "Save pack" : "Create pack"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Orders referencing tier/pack */}
      {viewOrdersFor && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setViewOrdersFor(null)}>
          <div className="yarn-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">REFERENCED ORDERS</span>
                <h2>Orders using {viewOrdersFor.label}</h2>
              </div>
              <button type="button" onClick={() => setViewOrdersFor(null)}><X size={19} /></button>
            </div>
            <div className="yarn-list" style={{ maxHeight: 320, overflowY: "auto" }}>
              {viewOrdersFor.orders.map((ord) => {
                const cust = customers.find((c) => c.id === ord.customerId);
                return (
                  <div className="yarn-row" key={ord.id} style={{ padding: 11 }}>
                    <div className="yarn-row-main">
                      <strong>{ord.orderNumber} — {cust?.name ?? "Customer"}</strong>
                      <small>{new Date(ord.createdAt).toLocaleDateString()} · Confirmed: {formatTnd(ord.totalMillimes)} · {ord.status}</small>
                    </div>
                    <div className="yarn-row-actions">
                      <button
                        type="button"
                        onClick={() => {
                          setViewOrdersFor(null);
                          void loadScoopSession(ord);
                        }}
                      >
                        Open
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {paymentOrder && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setPaymentOrder(null)}>
          <form className="yarn-modal" onSubmit={handleRecordPayment} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">RECORD PAYMENT</span>
                <h2>{paymentOrder.orderNumber}</h2>
              </div>
              <button type="button" onClick={() => setPaymentOrder(null)}><X size={19} /></button>
            </div>
            <p className="yarn-selected-hint">
              Remaining balance: {formatTnd(Math.max(0, paymentOrder.totalMillimes - (paymentOrder.paidAmountMillimes ?? 0)))}
            </p>
            <div className="yarn-form-grid">
              <label>
                Amount (TND) *
                <input type="number" min="0.1" step="0.5" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} required />
              </label>
              <label>
                Method
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="D17">D17</option>
                  <option value="Other">Other</option>
                </select>
              </label>
            </div>
            <div className="yarn-modal-actions">
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setPaymentOrder(null)}>Cancel</button>
              <button type="submit" className="yarn-button yarn-button-primary">Record payment</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ""}
        message={confirmState?.message ?? ""}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        onConfirm={() => void confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />
    </section>
  );
}
