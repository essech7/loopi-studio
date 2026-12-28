import Dexie, { type EntityTable } from "dexie";

// All records use local IDs and timestamps.
// Money is stored as integer millimes (1 TND = 1000 millimes).

export type BaseRecord = {
  id: string;
  createdAt: string;
  updatedAt: string;
};

export type SyncMetadata = {
  rowVersion?: number;
  serverSeq?: number;
  deletedAt?: string | null;
  originDevice?: string;
};

export type CustomerRelationship = "University" | "Online" | "Fave" | "Regulars" | "Other";

export type Customer = BaseRecord &
  SyncMetadata & {
    name: string;
    phone?: string;
    email?: string;
    instagram?: string;
    address?: string;
    preferredContactMethod?: string;
    relationship?: CustomerRelationship;
    legacyOrderCount?: number;
    legacyStickerCount?: number;
    aliases?: string[];
    // Strictly private admin fields: never expose in customer-facing views or recording theatre
    notes?: string;
    specialNotes?: string;
  };

export type YarnLot = BaseRecord &
  SyncMetadata & {
    brand: string;
    yarnName: string;
    color: string;
    colorCode?: string;
    weightCategory?: string;
    totalWeightGrams: number;
    remainingWeightGrams: number;
    legacyStockGrams?: number;
    isArchived?: boolean;
    purchaseCostMillimes?: number;
    supplierId?: string;
    notes?: string;
  };

export type YarnStockBatch = BaseRecord &
  SyncMetadata & {
    yarnLotId: string;
    quantity: number;
    skeinWeightGrams: number;
    purchaseDate?: string;
    supplierId?: string;
    purchaseCostMillimes?: number;
    notes?: string;
  };

export type YarnSkein = BaseRecord &
  SyncMetadata & {
    yarnLotId: string;
    sourceBatchId?: string;
    initialWeightGrams: number;
    remainingWeightGrams: number;
    status: "available" | "depleted" | "archived";
    openedAt?: string;
    notes?: string;
  };

export type YarnAllocation = BaseRecord &
  SyncMetadata & {
    yarnLotId: string;
    projectId: string;
    reservedGrams: number;
    consumedGrams: number;
    status: "reserved" | "partially-consumed" | "consumed" | "released";
    notes?: string;
  };

export type YarnMovement = BaseRecord &
  SyncMetadata & {
    yarnLotId: string;
    type:
      | "purchase"
      | "opened"
      | "reservation"
      | "release"
      | "consumption"
      | "adjustment"
      | "waste"
      | "legacy-migration"
      | "opening-balance";
    quantityGrams: number;
    quantitySkeins?: number;
    referenceType?: "project" | "batch" | "skein" | "manual" | "migration";
    referenceId?: string;
    idempotencyKey?: string;
    description: string;
    notes?: string;
  };

export type MediaAsset = BaseRecord &
  SyncMetadata & {
    ownerType: "yarn" | "project" | "product" | "order" | "pattern" | "custom-order" | "scoop-card" | "other";
    ownerId: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    blob: Blob;
    storagePath?: string;
    sha256?: string;
    uploadStatus?: "local-only" | "uploading" | "uploaded" | "failed";
    notes?: string;
  };

export type Project = BaseRecord &
  SyncMetadata & {
    name: string;
    status: "idea" | "planned" | "in-progress" | "paused" | "completed" | "archived";
    description?: string;
    startDate?: string;
    deadline?: string;
    completedAt?: string;
    notes?: string;
  };

export type Product = BaseRecord &
  SyncMetadata & {
    sku?: string;
    name: string;
    category?: string;
    description?: string;
    basePriceMillimes?: number;
    productionCostMillimes?: number;
    estimatedMinutes?: number;
    difficulty?: "beginner" | "intermediate" | "advanced";
    material?: string;
    colorTheme?: string;
    weightGrams?: number;
    isActive: boolean;
    // v6 Mystery Scoop metadata (optional for full backward compat)
    scoopEligible?: boolean;
    rarity?: "standard" | "purple" | "gold";
    isGoldUpgradeEligible?: boolean;
    imageMediaId?: string;
    // v8 collections & prototype flags (prototypes never auto-become sellable stock)
    collectionId?: string;
    isPrototype?: boolean;
    isSellable?: boolean;
  };

export type FinishedStockItem = BaseRecord &
  SyncMetadata & {
    productId: string;
    quantityOnHand: number;
    quantityReserved: number;
    quantitySold: number;
    location?: string;
    notes?: string;
    isImportedBaseline?: boolean;
  };

export type StockMovement = BaseRecord &
  SyncMetadata & {
    finishedStockId: string;
    type: "addition" | "reservation" | "release" | "fulfillment" | "adjustment" | "opening-balance";
    quantityChange: number;
    referenceType?: "order" | "scoop" | "manual" | "migration";
    referenceId?: string;
    idempotencyKey?: string;
    notes?: string;
  };

export type ScoopTier = BaseRecord &
  SyncMetadata & {
    name: string;
    description?: string;
    startCardCount: number;
    priceMillimes: number;
    isActive: boolean;
    isArchived?: boolean;
    theme?: string;
    notes?: string;
    // v6 rich configurable rules
    eligibleCategories?: string[];
    eligibleProductIds?: string[];
    allowedUpgradeTypes?: string[];
    upgradeLimit?: number;
    maxGoldUpgrades?: number;
    extraProductRules?: string;
    freebieRules?: string;
  };

export type ScoopPack = BaseRecord &
  SyncMetadata & {
    name: string;
    description?: string;
    tierId?: string;
    cardCount: number;
    priceMillimes: number;
    theme?: string;
    includedNotes?: string;
    isActive: boolean;
    isArchived?: boolean;
  };

export type ScoopOrderStatus =
  | "pending"
  | "approved"
  | "preparing"
  | "packaged"
  | "ready-for-delivery"
  | "delivered"
  | "cancelled"
  // Legacy v4/v5 values kept in union for safe typing during reads/migrations
  | "ordered"
  | "flipping"
  | "packed"
  | "shipped"
  | "completed";

export type PackagingStatus = "not-started" | "in-progress" | "packaged";
export type DeliveryStatus = "not-scheduled" | "scheduled" | "ready-for-delivery" | "out-for-delivery" | "delivered";

export type ScoopOrder = BaseRecord &
  SyncMetadata & {
    orderNumber: string;
  customerId: string;
  tierId: string;
  packId?: string;
  tierSnapshotName?: string;
  tierSnapshotCardCount?: number;
  tierSnapshotPriceMillimes?: number;
  packSnapshotName?: string;
  colorThemePreference?: string;
  skipList?: string;
  notes?: string;
  status: ScoopOrderStatus;
  totalMillimes: number;
  productSubtotalMillimes?: number;
  deliveryFeeMillimes?: number;
  discountMillimes?: number;
  paymentStatus?: "unpaid" | "partial" | "paid" | null;
  paidAmountMillimes?: number;
  deadline?: string;
  reservedLoyaltyEventId?: string;
  loyaltyDiscountPercent?: 5 | 10 | 25 | 50;
  loyaltyFreeGift?: boolean;
  giftCatalogueId?: string;
  giftCustomLabel?: string;
  giftPersonalNote?: string;
  // v6 extended workflow & profitability fields
  packagingStatus?: PackagingStatus;
  deliveryStatus?: DeliveryStatus;
  estimatedDeliveryDate?: string;
  actualDeliveryDate?: string;
  luckyColor?: string;
  preferredColors?: string[];
  preferredStyles?: string[];
  customerNotes?: string;
  adminNotes?: string;
  packagingCostMillimes?: number;
  additionalCostMillimes?: number;
  manualProductCostOverrideMillimes?: number;
  extraProductsNotes?: string;
  freebiesNotes?: string;
  goldUpgradesCount?: number;
  selectionLocked?: boolean;
  activeSnapshotId?: string;
};

export type ScoopCardRarity = "standard" | "purple" | "gold" | "wish-color";

export type ScoopCard = BaseRecord &
  SyncMetadata & {
    name: string;
    romanNumeral?: string;
    productId?: string;
    category?: string;
    rarity: ScoopCardRarity;
    lolaPoseId?: string; // References LOLA_POSES id
    artworkMediaId?: string; // Optional uploaded custom artwork in mediaAssets
    frameTheme?: "dusty-rose" | "botanical-plum" | "antique-sepia" | "royal-gold";
    adminValueMillimes?: number;
    copyCount: number; // Intentional repeated card instances in deck
    isEligible: boolean;
    isAvailable: boolean;
    notes?: string;
    eligibleTierIds?: string[];
  };

export type ScoopCardFlip = BaseRecord &
  SyncMetadata & {
    scoopOrderId: string;
    cardIndex: number;
    cardType: ScoopCardRarity;
    isUpgraded: boolean;
    // v6 links to tarot card template & snapshot
    scoopCardId?: string;
    cardTitleSnapshot?: string;
    cardCategorySnapshot?: string;
    lolaPoseIdSnapshot?: string;
    artworkMediaIdSnapshot?: string;
    frameThemeSnapshot?: ScoopCard["frameTheme"];
    productIdSnapshot?: string;
    productNameSnapshot?: string;
    productCostSnapshotMillimes?: number;
    allocationReason?: string;
    snapshotId?: string;
    flippedAt?: string;
  };

export type ScoopCardAllocation = BaseRecord &
  SyncMetadata & {
    scoopCardFlipId: string;
    finishedStockId: string;
    allocationType: "primary" | "bonus" | "upgrade";
  };

export type ScoopSnapshotCard = {
  cardIndex: number;
  cardType: ScoopCardRarity;
  isUpgraded: boolean;
  scoopCardId?: string;
  cardTitle: string;
  category: string;
  lolaPoseId: string;
  artworkMediaId?: string;
  frameTheme: NonNullable<ScoopCard["frameTheme"]>;
  productId?: string;
  productName: string;
  finishedStockId?: string;
  allocationReason: string;
  bonusLabel?: string;
  costMillimes?: number;
};

export type ScoopSelectionSnapshot = BaseRecord &
  SyncMetadata & {
    scoopOrderId: string;
    version: number;
    isLocked: boolean;
    isActive: boolean;
    tierName: string;
    requestedCardCount: number;
    actualCardCount: number;
    cards: ScoopSnapshotCard[];
    goldCount: number;
    purpleCount: number;
    wishColorCount: number;
    auditNote?: string;
    replacedBySnapshotId?: string;
  };

export type CustomOrderReviewStatus = "pending-review" | "approved" | "rejected";

export type CustomOrder = BaseRecord &
  SyncMetadata & {
    requestNumber: string;
  customerId?: string;
  customerName: string;
  contactInfo?: string;
  source: "instagram-dm" | "whatsapp" | "website" | "in-person" | "other";
  requestedProduct: string;
  description: string;
  budgetMillimes?: number;
  preferredColors?: string;
  preferredStyle?: string;
  notes?: string;
  requestedDeliveryDate?: string;
  internalNotes?: string;
  attachmentAssetIds?: string[];
  reviewStatus: CustomOrderReviewStatus;
  rejectionReason?: string;
  // Populated on approval
  quotationMillimes?: number;
  agreedTotalMillimes?: number;
  estimatedDeliveryDate?: string;
  estimatedDeliveryTime?: string;
  productionNotes?: string;
  paymentStatus?: "unpaid" | "partial" | "paid" | null;
  paidAmountMillimes?: number;
  progressStatus?: "queued" | "designing" | "in-production" | "finishing" | "ready";
  packagingStatus?: PackagingStatus;
  deliveryStatus?: DeliveryStatus;
  productSubtotalMillimes?: number;
  deliveryFeeMillimes?: number;
  discountMillimes?: number;
  reservedLoyaltyEventId?: string;
  loyaltyDiscountPercent?: 5 | 10 | 25 | 50;
  loyaltyFreeGift?: boolean;
  giftCatalogueId?: string;
  giftCustomLabel?: string;
  giftPersonalNote?: string;
};

export type OrderStatus =
  | "received"
  | "confirmed"
  | "in-production"
  | "ready"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "refunded"
  | "legacy-imported";

export type Order = BaseRecord &
  SyncMetadata & {
    orderNumber: string;
    originalOrderId?: string;
    customerId?: string;
    status: OrderStatus;
    // Nullable so historical imported orders never receive invented dates
    orderDate: string | null;
    deadline?: string;
    totalMillimes: number;
    productSubtotalMillimes?: number;
    deliveryFeeMillimes?: number;
    discountMillimes?: number;
    paymentStatus?: "unpaid" | "partial" | "paid" | null;
    paidAmountMillimes?: number;
    orderType?: "custom" | "ready-made";
    packagingStatus?: PackagingStatus;
    deliveryStatus?: DeliveryStatus;
    notes?: string;
    reservedLoyaltyEventId?: string;
    loyaltyDiscountPercent?: 5 | 10 | 25 | 50;
    loyaltyFreeGift?: boolean;
    giftCatalogueId?: string;
    giftCustomLabel?: string;
    giftPersonalNote?: string;
  };

export type OrderItem = BaseRecord &
  SyncMetadata & {
    orderId: string;
    productId?: string;
    description: string;
    quantity: number;
    unitPriceMillimes: number;
    // Preserved independently per item; never aggregated into order-level delivery status
    productionStatus?: "Not started" | "In progress" | "Blocked" | "Completed";
    postingStatus?: "yes" | "no";
    completionStatus?: "yes" | "no";
    notes?: string;
  };

export type Pattern = BaseRecord &
  SyncMetadata & {
    title: string;
    description?: string;
    category?: string;
    difficulty?: "beginner" | "intermediate" | "advanced";
    hookSizeMm?: number;
    yarnWeight?: string;
    htmlContent?: string;
    isFavorite: boolean;
    notes?: string;
    // v6 file upload & rich metadata
    tags?: string[];
    materials?: string;
    fileAssetId?: string;
    thumbnailAssetId?: string;
    originalFilename?: string;
    fileMimeType?: string;
    fileSizeBytes?: number;
    fileUploadedAt?: string;
  };

export type Task = BaseRecord &
  SyncMetadata & {
    title: string;
    description?: string;
    status: "todo" | "in-progress" | "done";
    priority: "low" | "medium" | "high";
    dueDate?: string;
    category?: "business" | "production" | "orders" | "university" | "personal";
    projectId?: string;
    orderId?: string;
    calendarEventId?: string;
    sortOrder?: number;
    completedAt?: string;
  };

export type Transaction = BaseRecord &
  SyncMetadata & {
    type: "income" | "expense";
    category: string;
    description: string;
    amountMillimes: number;
    // Nullable so historical entries with missing dates stay unknown
    date: string | null;
    orderId?: string;
    scoopOrderId?: string;
    customOrderId?: string;
    orderType?: "scoop" | "custom" | "ready-made" | "other";
    paymentMethod?: string;
    notes?: string;
  };

export type BrandMaterialType =
  | "thank-you"
  | "loyalty"
  | "packaging-insert"
  | "product-info"
  | "care-card"
  | "business-card"
  | "sticker-label"
  | "scoop-info"
  | "promo-material";

export type BrandDesignElement = {
  id: string;
  type: "heading" | "subheading" | "body" | "lola" | "handle" | "divider" | "sparkles" | "stamps" | "badge";
  label: string;
  visible: boolean;
};

export type BrandDesign = BaseRecord &
  SyncMetadata & {
    name: string;
    materialType: BrandMaterialType;
    templateId: string;
    primaryColor: string;
    accentColor: string;
    backgroundColor: string;
    textColor: string;
    headingFont: "Cormorant Garamond" | "Pacifico" | "Playfair Display" | "Varela Round" | "DM Sans";
    bodyFont: "DM Sans" | "Cormorant Garamond" | "Varela Round" | "Playfair Display";
    showLola: boolean;
    showSocialHandle: boolean;
    socialHandle: string;
    slogan: string;
    frontHeading: string;
    frontSubheading: string;
    frontBody: string;
    backHeading: string;
    backBody: string;
    backFooter: string;
    loyaltyStampsTotal?: number;
    loyaltyRewardText?: string;
    loyaltyRuleText?: string;
    elementsOrder: BrandDesignElement[];
    isFavorite?: boolean;
  };

export type CalendarEventCategory =
  | "task"
  | "order"
  | "production"
  | "launch"
  | "university"
  | "personal"
  | "business";

export type CalendarEvent = BaseRecord &
  SyncMetadata & {
    title: string;
    date: string;
    endDate?: string;
    startTime?: string;
    endTime?: string;
    category: CalendarEventCategory;
    color?: string;
    description?: string;
    notes?: string;
    linkedTaskId?: string;
    linkedOrderId?: string;
    linkedProjectId?: string;
  };

export type NotificationType =
  | "task-overdue"
  | "task-upcoming"
  | "order-deadline"
  | "order-fulfillment"
  | "unpaid-order"
  | "low-yarn"
  | "low-finished-stock"
  | "launch"
  | "event-reminder"
  | "business-reminder";

export type AppNotification = BaseRecord &
  SyncMetadata & {
    dedupeKey: string;
    type: NotificationType;
    title: string;
    message: string;
    severity: "info" | "warning" | "urgent";
    entityType?: string;
    entityId?: string;
    isRead: boolean;
    isDismissed: boolean;
    isArchived: boolean;
    snoozedUntil?: string;
    scheduledFor?: string;
    triggeredAt: string;
  };

export type Note = BaseRecord &
  SyncMetadata & {
    title: string;
    content: string;
    category: string;
    tags: string[];
    isPinned: boolean;
    isFavorite: boolean;
  };

export type WishlistCategory =
  | "product-inspiration"
  | "patterns-techniques"
  | "color-palettes"
  | "packaging"
  | "photo-content"
  | "tools-equipment"
  | "yarn-materials"
  | "display-storage"
  | "personal-wishlist";

export type WishlistStatus =
  | "planned"
  | "researching"
  | "purchased"
  | "completed"
  | "archived";

export type WishlistItem = BaseRecord &
  SyncMetadata & {
    title: string;
    description?: string;
    category: WishlistCategory;
    imageDataUrl?: string;
    url?: string;
    estimatedPriceMillimes?: number;
    priority: "low" | "medium" | "high";
    status: WishlistStatus;
    notes?: string;
    sortOrder: number;
    linkedProjectId?: string;
    linkedTaskId?: string;
  };

export type Budget = BaseRecord &
  SyncMetadata & {
    name: string;
    category: string;
    periodType: "monthly" | "custom";
    periodMonth?: string; // YYYY-MM
    startDate: string;
    endDate: string;
    limitMillimes: number;
    notes?: string;
  };

export type ActivityLog = BaseRecord &
  SyncMetadata & {
    action: string;
    entityType: string;
    entityId?: string;
    description: string;
  };

export type SupplierCategory =
  | "yarn"
  | "hooks-tools"
  | "packaging"
  | "charms-hardware"
  | "printing"
  | "other";

export type Supplier = BaseRecord &
  SyncMetadata & {
    name: string;
    category: SupplierCategory;
    contactName?: string;
    phone?: string;
    email?: string;
    website?: string;
    instagram?: string;
    location?: string;
    leadTimeDays?: number;
    notes?: string;
    materials?: string;
    isFavorite?: boolean;
    isArchived?: boolean;
    aliases?: string[];
  };

export type AppSetting = {
  key: string;
  value: unknown;
};

// ---------------------------------------------------------------------------
// v8 Business Tables (9 new tables matching Supabase cloud schema)
// ---------------------------------------------------------------------------

export type ImportBatch = BaseRecord &
  SyncMetadata & {
    sourceFilename: string;
    sourceFileSha256: string;
    includedSheets: string[];
    excludedSheets: string[];
    status: "preview" | "committing" | "completed" | "rolled-back" | "failed";
    summaryCounts: Record<string, number>;
    committedAt?: string;
    rolledBackAt?: string;
    notes?: string;
  };

export type ImportRecord = BaseRecord &
  SyncMetadata & {
    batchId: string;
    sheetName: string; // Never "web"
    sourceRow: number;
    targetTable: string;
    targetId: string;
    originalOrderId?: string;
    matchStatus: "created" | "linked-existing" | "skipped-review" | "rolled-back";
    baselineFingerprint: string;
    sourceMeta?: Record<string, unknown>;
  };

export type MonthlyCashBalance = BaseRecord &
  SyncMetadata & {
    monthKey: string | null; // YYYY-MM or null if date unknown
    label: string;
    openingBalanceMillimes: number;
    sourceMeta?: Record<string, unknown>;
    notes?: string;
  };

export type SupplierCatalogueItem = BaseRecord &
  SyncMetadata & {
    supplierId: string;
    itemName: string;
    materialCategory?: string;
    unitLabel?: string;
    // Already TND millimes (zero currency conversion)
    unitPriceMillimes: number;
    shippingPerOrderMillimes: number;
    // Bulk offer applies strictly at exactQuantity (e.g. exact-quantity: 10 only)
    bulkRuleType?: "exact-quantity";
    bulkExactQuantity?: number;
    bulkTotalPriceMillimes?: number;
    sourceMeta?: Record<string, unknown>;
    notes?: string;
    isArchived?: boolean;
  };

export type CustomPricingCatalogueItem = BaseRecord &
  SyncMetadata & {
    name: string; // Product/design name, NEVER a customer name
    category?: string;
    referencePriceMillimes?: number;
    minPriceMillimes?: number;
    maxPriceMillimes?: number;
    sizeOrVariant?: string;
    notes?: string;
    isArchived?: boolean;
  };

export type GiftCatalogueItem = BaseRecord &
  SyncMetadata & {
    name: string;
    madeStatus: "previously-made" | "wishlist-idea";
    estimatedValueMillimes?: number;
    description?: string;
    notes?: string;
    isArchived?: boolean;
  };

export type ProductCollection = BaseRecord &
  SyncMetadata & {
    name: string;
    description?: string;
    seasonOrDrop?: string;
    status: "concept" | "planned" | "active" | "archived";
    isArchived?: boolean;
    notes?: string;
  };

export type LoyaltyCard = BaseRecord &
  SyncMetadata & {
    customerId: string;
    cardNumber: number;
    stickersCount: number; // 0..10
    stickersTotal: 10;
    status: "active" | "completed" | "archived";
    isHistoricalSplit?: boolean;
    completedAt?: string;
    notes?: string;
  };

export type LoyaltyEvent = BaseRecord &
  SyncMetadata & {
    customerId: string;
    loyaltyCardId?: string;
    orderType?: "order" | "custom-order" | "scoop-order";
    orderId?: string;
    eventType:
      | "reward-reserved"
      | "reward-released"
      | "sticker-awarded"
      | "card-completed"
      | "card-opened"
      | "historical-import-adjustment"
      | "gift-selected";
    stickerNumber?: number;
    rewardPercent?: 5 | 10 | 25 | 50;
    isFreeGift?: boolean;
    discountMillimes?: number;
    giftCatalogueId?: string;
    giftCustomLabel?: string;
    giftPersonalNote?: string;
    notes?: string;
  };

// ---------------------------------------------------------------------------
// Local-only Sync Infrastructure Tables (excluded from portable backups)
// ---------------------------------------------------------------------------

export type SyncOutboxItem = {
  opId: string;
  seqLocal?: number;
  deviceId: string;
  kind: "create" | "patch" | "delete" | "rpc";
  entityType: string;
  entityId: string;
  baseVersion?: number;
  payload: Record<string, unknown>;
  status: "pending" | "sending" | "conflict" | "failed";
  retryCount: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
};

export type SyncStateRecord = {
  key: string; // e.g. workspaceId or "default"
  workspaceId?: string;
  deviceId: string;
  lastServerSeq: number;
  restoreEpoch: number;
  lastPullAt?: string;
  lastPushAt?: string;
};

export type SyncConflictRecord = {
  id: string;
  entityType: string;
  entityId: string;
  conflictKind: "version-mismatch" | "edit-vs-delete" | "financial-review" | "loyalty-lock";
  opId: string;
  localPayload: Record<string, unknown>;
  serverPayload?: Record<string, unknown>;
  status: "open" | "resolved-local" | "resolved-server" | "resolved-merged";
  createdAt: string;
  updatedAt: string;
};

export type MediaBlobCacheRecord = {
  mediaAssetId: string;
  blob: Blob;
  cachedAt: string;
  sizeBytes: number;
};

export function normalizeScoopStatus(status: ScoopOrderStatus): Exclude<ScoopOrderStatus, "ordered" | "flipping" | "packed" | "shipped" | "completed"> {
  switch (status) {
    case "ordered":
      return "pending";
    case "flipping":
      return "preparing";
    case "packed":
      return "packaged";
    case "shipped":
      return "ready-for-delivery";
    case "completed":
      return "delivered";
    default:
      return status;
  }
}

class LoopiDatabase extends Dexie {
  customers!: EntityTable<Customer, "id">;
  yarnLots!: EntityTable<YarnLot, "id">;
  yarnStockBatches!: EntityTable<YarnStockBatch, "id">;
  yarnSkeins!: EntityTable<YarnSkein, "id">;
  yarnAllocations!: EntityTable<YarnAllocation, "id">;
  yarnMovements!: EntityTable<YarnMovement, "id">;
  mediaAssets!: EntityTable<MediaAsset, "id">;
  projects!: EntityTable<Project, "id">;
  products!: EntityTable<Product, "id">;
  finishedStock!: EntityTable<FinishedStockItem, "id">;
  stockMovements!: EntityTable<StockMovement, "id">;
  scoopTiers!: EntityTable<ScoopTier, "id">;
  scoopPacks!: EntityTable<ScoopPack, "id">;
  scoopCards!: EntityTable<ScoopCard, "id">;
  scoopOrders!: EntityTable<ScoopOrder, "id">;
  scoopCardFlips!: EntityTable<ScoopCardFlip, "id">;
  scoopCardAllocations!: EntityTable<ScoopCardAllocation, "id">;
  scoopSelectionSnapshots!: EntityTable<ScoopSelectionSnapshot, "id">;
  customOrders!: EntityTable<CustomOrder, "id">;
  orders!: EntityTable<Order, "id">;
  orderItems!: EntityTable<OrderItem, "id">;
  patterns!: EntityTable<Pattern, "id">;
  tasks!: EntityTable<Task, "id">;
  transactions!: EntityTable<Transaction, "id">;
  brandDesigns!: EntityTable<BrandDesign, "id">;
  calendarEvents!: EntityTable<CalendarEvent, "id">;
  notifications!: EntityTable<AppNotification, "id">;
  notes!: EntityTable<Note, "id">;
  wishlistItems!: EntityTable<WishlistItem, "id">;
  budgets!: EntityTable<Budget, "id">;
  activityLogs!: EntityTable<ActivityLog, "id">;
  suppliers!: EntityTable<Supplier, "id">;
  settings!: EntityTable<AppSetting, "key">;
  // v8 business tables
  importBatches!: EntityTable<ImportBatch, "id">;
  importRecords!: EntityTable<ImportRecord, "id">;
  monthlyCashBalances!: EntityTable<MonthlyCashBalance, "id">;
  supplierCatalogueItems!: EntityTable<SupplierCatalogueItem, "id">;
  customPricingCatalogue!: EntityTable<CustomPricingCatalogueItem, "id">;
  giftsCatalogue!: EntityTable<GiftCatalogueItem, "id">;
  collections!: EntityTable<ProductCollection, "id">;
  loyaltyCards!: EntityTable<LoyaltyCard, "id">;
  loyaltyEvents!: EntityTable<LoyaltyEvent, "id">;
  // v8 local-only sync metadata tables
  syncOutbox!: EntityTable<SyncOutboxItem, "opId">;
  syncState!: EntityTable<SyncStateRecord, "key">;
  syncConflicts!: EntityTable<SyncConflictRecord, "id">;
  mediaBlobCache!: EntityTable<MediaBlobCacheRecord, "mediaAssetId">;

  constructor() {
    super("LoopiStudio");

    this.version(1).stores({
      customers: "id, name, phone, email",
      yarnLots: "id, brand, yarnName, color, supplierId",
      projects: "id, name, status, startDate, deadline",
      products: "id, name, category, isActive",
      orders: "id, orderNumber, customerId, status, orderDate, deadline",
      orderItems: "id, orderId, productId",
      patterns: "id, title, category, difficulty, isFavorite",
      tasks: "id, title, status, priority, dueDate",
      transactions: "id, type, category, date, orderId",
      activityLogs: "id, action, entityType, entityId, createdAt",
      settings: "key",
    });

    this.version(2).stores({
      customers: "id, name, phone, email",
      yarnLots: "id, brand, yarnName, color, supplierId",
      yarnStockBatches: "id, yarnLotId, purchaseDate, supplierId",
      yarnSkeins: "id, yarnLotId, status, sourceBatchId",
      yarnAllocations: "id, yarnLotId, projectId, status",
      yarnMovements: "id, yarnLotId, type, createdAt, referenceId",
      mediaAssets: "id, ownerType, ownerId, createdAt",
      projects: "id, name, status, startDate, deadline",
      products: "id, name, category, isActive",
      orders: "id, orderNumber, customerId, status, orderDate, deadline",
      orderItems: "id, orderId, productId",
      patterns: "id, title, category, difficulty, isFavorite",
      tasks: "id, title, status, priority, dueDate",
      transactions: "id, type, category, date, orderId",
      activityLogs: "id, action, entityType, entityId, createdAt",
      settings: "key",
    });

    this.version(3).stores({
      customers: "id, name, phone, email",
      yarnLots: "id, brand, yarnName, color, supplierId",
      yarnStockBatches: "id, yarnLotId, purchaseDate, supplierId",
      yarnSkeins: "id, yarnLotId, status, sourceBatchId",
      yarnAllocations: "id, yarnLotId, projectId, status",
      yarnMovements: "id, yarnLotId, type, createdAt, referenceId",
      mediaAssets: "id, ownerType, ownerId, createdAt",
      products: "id, sku, name, category, isActive",
      finishedStock: "id, productId",
      stockMovements: "id, finishedStockId, type, createdAt",
      orders: "id, orderNumber, customerId, status, orderDate, deadline",
      orderItems: "id, orderId, productId",
      patterns: "id, title, category, difficulty, isFavorite",
      tasks: "id, title, status, priority, dueDate",
      transactions: "id, type, category, date, orderId",
      activityLogs: "id, action, entityType, entityId, createdAt",
      settings: "key",
    });

    this.version(4).stores({
      customers: "id, name, phone, email",
      yarnLots: "id, brand, yarnName, color, supplierId",
      yarnStockBatches: "id, yarnLotId, purchaseDate, supplierId",
      yarnSkeins: "id, yarnLotId, status, sourceBatchId",
      yarnAllocations: "id, yarnLotId, projectId, status",
      yarnMovements: "id, yarnLotId, type, createdAt, referenceId",
      mediaAssets: "id, ownerType, ownerId, createdAt",
      products: "id, sku, name, category, isActive",
      finishedStock: "id, productId",
      stockMovements: "id, finishedStockId, type, createdAt",
      scoopTiers: "id, name, isActive",
      scoopOrders: "id, orderNumber, customerId, tierId, status, createdAt",
      scoopCardFlips: "id, scoopOrderId",
      scoopCardAllocations: "id, scoopCardFlipId, finishedStockId",
      orders: "id, orderNumber, customerId, status, orderDate, deadline",
      orderItems: "id, orderId, productId",
      patterns: "id, title, category, difficulty, isFavorite",
      tasks: "id, title, status, priority, dueDate",
      transactions: "id, type, category, date, orderId",
      activityLogs: "id, action, entityType, entityId, createdAt",
      settings: "key",
    });

    this.version(5).stores({
      customers: "id, name, phone, email",
      yarnLots: "id, brand, yarnName, color, supplierId",
      yarnStockBatches: "id, yarnLotId, purchaseDate, supplierId",
      yarnSkeins: "id, yarnLotId, status, sourceBatchId",
      yarnAllocations: "id, yarnLotId, projectId, status",
      yarnMovements: "id, yarnLotId, type, createdAt, referenceId",
      mediaAssets: "id, ownerType, ownerId, createdAt",
      products: "id, sku, name, category, isActive",
      finishedStock: "id, productId",
      stockMovements: "id, finishedStockId, type, createdAt",
      scoopTiers: "id, name, isActive",
      scoopPacks: "id, name, tierId, isActive",
      scoopOrders: "id, orderNumber, customerId, tierId, packId, status, deadline, createdAt",
      scoopCardFlips: "id, scoopOrderId",
      scoopCardAllocations: "id, scoopCardFlipId, finishedStockId",
      orders: "id, orderNumber, customerId, status, orderDate, deadline, paymentStatus",
      orderItems: "id, orderId, productId",
      patterns: "id, title, category, difficulty, isFavorite",
      tasks: "id, title, status, priority, dueDate, category, sortOrder",
      transactions: "id, type, category, date, orderId, scoopOrderId, orderType",
      brandDesigns: "id, name, materialType, isFavorite, updatedAt",
      calendarEvents: "id, date, category, linkedTaskId, linkedOrderId, linkedProjectId",
      notifications: "id, dedupeKey, type, severity, isRead, isDismissed, isArchived, triggeredAt",
      notes: "id, title, category, isPinned, isFavorite, updatedAt",
      wishlistItems: "id, category, status, priority, sortOrder",
      budgets: "id, category, periodType, periodMonth, startDate, endDate",
      activityLogs: "id, action, entityType, entityId, createdAt",
      settings: "key",
    });

    this.version(6)
      .stores({
        customers: "id, name, phone, email",
        yarnLots: "id, brand, yarnName, color, supplierId",
        yarnStockBatches: "id, yarnLotId, purchaseDate, supplierId",
        yarnSkeins: "id, yarnLotId, status, sourceBatchId",
        yarnAllocations: "id, yarnLotId, projectId, status",
        yarnMovements: "id, yarnLotId, type, createdAt, referenceId",
        mediaAssets: "id, ownerType, ownerId, createdAt",
        projects: "id, name, status, startDate, deadline",
        products: "id, sku, name, category, isActive, rarity, scoopEligible",
        finishedStock: "id, productId",
        stockMovements: "id, finishedStockId, type, createdAt",
        scoopTiers: "id, name, isActive",
        scoopPacks: "id, name, tierId, isActive",
        scoopCards: "id, name, productId, category, rarity, isEligible, isAvailable",
        scoopOrders: "id, orderNumber, customerId, tierId, packId, status, packagingStatus, deliveryStatus, deadline, createdAt",
        scoopCardFlips: "id, scoopOrderId, snapshotId",
        scoopCardAllocations: "id, scoopCardFlipId, finishedStockId",
        scoopSelectionSnapshots: "id, scoopOrderId, version, isActive, isLocked, createdAt",
        customOrders: "id, requestNumber, customerId, reviewStatus, source, requestedDeliveryDate, paymentStatus, deliveryStatus, createdAt",
        orders: "id, orderNumber, customerId, status, orderDate, deadline, paymentStatus",
        orderItems: "id, orderId, productId",
        patterns: "id, title, category, difficulty, isFavorite, fileAssetId",
        tasks: "id, title, status, priority, dueDate, category, sortOrder",
        transactions: "id, type, category, date, orderId, scoopOrderId, customOrderId, orderType",
        brandDesigns: "id, name, materialType, isFavorite, updatedAt",
        calendarEvents: "id, date, category, linkedTaskId, linkedOrderId, linkedProjectId",
        notifications: "id, dedupeKey, type, severity, isRead, isDismissed, isArchived, triggeredAt",
        notes: "id, title, category, isPinned, isFavorite, updatedAt",
        wishlistItems: "id, category, status, priority, sortOrder",
        budgets: "id, category, periodType, periodMonth, startDate, endDate",
        activityLogs: "id, action, entityType, entityId, createdAt",
        settings: "key",
      })
      .upgrade(async (tx) => {
        // Safely migrate legacy scoopOrders statuses forward without losing records.
        await tx
          .table("scoopOrders")
          .toCollection()
          .modify((order: ScoopOrder) => {
            const nextStatus = normalizeScoopStatus(order.status);
            order.status = nextStatus;
            if (!order.packagingStatus) {
              order.packagingStatus =
                nextStatus === "packaged" || nextStatus === "ready-for-delivery" || nextStatus === "delivered"
                  ? "packaged"
                  : nextStatus === "preparing"
                  ? "in-progress"
                  : "not-started";
            }
            if (!order.deliveryStatus) {
              order.deliveryStatus =
                nextStatus === "delivered"
                  ? "delivered"
                  : nextStatus === "ready-for-delivery"
                  ? "ready-for-delivery"
                  : "not-scheduled";
            }
          });
      });

    this.version(7).stores({
      customers: "id, name, phone, email",
      yarnLots: "id, brand, yarnName, color, supplierId",
      yarnStockBatches: "id, yarnLotId, purchaseDate, supplierId",
      yarnSkeins: "id, yarnLotId, status, sourceBatchId",
      yarnAllocations: "id, yarnLotId, projectId, status",
      yarnMovements: "id, yarnLotId, type, createdAt, referenceId",
      mediaAssets: "id, ownerType, ownerId, createdAt",
      projects: "id, name, status, startDate, deadline",
      products: "id, sku, name, category, isActive, rarity, scoopEligible",
      finishedStock: "id, productId",
      stockMovements: "id, finishedStockId, type, createdAt",
      scoopTiers: "id, name, isActive",
      scoopPacks: "id, name, tierId, isActive",
      scoopCards: "id, name, productId, category, rarity, isEligible, isAvailable",
      scoopOrders: "id, orderNumber, customerId, tierId, packId, status, packagingStatus, deliveryStatus, deadline, createdAt",
      scoopCardFlips: "id, scoopOrderId, snapshotId",
      scoopCardAllocations: "id, scoopCardFlipId, finishedStockId",
      scoopSelectionSnapshots: "id, scoopOrderId, version, isActive, isLocked, createdAt",
      customOrders: "id, requestNumber, customerId, reviewStatus, source, requestedDeliveryDate, paymentStatus, deliveryStatus, createdAt",
      orders: "id, orderNumber, customerId, status, orderDate, deadline, paymentStatus",
      orderItems: "id, orderId, productId",
      patterns: "id, title, category, difficulty, isFavorite, fileAssetId",
      tasks: "id, title, status, priority, dueDate, category, sortOrder",
      transactions: "id, type, category, date, orderId, scoopOrderId, customOrderId, orderType",
      brandDesigns: "id, name, materialType, isFavorite, updatedAt",
      calendarEvents: "id, date, category, linkedTaskId, linkedOrderId, linkedProjectId",
      notifications: "id, dedupeKey, type, severity, isRead, isDismissed, isArchived, triggeredAt",
      notes: "id, title, category, isPinned, isFavorite, updatedAt",
      wishlistItems: "id, category, status, priority, sortOrder",
      budgets: "id, category, periodType, periodMonth, startDate, endDate",
      activityLogs: "id, action, entityType, entityId, createdAt",
      suppliers: "id, name, category, isFavorite, isArchived",
      settings: "key",
    });

    // v8: strictly additive upgrade — preserves all 33 existing v7 tables & records intact
    this.version(8).stores({
      customers: "id, name, phone, email, relationship",
      yarnLots: "id, brand, yarnName, color, supplierId",
      yarnStockBatches: "id, yarnLotId, purchaseDate, supplierId",
      yarnSkeins: "id, yarnLotId, status, sourceBatchId",
      yarnAllocations: "id, yarnLotId, projectId, status",
      yarnMovements: "id, yarnLotId, type, createdAt, referenceId, idempotencyKey",
      mediaAssets: "id, ownerType, ownerId, createdAt, uploadStatus",
      projects: "id, name, status, startDate, deadline",
      products: "id, sku, name, category, isActive, rarity, scoopEligible, collectionId, isPrototype, isSellable",
      finishedStock: "id, productId",
      stockMovements: "id, finishedStockId, type, createdAt, idempotencyKey",
      scoopTiers: "id, name, isActive",
      scoopPacks: "id, name, tierId, isActive",
      scoopCards: "id, name, productId, category, rarity, isEligible, isAvailable",
      scoopOrders: "id, orderNumber, customerId, tierId, packId, status, packagingStatus, deliveryStatus, deadline, createdAt",
      scoopCardFlips: "id, scoopOrderId, snapshotId",
      scoopCardAllocations: "id, scoopCardFlipId, finishedStockId",
      scoopSelectionSnapshots: "id, scoopOrderId, version, isActive, isLocked, createdAt",
      customOrders: "id, requestNumber, customerId, reviewStatus, source, requestedDeliveryDate, paymentStatus, deliveryStatus, createdAt",
      orders: "id, orderNumber, originalOrderId, customerId, status, orderDate, deadline, paymentStatus",
      orderItems: "id, orderId, productId, productionStatus, postingStatus, completionStatus",
      patterns: "id, title, category, difficulty, isFavorite, fileAssetId",
      tasks: "id, title, status, priority, dueDate, category, sortOrder",
      transactions: "id, type, category, date, orderId, scoopOrderId, customOrderId, orderType",
      brandDesigns: "id, name, materialType, isFavorite, updatedAt",
      calendarEvents: "id, date, category, linkedTaskId, linkedOrderId, linkedProjectId",
      notifications: "id, dedupeKey, type, severity, isRead, isDismissed, isArchived, triggeredAt",
      notes: "id, title, category, isPinned, isFavorite, updatedAt",
      wishlistItems: "id, category, status, priority, sortOrder",
      budgets: "id, category, periodType, periodMonth, startDate, endDate",
      activityLogs: "id, action, entityType, entityId, createdAt",
      suppliers: "id, name, category, isFavorite, isArchived",
      settings: "key",
      // 9 new v8 business tables
      importBatches: "id, sourceFileSha256, status, createdAt",
      importRecords: "id, batchId, sheetName, targetTable, targetId, matchStatus",
      monthlyCashBalances: "id, monthKey, createdAt",
      supplierCatalogueItems: "id, supplierId, itemName, materialCategory, isArchived",
      customPricingCatalogue: "id, name, category, isArchived",
      giftsCatalogue: "id, name, madeStatus, isArchived",
      collections: "id, name, status, isArchived",
      loyaltyCards: "id, customerId, cardNumber, status",
      loyaltyEvents: "id, customerId, loyaltyCardId, orderType, orderId, eventType, createdAt",
      // 4 local-only sync infrastructure tables
      syncOutbox: "opId, seqLocal, entityType, entityId, status, createdAt",
      syncState: "key",
      syncConflicts: "id, entityType, entityId, status, createdAt",
      mediaBlobCache: "mediaAssetId, cachedAt",
    });
  }
}

export const db = new LoopiDatabase();

export function createId(): string {
  return crypto.randomUUID();
}

export function createTimestamps() {
  const now = new Date().toISOString();

  return {
    createdAt: now,
    updatedAt: now,
  };
}