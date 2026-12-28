// Pure inventory accounting helpers (Phase A.1)
// ---------------------------------------------------------------------------
// Explicit separation between PHYSICAL stock movements (which change
// `quantityOnHand`) and RESERVATION movements (which change `quantityReserved`
// only and must NEVER be summed into `quantityOnHand`).

import type {
  FinishedStockItem,
  StockMovement,
  YarnAllocation,
  YarnLot,
  YarnMovement,
  YarnSkein,
  YarnStockBatch,
} from "../db/database";

export const PHYSICAL_STOCK_MOVEMENT_TYPES: ReadonlySet<StockMovement["type"]> = new Set([
  "addition",
  "adjustment",
  "fulfillment",
  "opening-balance",
]);

export const RESERVATION_STOCK_MOVEMENT_TYPES: ReadonlySet<StockMovement["type"]> = new Set([
  "reservation",
  "release",
]);

export const PHYSICAL_YARN_MOVEMENT_TYPES: ReadonlySet<YarnMovement["type"]> = new Set([
  "purchase",
  "consumption",
  "adjustment",
  "waste",
  "legacy-migration",
  "opening-balance",
]);

export function computeFinishedStockAvailable(
  item: Pick<FinishedStockItem, "quantityOnHand" | "quantityReserved">
): number {
  return Math.max(0, item.quantityOnHand - item.quantityReserved);
}

/**
 * Sums ONLY physical movements (`addition`, `adjustment`, `fulfillment`,
 * `opening-balance`). Reservation and release entries are intentionally
 * excluded because they affect `quantityReserved`, NOT `quantityOnHand`.
 */
export function computePhysicalStockMovementTotal(
  movements: ReadonlyArray<Pick<StockMovement, "finishedStockId" | "type" | "quantityChange">>,
  finishedStockId: string
): number {
  let total = 0;
  for (const mov of movements) {
    if (mov.finishedStockId !== finishedStockId) continue;
    if (!PHYSICAL_STOCK_MOVEMENT_TYPES.has(mov.type)) continue;
    total += mov.quantityChange;
  }
  return total;
}

/**
 * Computes the signed opening-balance adjustment required so that summing
 * physical movements reconciles exactly to `item.quantityOnHand`.
 * Never counts `reservation` or `release` entries.
 */
export function computeOpeningBalanceStockDelta(
  item: Pick<FinishedStockItem, "id" | "quantityOnHand">,
  movements: ReadonlyArray<Pick<StockMovement, "finishedStockId" | "type" | "quantityChange">>
): number {
  const physicalTotal = computePhysicalStockMovementTotal(movements, item.id);
  return item.quantityOnHand - physicalTotal;
}

/**
 * Returns an idempotent `opening-balance` stock movement only when:
 *   1. No existing movement already carries the same `idempotencyKey`, AND
 *   2. `delta = quantityOnHand - physicalMovementSum !== 0`.
 * Pure planner — does not mutate existing stock or movement arrays.
 */
export function planIdempotentOpeningStockMovement(
  item: Pick<FinishedStockItem, "id" | "quantityOnHand">,
  movements: ReadonlyArray<Pick<StockMovement, "finishedStockId" | "type" | "quantityChange" | "idempotencyKey">>,
  nowIso: string,
  idFactory: () => string
): StockMovement | null {
  const idempotencyKey = `opening-fs:${item.id}`;
  if (movements.some((m) => m.idempotencyKey === idempotencyKey)) {
    return null;
  }
  const delta = computeOpeningBalanceStockDelta(item, movements);
  if (delta === 0) {
    return null;
  }
  return {
    id: idFactory(),
    finishedStockId: item.id,
    type: "opening-balance",
    quantityChange: delta,
    referenceType: "migration",
    referenceId: item.id,
    idempotencyKey,
    notes: "Idempotent opening-balance reconciliation (physical movements only)",
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * True for untouched zero-stock imported baseline rows that should not trigger
 * low-stock noise until real inventory is recorded.
 */
export function isUntouchedImportedBaselineZeroStock(
  item: Pick<FinishedStockItem, "isImportedBaseline" | "quantityOnHand" | "quantityReserved">
): boolean {
  return Boolean(item.isImportedBaseline && item.quantityOnHand === 0 && item.quantityReserved === 0);
}

export type DerivedYarnLotStock = {
  batchStock: number;
  skeinStock: number;
  legacyStock: number;
  physical: number;
  reserved: number;
  available: number;
};

export function computeYarnLotStock(
  lot: Pick<YarnLot, "id" | "legacyStockGrams" | "remainingWeightGrams">,
  batches: ReadonlyArray<Pick<YarnStockBatch, "yarnLotId" | "quantity" | "skeinWeightGrams">>,
  skeins: ReadonlyArray<Pick<YarnSkein, "yarnLotId" | "status" | "remainingWeightGrams">>,
  allocations: ReadonlyArray<Pick<YarnAllocation, "yarnLotId" | "status" | "reservedGrams" | "consumedGrams">>
): DerivedYarnLotStock {
  const batchStock = batches
    .filter((b) => b.yarnLotId === lot.id)
    .reduce((sum, b) => sum + b.quantity * b.skeinWeightGrams, 0);

  const skeinStock = skeins
    .filter((s) => s.yarnLotId === lot.id && s.status !== "archived")
    .reduce((sum, s) => sum + s.remainingWeightGrams, 0);

  const legacyStock = lot.legacyStockGrams ?? lot.remainingWeightGrams ?? 0;
  const physical = batchStock + skeinStock + legacyStock;

  const reserved = allocations
    .filter(
      (a) =>
        a.yarnLotId === lot.id &&
        (a.status === "reserved" || a.status === "partially-consumed")
    )
    .reduce((sum, a) => sum + Math.max(0, a.reservedGrams - a.consumedGrams), 0);

  return {
    batchStock,
    skeinStock,
    legacyStock,
    physical,
    reserved,
    available: Math.max(0, physical - reserved),
  };
}

export function planIdempotentOpeningYarnMovement(
  lot: Pick<YarnLot, "id" | "legacyStockGrams" | "remainingWeightGrams">,
  movements: ReadonlyArray<Pick<YarnMovement, "yarnLotId" | "type" | "idempotencyKey">>,
  nowIso: string,
  idFactory: () => string
): YarnMovement | null {
  const legacyGrams = lot.legacyStockGrams ?? lot.remainingWeightGrams ?? 0;
  if (legacyGrams <= 0) return null;

  const idempotencyKey = `opening-yarn:${lot.id}`;
  const alreadyRecorded = movements.some(
    (m) =>
      m.idempotencyKey === idempotencyKey ||
      (m.yarnLotId === lot.id && m.type === "legacy-migration")
  );
  if (alreadyRecorded) return null;

  return {
    id: idFactory(),
    yarnLotId: lot.id,
    type: "opening-balance",
    quantityGrams: legacyGrams,
    referenceType: "migration",
    referenceId: lot.id,
    idempotencyKey,
    description: "Idempotent opening-balance yarn stock reconciliation",
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
