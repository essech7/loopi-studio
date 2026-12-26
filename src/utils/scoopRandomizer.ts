import {
  createId,
  createTimestamps,
  db,
  type FinishedStockItem,
  type Product,
  type ScoopCard,
  type ScoopCardFlip,
  type ScoopOrder,
  type ScoopSelectionSnapshot,
  type ScoopSnapshotCard,
  type ScoopTier,
} from "../db/database";
import { LOLA_POSES } from "./lolaAssets";

const ROMAN_NUMERALS = [
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X",
  "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX",
  "XXI", "XXII", "XXIII", "XXIV", "XXV", "XXVI", "XXVII", "XXVIII", "XXIX", "XXX",
  "XXXI", "XXXII", "XXXIII", "XXXIV", "XXXV", "XXXVI", "XXXVII", "XXXVIII", "XXXIX", "XL",
  "XLI", "XLII", "XLIII", "XLIV", "XLV", "XLVI", "XLVII", "XLVIII", "XLIX", "L",
];

export type RandomizerInput = {
  order: ScoopOrder;
  tier: ScoopTier;
  requestedCardCount: number;
  cards: ScoopCard[];
  products: Product[];
  finishedStock: FinishedStockItem[];
  rng?: () => number;
};

export type RandomizerResult = {
  snapshotCards: ScoopSnapshotCard[];
  goldCount: number;
  purpleCount: number;
  wishColorCount: number;
  warnings: string[];
};

const FRAME_CYCLE: NonNullable<ScoopCard["frameTheme"]>[] = [
  "dusty-rose",
  "botanical-plum",
  "antique-sepia",
  "royal-gold",
];

function matchesSkipList(text: string, skipTokens: string[]): boolean {
  if (skipTokens.length === 0) return false;
  const lower = text.toLowerCase();
  return skipTokens.some((token) => token && lower.includes(token));
}

function scorePreferenceMatch(candidate: string, prefs: string[]): number {
  if (prefs.length === 0) return 0;
  const lower = candidate.toLowerCase();
  let score = 0;
  for (const p of prefs) {
    if (p && lower.includes(p)) score += 3;
  }
  return score;
}

/**
 * Pure, deterministic-if-rng-supplied randomization engine.
 * Strictly independent of any UI or card animation.
 * Respects: tier rules, starting card count, card copy weights,
 * finished stock availability (prevents overselling), skip lists,
 * customer preferences, and gold upgrade limits.
 */
export function generateScoopSelection({
  order,
  tier,
  requestedCardCount,
  cards,
  products,
  finishedStock,
  rng = Math.random,
}: RandomizerInput): RandomizerResult {
  const warnings: string[] = [];
  const productMap = new Map(products.map((p) => [p.id, p]));

  // Live available stock map (never oversells)
  const availByStockId = new Map<string, number>();
  const stockByProductId = new Map<string, FinishedStockItem[]>();
  for (const fs of finishedStock) {
    const avail = Math.max(0, fs.quantityOnHand - fs.quantityReserved);
    availByStockId.set(fs.id, avail);
    const list = stockByProductId.get(fs.productId) ?? [];
    list.push(fs);
    stockByProductId.set(fs.productId, list);
  }

  const skipTokens = (order.skipList ?? "")
    .split(/[,;\n]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const prefTokens = [
    order.luckyColor ?? "",
    order.colorThemePreference ?? "",
    ...(order.preferredColors ?? []),
    ...(order.preferredStyles ?? []),
  ]
    .join(",")
    .split(/[,;\n]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const eligibleCatSet = new Set(
    (tier.eligibleCategories ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean)
  );
  const eligibleProdSet = new Set((tier.eligibleProductIds ?? []).filter(Boolean));

  const maxGold =
    typeof tier.maxGoldUpgrades === "number" && tier.maxGoldUpgrades >= 0
      ? tier.maxGoldUpgrades
      : tier.name.toLowerCase().includes("vip")
      ? Math.max(4, Math.floor(requestedCardCount * 0.2))
      : Math.max(1, Math.floor(requestedCardCount * 0.12));

  // Build weighted deck pool from Card Library (respects copyCount!)
  type PoolEntry = {
    card?: ScoopCard;
    product?: Product;
    title: string;
    category: string;
    rarity: ScoopCard["rarity"];
    lolaPoseId: string;
    artworkMediaId?: string;
    frameTheme: NonNullable<ScoopCard["frameTheme"]>;
    costMillimes?: number;
    weight: number;
  };

  const eligibleCards = cards.filter((c) => {
    if (!c.isEligible || !c.isAvailable) return false;
    if (c.eligibleTierIds && c.eligibleTierIds.length > 0 && !c.eligibleTierIds.includes(tier.id)) {
      return false;
    }
    const prod = c.productId ? productMap.get(c.productId) : undefined;
    const cat = (c.category ?? prod?.category ?? "").toLowerCase();
    if (eligibleCatSet.size > 0 && cat && !eligibleCatSet.has(cat)) return false;
    if (eligibleProdSet.size > 0 && c.productId && !eligibleProdSet.has(c.productId)) return false;
    const combined = `${c.name} ${c.category ?? ""} ${prod?.name ?? ""} ${prod?.colorTheme ?? ""}`;
    if (matchesSkipList(combined, skipTokens)) return false;
    return true;
  });

  const basePool: PoolEntry[] = [];

  for (const card of eligibleCards) {
    const prod = card.productId ? productMap.get(card.productId) : undefined;
    const copies = Math.max(1, Math.min(50, Math.round(card.copyCount || 1)));
    const combined = `${card.name} ${card.category ?? ""} ${prod?.name ?? ""} ${prod?.colorTheme ?? ""}`;
    const prefBoost = scorePreferenceMatch(combined, prefTokens);
    for (let i = 0; i < copies; i++) {
      basePool.push({
        card,
        product: prod,
        title: card.name,
        category: card.category ?? prod?.category ?? "Crochet Treasure",
        rarity: card.rarity,
        lolaPoseId: card.lolaPoseId ?? LOLA_POSES[(basePool.length + i) % LOLA_POSES.length].id,
        artworkMediaId: card.artworkMediaId,
        frameTheme:
          card.frameTheme ??
          (card.rarity === "gold"
            ? "royal-gold"
            : card.rarity === "purple"
            ? "botanical-plum"
            : FRAME_CYCLE[basePool.length % FRAME_CYCLE.length]),
        costMillimes: prod?.productionCostMillimes,
        weight: 1 + prefBoost,
      });
    }
  }

  // Fallback to active eligible products if Card Library is empty
  if (basePool.length === 0) {
    const fallbackProducts = products.filter((p) => {
      if (!p.isActive || p.scoopEligible === false) return false;
      const cat = (p.category ?? "").toLowerCase();
      if (eligibleCatSet.size > 0 && cat && !eligibleCatSet.has(cat)) return false;
      if (eligibleProdSet.size > 0 && !eligibleProdSet.has(p.id)) return false;
      const combined = `${p.name} ${p.category ?? ""} ${p.colorTheme ?? ""}`;
      if (matchesSkipList(combined, skipTokens)) return false;
      return true;
    });

    if (fallbackProducts.length === 0) {
      warnings.push("No eligible cards or products matched this tier and skip list. Placeholder draw slots were created for manual selection.");
    } else {
      warnings.push("Card Library is empty — drawing from active Product Catalog. Create illustrated cards in the Card Library for full deck control.");
      for (const prod of fallbackProducts) {
        const combined = `${prod.name} ${prod.category ?? ""} ${prod.colorTheme ?? ""}`;
        const prefBoost = scorePreferenceMatch(combined, prefTokens);
        basePool.push({
          product: prod,
          title: prod.name,
          category: prod.category ?? "Crochet Charm",
          rarity: prod.rarity ?? (prod.isGoldUpgradeEligible ? "gold" : "standard"),
          lolaPoseId: LOLA_POSES[basePool.length % LOLA_POSES.length].id,
          frameTheme: prod.isGoldUpgradeEligible ? "royal-gold" : FRAME_CYCLE[basePool.length % FRAME_CYCLE.length],
          costMillimes: prod.productionCostMillimes,
          weight: 1 + prefBoost,
        });
      }
    }
  }

  function pickAvailableStockForProduct(productId?: string): FinishedStockItem | undefined {
    if (!productId) return undefined;
    const candidates = stockByProductId.get(productId) ?? [];
    return candidates.find((fs) => (availByStockId.get(fs.id) ?? 0) > 0);
  }

  function pickWeighted(pool: PoolEntry[]): PoolEntry | null {
    if (pool.length === 0) return null;
    const totalWeight = pool.reduce((sum, entry) => sum + entry.weight, 0);
    let target = rng() * totalWeight;
    for (const entry of pool) {
      target -= entry.weight;
      if (target <= 0) return entry;
    }
    return pool[pool.length - 1];
  }

  const snapshotCards: ScoopSnapshotCard[] = [];
  let goldCount = 0;
  let purpleCount = 0;
  let wishColorCount = 0;
  let outOfStockSkipped = 0;

  for (let i = 0; i < requestedCardCount; i++) {
    // Filter pool dynamically respecting maxGold and live finished stock when a product is linked
    const validCandidates = basePool.filter((entry) => {
      if (entry.rarity === "gold" && goldCount >= maxGold) return false;
      if (entry.product) {
        const prodStocks = stockByProductId.get(entry.product.id);
        // Only enforce stock cap when stock records exist for that product
        if (prodStocks && prodStocks.length > 0 && !pickAvailableStockForProduct(entry.product.id)) {
          return false;
        }
      }
      return true;
    });

    const chosen = pickWeighted(validCandidates);

    if (!chosen) {
      outOfStockSkipped += 1;
      const fallbackPose = LOLA_POSES[i % LOLA_POSES.length];
      snapshotCards.push({
        cardIndex: i,
        cardType: "standard",
        isUpgraded: false,
        cardTitle: `Mystery Slot ${ROMAN_NUMERALS[i] ?? i + 1}`,
        category: "Assign Product",
        lolaPoseId: fallbackPose.id,
        frameTheme: FRAME_CYCLE[i % FRAME_CYCLE.length],
        productName: "Unassigned (low stock)",
        allocationReason: "Manual selection needed — insufficient available stock",
      });
      continue;
    }

    const stockItem = pickAvailableStockForProduct(chosen.product?.id);
    if (stockItem) {
      availByStockId.set(stockItem.id, Math.max(0, (availByStockId.get(stockItem.id) ?? 1) - 1));
    }

    const rarity = chosen.rarity;
    if (rarity === "gold") goldCount += 1;
    else if (rarity === "purple") purpleCount += 1;
    else if (rarity === "wish-color") wishColorCount += 1;

    const bonusLabel =
      rarity === "gold"
        ? "Gold Upgrade"
        : rarity === "purple"
        ? "Lucky +1 Bonus"
        : rarity === "wish-color"
        ? "Wish Color"
        : undefined;

    snapshotCards.push({
      cardIndex: i,
      cardType: rarity,
      isUpgraded: rarity === "gold",
      scoopCardId: chosen.card?.id,
      cardTitle: chosen.title,
      category: chosen.category,
      lolaPoseId: chosen.lolaPoseId,
      artworkMediaId: chosen.artworkMediaId,
      frameTheme: chosen.frameTheme,
      productId: chosen.product?.id,
      productName: chosen.product?.name ?? chosen.title,
      finishedStockId: stockItem?.id,
      allocationReason: bonusLabel ?? "Standard draw",
      bonusLabel,
      costMillimes: chosen.costMillimes,
    });
  }

  if (outOfStockSkipped > 0) {
    warnings.push(
      `${outOfStockSkipped} slot${outOfStockSkipped === 1 ? "" : "s"} had no available stocked items and were marked for manual assignment to prevent overselling.`
    );
  }

  return {
    snapshotCards,
    goldCount,
    purpleCount,
    wishColorCount,
    warnings,
  };
}

/**
 * Generates, audits, and persists a new selection snapshot BEFORE any animation plays.
 * If an active unlocked snapshot already exists, it is archived as history (replacedBySnapshotId).
 * Never runs on locked orders.
 */
export async function createAndSaveScoopSnapshot(
  orderId: string,
  auditNote = "Generated reveal selection"
): Promise<{ snapshot: ScoopSelectionSnapshot; warnings: string[] }> {
  const [order, existingSnapshots, cards, products, finishedStock] = await Promise.all([
    db.scoopOrders.get(orderId),
    db.scoopSelectionSnapshots.where("scoopOrderId").equals(orderId).toArray(),
    db.scoopCards.toArray(),
    db.products.toArray(),
    db.finishedStock.toArray(),
  ]);

  if (!order) throw new Error("Mystery Scoop order not found.");
  if (order.selectionLocked) {
    throw new Error("This order's selection is locked and cannot be regenerated.");
  }

  const tier = await db.scoopTiers.get(order.tierId);
  if (!tier) throw new Error("Tier configuration not found for this order.");

  const requestedCardCount = order.tierSnapshotCardCount ?? tier.startCardCount;
  const result = generateScoopSelection({
    order,
    tier,
    requestedCardCount,
    cards,
    products,
    finishedStock,
  });

  const maxVersion = existingSnapshots.reduce((m, s) => Math.max(m, s.version), 0);
  const now = createTimestamps();
  const snapshotId = createId();

  const snapshot: ScoopSelectionSnapshot = {
    id: snapshotId,
    scoopOrderId: orderId,
    version: maxVersion + 1,
    isLocked: false,
    isActive: true,
    tierName: order.tierSnapshotName ?? tier.name,
    requestedCardCount,
    actualCardCount: result.snapshotCards.length,
    cards: result.snapshotCards,
    goldCount: result.goldCount,
    purpleCount: result.purpleCount,
    wishColorCount: result.wishColorCount,
    auditNote,
    ...now,
  };

  const flips: ScoopCardFlip[] = result.snapshotCards.map((c) => ({
    id: createId(),
    scoopOrderId: orderId,
    snapshotId,
    cardIndex: c.cardIndex,
    cardType: c.cardType,
    isUpgraded: c.isUpgraded,
    scoopCardId: c.scoopCardId,
    cardTitleSnapshot: c.cardTitle,
    cardCategorySnapshot: c.category,
    lolaPoseIdSnapshot: c.lolaPoseId,
    artworkMediaIdSnapshot: c.artworkMediaId,
    frameThemeSnapshot: c.frameTheme,
    productIdSnapshot: c.productId,
    productNameSnapshot: c.productName,
    productCostSnapshotMillimes: c.costMillimes,
    allocationReason: c.allocationReason,
    ...now,
  }));

  await db.transaction(
    "rw",
    [db.scoopSelectionSnapshots, db.scoopOrders, db.scoopCardFlips],
    async () => {
      for (const prev of existingSnapshots) {
        if (prev.isActive) {
          await db.scoopSelectionSnapshots.update(prev.id, {
            isActive: false,
            replacedBySnapshotId: snapshotId,
            updatedAt: now.updatedAt,
          });
        }
      }
      await db.scoopSelectionSnapshots.add(snapshot);
      // Keep flips synced with active snapshot
      const oldFlips = await db.scoopCardFlips.where("scoopOrderId").equals(orderId).toArray();
      if (oldFlips.length > 0) {
        await db.scoopCardFlips.bulkDelete(oldFlips.map((f) => f.id));
      }
      await db.scoopCardFlips.bulkAdd(flips);
      await db.scoopOrders.update(orderId, {
        activeSnapshotId: snapshotId,
        goldUpgradesCount: result.goldCount,
        updatedAt: now.updatedAt,
      });
    }
  );

  return { snapshot, warnings: result.warnings };
}

export async function lockScoopSnapshot(orderId: string, snapshotId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction("rw", [db.scoopOrders, db.scoopSelectionSnapshots], async () => {
    await db.scoopSelectionSnapshots.update(snapshotId, {
      isLocked: true,
      updatedAt: now,
    });
    await db.scoopOrders.update(orderId, {
      selectionLocked: true,
      activeSnapshotId: snapshotId,
      updatedAt: now,
    });
  });
}

export function computeScoopProfitability(order: ScoopOrder, snapshot?: ScoopSelectionSnapshot | null): {
  revenueMillimes: number;
  productCostMillimes: number | null;
  packagingCostMillimes: number;
  additionalCostMillimes: number;
  estimatedProfitMillimes: number | null;
  marginPercent: number | null;
  hasMissingProductCost: boolean;
} {
  const revenueMillimes = order.totalMillimes;
  const packagingCostMillimes = order.packagingCostMillimes ?? 0;
  const additionalCostMillimes = order.additionalCostMillimes ?? 0;

  let productCostMillimes: number | null = null;
  let hasMissingProductCost = false;

  if (typeof order.manualProductCostOverrideMillimes === "number") {
    productCostMillimes = order.manualProductCostOverrideMillimes;
  } else if (snapshot && snapshot.cards.length > 0) {
    let sum = 0;
    let knownAny = false;
    for (const c of snapshot.cards) {
      if (typeof c.costMillimes === "number") {
        sum += c.costMillimes;
        knownAny = true;
      } else {
        hasMissingProductCost = true;
      }
    }
    productCostMillimes = knownAny ? sum : null;
  } else {
    hasMissingProductCost = true;
  }

  if (productCostMillimes === null) {
    return {
      revenueMillimes,
      productCostMillimes: null,
      packagingCostMillimes,
      additionalCostMillimes,
      estimatedProfitMillimes: null,
      marginPercent: null,
      hasMissingProductCost: true,
    };
  }

  const totalCost = productCostMillimes + packagingCostMillimes + additionalCostMillimes;
  const estimatedProfitMillimes = revenueMillimes - totalCost;
  const marginPercent = revenueMillimes > 0 ? Math.round((estimatedProfitMillimes / revenueMillimes) * 100) : null;

  return {
    revenueMillimes,
    productCostMillimes,
    packagingCostMillimes,
    additionalCostMillimes,
    estimatedProfitMillimes,
    marginPercent,
    hasMissingProductCost,
  };
}
