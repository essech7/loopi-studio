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

export type EligibilityInput = {
  order: Pick<
    ScoopOrder,
    "luckyColor" | "colorThemePreference" | "preferredColors" | "preferredStyles" | "skipList"
  >;
  tier: ScoopTier;
  requestedCardCount: number;
  cards: ScoopCard[];
  products: Product[];
  finishedStock: FinishedStockItem[];
};

export type EligiblePoolItem = {
  key: string;
  card?: ScoopCard;
  product?: Product;
  title: string;
  category: string;
  rarity: ScoopCard["rarity"];
  copyCount: number;
  preferenceScore: number;
  matchedPrefs: string[];
  weightPerCopy: number;
  hasStockRecords: boolean;
  availableStock: number;
  isStockDepleted: boolean;
};

export type ExcludedPoolItem = {
  key: string;
  card?: ScoopCard;
  product?: Product;
  title: string;
  category: string;
  rarity: ScoopCard["rarity"];
  reason: string;
};

export type ScoopEligibilityReport = {
  source: "cards" | "products-fallback" | "empty";
  tierRules: {
    tierName: string;
    startCardCount: number;
    requestedCardCount: number;
    maxGoldUpgrades: number;
    isAutoGoldCap: boolean;
    eligibleCategories: string[];
    eligibleProductIds: string[];
    extraProductRules?: string;
    freebieRules?: string;
    theme?: string;
  };
  skipTokens: string[];
  prefTokens: string[];
  eligibleItems: EligiblePoolItem[];
  drawableItems: EligiblePoolItem[];
  excludedItems: ExcludedPoolItem[];
  totalDeckCopies: number;
  drawableCopies: number;
  goldEligibleCount: number;
  purpleEligibleCount: number;
  wishColorEligibleCount: number;
  warnings: string[];
};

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

function findMatchingSkipToken(text: string, skipTokens: string[]): string | null {
  if (skipTokens.length === 0) return null;
  const lower = text.toLowerCase();
  for (const token of skipTokens) {
    if (token && lower.includes(token)) return token;
  }
  return null;
}

function getPreferenceMatches(candidate: string, prefs: string[]): { score: number; matched: string[] } {
  if (prefs.length === 0) return { score: 0, matched: [] };
  const lower = candidate.toLowerCase();
  const matched: string[] = [];
  let score = 0;
  for (const p of prefs) {
    if (p && lower.includes(p)) {
      score += 3;
      if (!matched.includes(p)) matched.push(p);
    }
  }
  return { score, matched };
}

function computeMaxGoldUpgrades(tier: ScoopTier, requestedCardCount: number): { maxGold: number; isAuto: boolean } {
  if (typeof tier.maxGoldUpgrades === "number" && tier.maxGoldUpgrades >= 0) {
    return { maxGold: tier.maxGoldUpgrades, isAuto: false };
  }
  const autoCap = tier.name.toLowerCase().includes("vip")
    ? Math.max(4, Math.floor(requestedCardCount * 0.2))
    : Math.max(1, Math.floor(requestedCardCount * 0.12));
  return { maxGold: autoCap, isAuto: true };
}

/**
 * Single source of truth for evaluating card/product eligibility, tier rules,
 * skip-list exclusions, preference boosts, and live stock availability.
 * Reused directly by both the operator Prep Studio preview and generateScoopSelection().
 */
export function evaluateScoopEligibility({
  order,
  tier,
  requestedCardCount,
  cards,
  products,
  finishedStock,
}: EligibilityInput): ScoopEligibilityReport {
  const warnings: string[] = [];
  const productMap = new Map(products.map((p) => [p.id, p]));
  const stockByProductId = new Map<string, FinishedStockItem[]>();

  for (const fs of finishedStock) {
    const list = stockByProductId.get(fs.productId) ?? [];
    list.push(fs);
    stockByProductId.set(fs.productId, list);
  }

  const getProductStock = (productId?: string): { hasStockRecords: boolean; availableStock: number } => {
    if (!productId) return { hasStockRecords: false, availableStock: 0 };
    const stocks = stockByProductId.get(productId);
    if (!stocks || stocks.length === 0) return { hasStockRecords: false, availableStock: 0 };
    const availableStock = stocks.reduce((sum, fs) => sum + Math.max(0, fs.quantityOnHand - fs.quantityReserved), 0);
    return { hasStockRecords: true, availableStock };
  };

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

  const eligibleCategories = (tier.eligibleCategories ?? []).map((c) => c.trim()).filter(Boolean);
  const eligibleCatSet = new Set(eligibleCategories.map((c) => c.toLowerCase()));
  const eligibleProductIds = (tier.eligibleProductIds ?? []).filter(Boolean);
  const eligibleProdSet = new Set(eligibleProductIds);
  const { maxGold, isAuto: isAutoGoldCap } = computeMaxGoldUpgrades(tier, requestedCardCount);

  const eligibleItems: EligiblePoolItem[] = [];
  const excludedItems: ExcludedPoolItem[] = [];

  for (const card of cards) {
    const prod = card.productId ? productMap.get(card.productId) : undefined;
    const category = card.category ?? prod?.category ?? "Crochet Treasure";
    const catLower = category.toLowerCase();
    const combined = `${card.name} ${card.category ?? ""} ${prod?.name ?? ""} ${prod?.colorTheme ?? ""}`;

    if (!card.isEligible || !card.isAvailable) {
      excludedItems.push({
        key: `card-${card.id}`,
        card,
        product: prod,
        title: card.name,
        category,
        rarity: card.rarity,
        reason: !card.isEligible ? "Marked ineligible in Card Library" : "Marked unavailable in Card Library",
      });
      continue;
    }
    if (card.eligibleTierIds && card.eligibleTierIds.length > 0 && !card.eligibleTierIds.includes(tier.id)) {
      excludedItems.push({
        key: `card-${card.id}`,
        card,
        product: prod,
        title: card.name,
        category,
        rarity: card.rarity,
        reason: `Restricted to other tiers (not ${tier.name})`,
      });
      continue;
    }
    if (eligibleCatSet.size > 0 && catLower && !eligibleCatSet.has(catLower)) {
      excludedItems.push({
        key: `card-${card.id}`,
        card,
        product: prod,
        title: card.name,
        category,
        rarity: card.rarity,
        reason: `Category "${category}" excluded by ${tier.name} tier`,
      });
      continue;
    }
    if (eligibleProdSet.size > 0 && card.productId && !eligibleProdSet.has(card.productId)) {
      excludedItems.push({
        key: `card-${card.id}`,
        card,
        product: prod,
        title: card.name,
        category,
        rarity: card.rarity,
        reason: `Linked product excluded by ${tier.name} tier`,
      });
      continue;
    }
    const skipMatch = findMatchingSkipToken(combined, skipTokens);
    if (skipMatch) {
      excludedItems.push({
        key: `card-${card.id}`,
        card,
        product: prod,
        title: card.name,
        category,
        rarity: card.rarity,
        reason: `Matches skip list: "${skipMatch}"`,
      });
      continue;
    }

    const stock = getProductStock(prod?.id);
    const isStockDepleted = stock.hasStockRecords && stock.availableStock <= 0;
    const { score: preferenceScore, matched: matchedPrefs } = getPreferenceMatches(combined, prefTokens);
    const copyCount = Math.max(1, Math.min(50, Math.round(card.copyCount || 1)));

    const item: EligiblePoolItem = {
      key: `card-${card.id}`,
      card,
      product: prod,
      title: card.name,
      category,
      rarity: card.rarity,
      copyCount,
      preferenceScore,
      matchedPrefs,
      weightPerCopy: 1 + preferenceScore,
      hasStockRecords: stock.hasStockRecords,
      availableStock: stock.availableStock,
      isStockDepleted,
    };

    if (isStockDepleted) {
      excludedItems.push({
        key: item.key,
        card,
        product: prod,
        title: item.title,
        category: item.category,
        rarity: item.rarity,
        reason: "Out of available finished stock (oversell guard)",
      });
    }
    eligibleItems.push(item);
  }

  let source: ScoopEligibilityReport["source"] = "cards";

  if (eligibleItems.length === 0) {
    // Same fallback as generator: active eligible products when no Card Library cards match
    const fallbackExcluded: ExcludedPoolItem[] = [];
    for (const prod of products) {
      const category = prod.category ?? "Crochet Charm";
      const catLower = category.toLowerCase();
      const rarity: ScoopCard["rarity"] = prod.rarity ?? (prod.isGoldUpgradeEligible ? "gold" : "standard");
      const combined = `${prod.name} ${prod.category ?? ""} ${prod.colorTheme ?? ""}`;

      if (!prod.isActive || prod.scoopEligible === false) {
        fallbackExcluded.push({
          key: `prod-${prod.id}`,
          product: prod,
          title: prod.name,
          category,
          rarity,
          reason: !prod.isActive ? "Product inactive" : "Product not scoop-eligible",
        });
        continue;
      }
      if (eligibleCatSet.size > 0 && catLower && !eligibleCatSet.has(catLower)) {
        fallbackExcluded.push({
          key: `prod-${prod.id}`,
          product: prod,
          title: prod.name,
          category,
          rarity,
          reason: `Category "${category}" excluded by ${tier.name} tier`,
        });
        continue;
      }
      if (eligibleProdSet.size > 0 && !eligibleProdSet.has(prod.id)) {
        fallbackExcluded.push({
          key: `prod-${prod.id}`,
          product: prod,
          title: prod.name,
          category,
          rarity,
          reason: `Product excluded by ${tier.name} tier`,
        });
        continue;
      }
      const skipMatch = findMatchingSkipToken(combined, skipTokens);
      if (skipMatch) {
        fallbackExcluded.push({
          key: `prod-${prod.id}`,
          product: prod,
          title: prod.name,
          category,
          rarity,
          reason: `Matches skip list: "${skipMatch}"`,
        });
        continue;
      }

      const stock = getProductStock(prod.id);
      const isStockDepleted = stock.hasStockRecords && stock.availableStock <= 0;
      const { score: preferenceScore, matched: matchedPrefs } = getPreferenceMatches(combined, prefTokens);
      const item: EligiblePoolItem = {
        key: `prod-${prod.id}`,
        product: prod,
        title: prod.name,
        category,
        rarity,
        copyCount: 1,
        preferenceScore,
        matchedPrefs,
        weightPerCopy: 1 + preferenceScore,
        hasStockRecords: stock.hasStockRecords,
        availableStock: stock.availableStock,
        isStockDepleted,
      };
      if (isStockDepleted) {
        fallbackExcluded.push({
          key: item.key,
          product: prod,
          title: item.title,
          category: item.category,
          rarity: item.rarity,
          reason: "Out of available finished stock (oversell guard)",
        });
      }
      eligibleItems.push(item);
    }

    if (eligibleItems.length > 0) {
      source = "products-fallback";
      warnings.push(
        "Card Library has no eligible matching cards — drawing from active Product Catalog. Create illustrated cards in the Card Library for full deck control."
      );
      excludedItems.push(...fallbackExcluded);
    } else {
      source = "empty";
      warnings.push(
        "No eligible cards or products matched this tier and skip list. Placeholder draw slots will be created for manual selection."
      );
      if (cards.length === 0) excludedItems.push(...fallbackExcluded);
    }
  }

  const drawableItems = eligibleItems.filter((item) => !item.isStockDepleted);
  const totalDeckCopies = eligibleItems.reduce((sum, item) => sum + item.copyCount, 0);
  const drawableCopies = drawableItems.reduce((sum, item) => sum + item.copyCount, 0);
  const goldEligibleCount = drawableItems.filter((i) => i.rarity === "gold").length;
  const purpleEligibleCount = drawableItems.filter((i) => i.rarity === "purple").length;
  const wishColorEligibleCount = drawableItems.filter((i) => i.rarity === "wish-color").length;

  // Check if stock-tracked items alone are lower than requested card count (and no untracked items exist)
  const hasUntrackedDrawable = drawableItems.some((i) => !i.hasStockRecords);
  const totalTrackedStock = drawableItems
    .filter((i) => i.hasStockRecords)
    .reduce((sum, i) => sum + i.availableStock, 0);
  if (drawableItems.length > 0 && !hasUntrackedDrawable && totalTrackedStock < requestedCardCount) {
    warnings.push(
      `Only ${totalTrackedStock} stocked unit${totalTrackedStock === 1 ? "" : "s"} available across eligible items for ${requestedCardCount} requested card${requestedCardCount === 1 ? "" : "s"}. Unfilled slots will be marked for manual assignment.`
    );
  }
  if (drawableItems.length === 0 && eligibleItems.length > 0) {
    warnings.push("All eligible cards are currently out of finished stock — oversell guard will leave slots unassigned.");
  }
  if (maxGold === 0 && goldEligibleCount > 0) {
    warnings.push(`Gold cap is 0 for ${tier.name} — ${goldEligibleCount} eligible gold card(s) will not be drawn.`);
  }

  return {
    source,
    tierRules: {
      tierName: tier.name,
      startCardCount: tier.startCardCount,
      requestedCardCount,
      maxGoldUpgrades: maxGold,
      isAutoGoldCap,
      eligibleCategories,
      eligibleProductIds,
      extraProductRules: tier.extraProductRules,
      freebieRules: tier.freebieRules,
      theme: tier.theme,
    },
    skipTokens,
    prefTokens,
    eligibleItems,
    drawableItems,
    excludedItems,
    totalDeckCopies,
    drawableCopies,
    goldEligibleCount,
    purpleEligibleCount,
    wishColorEligibleCount,
    warnings,
  };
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
  const eligibility = evaluateScoopEligibility({
    order,
    tier,
    requestedCardCount,
    cards,
    products,
    finishedStock,
  });

  const warnings: string[] = [];
  if (eligibility.source !== "cards") {
    warnings.push(eligibility.warnings[0]);
  }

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

  const maxGold = eligibility.tierRules.maxGoldUpgrades;

  // Build weighted deck pool directly from shared eligibility items (respects copyCount!)
  const basePool: PoolEntry[] = [];
  for (const item of eligibility.eligibleItems) {
    const copies = item.copyCount;
    for (let i = 0; i < copies; i++) {
      basePool.push({
        card: item.card,
        product: item.product,
        title: item.title,
        category: item.category,
        rarity: item.rarity,
        lolaPoseId: item.card?.lolaPoseId ?? LOLA_POSES[(basePool.length + i) % LOLA_POSES.length].id,
        artworkMediaId: item.card?.artworkMediaId,
        frameTheme:
          item.card?.frameTheme ??
          (item.rarity === "gold"
            ? "royal-gold"
            : item.rarity === "purple"
            ? "botanical-plum"
            : item.product?.isGoldUpgradeEligible
            ? "royal-gold"
            : FRAME_CYCLE[basePool.length % FRAME_CYCLE.length]),
        costMillimes: item.product?.productionCostMillimes,
        weight: item.weightPerCopy,
      });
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
