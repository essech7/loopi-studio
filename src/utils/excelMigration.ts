// Phase 1 Excel Import & Migration Utility (READ-ONLY — zero DB writes).
// Parses .xlsx workbooks 100% locally in the browser using ExcelJS,
// extracts Excel data validation / dropdown rules, auto-maps columns to
// Loopi Studio DB v7 concepts, groups legacy `orders` rows safely, and
// performs read-only duplicate/link detection against existing IndexedDB rows.

import {
  db,
  type Budget,
  type Customer,
  type Order,
  type Product,
  type Supplier,
  type Task,
  type Transaction,
  type WishlistItem,
  type YarnLot,
} from "../db/database";

export type KnownSheetRole =
  | "orders"
  | "income"
  | "budget"
  | "tasks"
  | "crochet-inventory"
  | "materials"
  | "custom-prices"
  | "discounts"
  | "gifts"
  | "collection"
  | "web"
  | "unknown";

export type MappingReadiness = "mappable" | "partial" | "needs-design";

export type RecordClassification =
  | "new"
  | "linkable"
  | "possible-duplicate"
  | "needs-review"
  | "invalid"
  | "unmappable";

export type DataValidationRule = {
  address: string;
  type: string;
  operator?: string;
  allowBlank?: boolean;
  options: string[];
  rawFormula?: string;
  unresolvedReason?: string;
  promptTitle?: string;
  prompt?: string;
  columnIndex?: number;
  headerName?: string;
};

export type ParsedRow = {
  rowNumber: number; // 1-based Excel row number
  values: Record<string, string>; // keyed by normalized/deduped header name
  rawCells: string[]; // aligned with sheet.headers
};

export type FormulaSummary = {
  count: number;
  patterns: string[];
};

export type ParsedSheet = {
  name: string;
  index: number;
  isEmpty: boolean;
  headerRowIndex: number; // 1-based Excel row number (0 if empty)
  headers: string[];
  rows: ParsedRow[];
  rawRowCount: number;
  dataRowCount: number;
  validations: DataValidationRule[];
  columnOptions: Record<string, string[]>; // headerName -> deduped dropdown options
  formulaSummaries?: Record<string, FormulaSummary>; // headerName -> sanitized formula shapes
  detectedRole: KnownSheetRole;
  confidence: "high" | "medium" | "low";
  recommendedTarget: string;
  mappingStatus: MappingReadiness;
  notes: string[];
};

export type ParsedWorkbook = {
  fileName: string;
  fileSizeBytes: number;
  parsedAt: string;
  sheetCount: number;
  sheets: ParsedSheet[];
  warnings: string[];
  isMacroEnabled: boolean;
};

export type TargetFieldDef = {
  key: string;
  label: string;
  required?: boolean;
  kind: "text" | "money" | "date" | "number" | "boolean" | "status" | "enum";
  dbPath: string;
  hint: string;
  aliases: string[];
};

export type SheetRoleMeta = {
  role: KnownSheetRole;
  label: string;
  recommendedTarget: string;
  mappingStatus: MappingReadiness;
  description: string;
  expectedSheetNames: string[];
  fields: TargetFieldDef[];
};

export type ExistingDbSnapshot = {
  loadedAt: string;
  customers: Customer[];
  orders: Order[];
  products: Product[];
  suppliers: Supplier[];
  yarnLots: YarnLot[];
  tasks: Task[];
  transactions: Transaction[];
  budgets: Budget[];
  wishlistItems: WishlistItem[];
};

export type CurrencyAuditMeta = {
  sourcePriceRaw: string;
  sourceCurrencySymbol: string | null;
  conversionApplied: false;
  note: string;
};

export type LandedCostComparisonRow = {
  quantity: number;
  bulkApplied: boolean;
  bulkRuleType: "exact-quantity" | "none";
  unitPriceMillimes: number;
  itemsSubtotalMillimes: number;
  shippingFeeMillimes: number; // fixed per supplier order (charged once)
  landedTotalMillimes: number;
  effectiveUnitCostMillimes: number;
};

export type SupplierCatalogueRowPreview = {
  supplierName: string;
  supplierMatchStatus: "new" | "linkable" | "needs-review" | "missing";
  supplierMatchNote?: string;
  standardPriceMillimes: number | null;
  standardPriceAudit?: CurrencyAuditMeta;
  shippingFeeMillimes: number | null;
  shippingFeeAudit?: CurrencyAuditMeta;
  bulkOfferRequiredQty: number | null; // default 10 when bulk offer exists
  bulkOfferRule: "exact-quantity: 10" | "exact-quantity" | "none";
  bulkUnitPriceMillimes: number | null;
  bulkPriceAudit?: CurrencyAuditMeta;
  bulkOfferNote: string;
  landedCostComparisons: LandedCostComparisonRow[];
};

export type CashFlowEntryType = "opening-balance" | "expense" | "unknown";

export type BudgetCashFlowSummary = {
  openingBalanceCount: number;
  openingBalancesTotalMillimes: number;
  openingBalancesUndatedCount: number;
  expenseCount: number;
  datedExpensesTotalMillimes: number;
  undatedExpenseCount: number;
  undatedExpensesTotalMillimes: number;
  unknownTypeCount: number;
  duplicateWarningCount: number;
};

export type NotePlacementStatus = "pending-review" | "none";

export type AnalyzedRow = {
  rowNumber: number;
  classification: RecordClassification;
  summaryTitle: string;
  summarySubtitle: string;
  mapped: Record<string, string>;
  rawOriginal: Record<string, string>;
  warnings: string[];
  errors: string[];
  matchedEntityLabel?: string;
  moneyPreviewMillimes?: number | null;
  moneyPreviewField?: string;
  internalPreviewKey?: string;
  originalOrderId?: string;
  currencyAudit?: CurrencyAuditMeta;
  cataloguePreview?: SupplierCatalogueRowPreview;
  cashFlowEntryType?: CashFlowEntryType;
  zeroStock?: boolean;
  notePlacementStatus?: NotePlacementStatus;
  duplicateTxWarning?: string;
  dateIsUnknown?: boolean;
};

export type OrderItemProductionStatus =
  | "not-started"
  | "in-progress"
  | "blocked"
  | "completed"
  | "unknown";

export type OrderItemPostingStatus = "yes" | "no" | "unknown";

export type OrderItemCompletionStatus =
  | "completed-packaged-delivered"
  | "not-fully-completed"
  | "unknown";

export type GroupedOrderItemPreview = {
  rowNumber: number;
  sourceSheet: string;
  originalOrderId: string;
  taskItem: string;
  deliverableRaw: string;
  priceMillimes: number | null;
  originalProductionStatus: string;
  productionStatus: OrderItemProductionStatus;
  postingStatus: string;
  postingState: OrderItemPostingStatus;
  doneRaw: string;
  completionState: OrderItemCompletionStatus;
  notes: string;
  notePlacementStatus: NotePlacementStatus;
  warnings: string[];
  errors: string[];
  classification: RecordClassification;
  rawOriginal: Record<string, string>;
};

export type GroupedOrderPreview = {
  internalPreviewKey: string;
  originalOrderId: string;
  isUnnumberedLegacyX: boolean;
  isBlankOrderId: boolean;
  ownerRaw: string;
  customerClassification: "new" | "linkable" | "possible-duplicate" | "needs-review" | "missing";
  customerMatchNote?: string;
  orderClassification: RecordClassification;
  itemCount: number;
  items: GroupedOrderItemPreview[];
  deliverableSumMillimes: number | null; // null if any item price missing/invalid
  knownDeliverableSumMillimes: number;
  hasMissingOrInvalidPrice: boolean;
  warnings: string[];
  errors: string[];
};

export type ClassificationCounts = {
  total: number;
  newCount: number;
  linkableCount: number;
  possibleDuplicateCount: number;
  needsReviewCount: number;
  invalidCount: number;
  unmappableCount: number;
};

export type SheetAnalysis = {
  sheetName: string;
  role: KnownSheetRole;
  mappingStatus: MappingReadiness;
  recommendedTarget: string;
  columnMap: Record<string, string>; // targetFieldKey -> Excel header
  unmappedColumns: string[];
  rows: AnalyzedRow[];
  counts: ClassificationCounts;
  sheetWarnings: string[];
  groupedOrders?: GroupedOrderPreview[];
  unnumberedXOrderCount?: number;
  groupedOrderCount?: number;
  budgetCashFlowSummary?: BudgetCashFlowSummary;
  duplicateTxWarningCount?: number;
  zeroStockCount?: number;
  tndLabelOnlyCount?: number;
};

export type DryRunSummary = {
  totalSheets: number;
  emptySheets: number;
  mappableSheets: number;
  partialSheets: number;
  needsDesignSheets: number;
  totalDataRows: number;
  counts: ClassificationCounts;
  crossSheetWarnings: string[];
};

export const SHEET_ROLE_CATALOG: Record<KnownSheetRole, SheetRoleMeta> = {
  orders: {
    role: "orders",
    label: "Orders",
    recommendedTarget: "orders + orderItems + customers (partial)",
    mappingStatus: "partial",
    description:
      "Groups rows sharing a real order id into one order with multiple orderItems. Keeps Status, posting status, and done independently on EACH item (never aggregated onto the order), never infers overall order delivery status, and keeps order id = x rows as separate real orders.",
    expectedSheetNames: ["orders", "order", "commandes"],
    fields: [
      {
        key: "task",
        label: "Task (Ordered item)",
        required: true,
        kind: "text",
        dbPath: "orderItems.description",
        hint: "Ordered crochet product / item name.",
        aliases: ["task", "item", "product", "order item", "description", "piece"],
      },
      {
        key: "owner",
        label: "Owner (Customer)",
        required: true,
        kind: "text",
        dbPath: "customers.name → orders.customerId",
        hint: "Customer name; matched read-only against existing customers (never auto-merged).",
        aliases: ["owner", "customer", "client", "buyer", "name"],
      },
      {
        key: "status",
        label: "Status (Item production status)",
        kind: "status",
        dbPath: "orderItems.productionStatus (new Phase 2 field)",
        hint: "Per-item production status: Not started, In progress, Blocked, or Completed.",
        aliases: ["status", "production status", "order status", "state"],
      },
      {
        key: "postingStatus",
        label: "posting status (Item social status)",
        kind: "status",
        dbPath: "orderItems.postingStatus (new Phase 2 field)",
        hint: "Per-item social-media posting status: yes or no.",
        aliases: ["posting status", "posting", "post status", "social status", "posted"],
      },
      {
        key: "deliverable",
        label: "Deliverable (Item price TND)",
        kind: "money",
        dbPath: "orderItems.unitPriceMillimes (exact millimes)",
        hint: "Item price in TND. Preserved to exact millimes; NOT assumed paid.",
        aliases: ["deliverable", "price", "item price", "amount", "total", "tnd", "cost"],
      },
      {
        key: "notes",
        label: "Notes / Details",
        kind: "text",
        dbPath: "pending-review (verbatim row location preserved)",
        hint: "Original row location and verbatim text kept pending review. Do not assume item-level or order-level until confirmed.",
        aliases: ["notes", "note", "details", "comment", "comments", "remarks"],
      },
      {
        key: "done",
        label: "done (Item completion status)",
        kind: "boolean",
        dbPath: "orderItems.completionStatus (new Phase 2 field)",
        hint: "Per-item only: YES = that item is completed, packaged, and delivered; NO = not fully completed. Never inferred onto the order.",
        aliases: ["done", "completed", "finished", "delivered", "is done"],
      },
      {
        key: "orderId",
        label: "order id (Legacy group ID)",
        kind: "text",
        dbPath: "orders.externalOrderId / orderItems.sourceOrderId (Phase 2)",
        hint: "Shared IDs group into one order. Values of 'x' stay separate real orders.",
        aliases: ["order id", "orderid", "order #", "order number", "id", "ref"],
      },
    ],
  },
  income: {
    role: "income",
    label: "Income",
    recommendedTarget: "transactions (type: income)",
    mappingStatus: "mappable",
    description:
      "Maps recorded income entries into transactions. Never invents dates or auto-reconciles differences against the orders sheet.",
    expectedSheetNames: ["income", "revenues", "revenue", "sales", "payments"],
    fields: [
      {
        key: "date",
        label: "Date",
        kind: "date",
        dbPath: "transactions.date (nullable / unknown if missing)",
        hint: "Real transaction date only. Missing dates remain unknown (never invented or substituted with import date).",
        aliases: ["date", "day", "received date", "payment date", "when"],
      },
      {
        key: "description",
        label: "Description",
        required: true,
        kind: "text",
        dbPath: "transactions.description",
        hint: "Source or summary of income entry.",
        aliases: ["description", "source", "item", "label", "details", "name", "order", "from"],
      },
      {
        key: "amount",
        label: "Amount (TND)",
        required: true,
        kind: "money",
        dbPath: "transactions.amountMillimes",
        hint: "Preserved to exact millimes (1 TND = 1000 millimes).",
        aliases: ["amount", "income", "total", "price", "value", "tnd", "received", "paid"],
      },
      {
        key: "category",
        label: "Category",
        kind: "text",
        dbPath: "transactions.category",
        hint: "Defaults to review warning if blank.",
        aliases: ["category", "type", "channel", "stream"],
      },
      {
        key: "paymentMethod",
        label: "Payment method",
        kind: "text",
        dbPath: "transactions.paymentMethod",
        hint: "Cash, D17, transfer, etc.",
        aliases: ["payment method", "method", "payment", "via"],
      },
      {
        key: "orderRef",
        label: "Order reference",
        kind: "text",
        dbPath: "transactions.orderId (link check)",
        hint: "Checked read-only against orders to avoid double-counting.",
        aliases: ["order id", "order", "ref", "reference", "owner", "customer"],
      },
      {
        key: "notes",
        label: "Notes",
        kind: "text",
        dbPath: "transactions.notes",
        hint: "Optional context.",
        aliases: ["notes", "note", "comment", "comments"],
      },
    ],
  },
  budget: {
    role: "budget",
    label: "Budget (Monthly cash flow)",
    recommendedTarget: "monthlyCashBalances (opening) + transactions (type: expense)",
    mappingStatus: "partial",
    description:
      "Monthly cash flow ledger. Beginning-of-month opening balances (monthlyCashBalances preview) are strictly separated from income, expenses, and budgets category limits. Expense rows map to transactions (type: expense).",
    expectedSheetNames: ["budget", "budgets", "expenses", "spending"],
    fields: [
      {
        key: "name",
        label: "Entry / Expense name",
        required: true,
        kind: "text",
        dbPath: "transactions.description (or monthlyCashBalances note)",
        hint: "Title of the opening balance or actual expense entry.",
        aliases: ["name", "budget", "item", "description", "expense", "label", "title"],
      },
      {
        key: "entryType",
        label: "Entry type (opening balance vs expense)",
        kind: "enum",
        dbPath: "monthlyCashBalances vs transactions (type: expense)",
        hint: "Explicitly distinguishes opening balances from actual expenses.",
        aliases: ["type", "entry type", "kind", "flow"],
      },
      {
        key: "category",
        label: "Category",
        kind: "text",
        dbPath: "transactions.category",
        hint: "Category such as yarn, packaging, tools (or opening balance).",
        aliases: ["category", "group"],
      },
      {
        key: "amount",
        label: "Amount (TND)",
        required: true,
        kind: "money",
        dbPath: "transactions.amountMillimes / monthlyCashBalances.openingBalanceMillimes",
        hint: "Exact millimes. Opening balances are never counted as income or expense.",
        aliases: ["limit", "budget", "amount", "planned", "price", "cost", "total", "tnd", "spent", "balance"],
      },
      {
        key: "period",
        label: "Month / Date",
        kind: "date",
        dbPath: "transactions.date / monthlyCashBalances.monthKey",
        hint: "Real month or date only; missing dates remain unknown (never invented).",
        aliases: ["date", "month", "period", "start date", "when"],
      },
      {
        key: "notes",
        label: "Notes",
        kind: "text",
        dbPath: "transactions.notes / monthlyCashBalances.notes",
        hint: "Original notes preserved.",
        aliases: ["notes", "note", "details", "comment"],
      },
    ],
  },
  tasks: {
    role: "tasks",
    label: "Tasks",
    recommendedTarget: "tasks",
    mappingStatus: "mappable",
    description: "Maps studio to-do items directly into the Planner tasks table.",
    expectedSheetNames: ["tasks", "task", "todo", "to do", "to-do", "planner"],
    fields: [
      {
        key: "title",
        label: "Task title",
        required: true,
        kind: "text",
        dbPath: "tasks.title",
        hint: "Action item name.",
        aliases: ["task", "title", "name", "todo", "item", "action"],
      },
      {
        key: "status",
        label: "Status",
        kind: "status",
        dbPath: "tasks.status (todo / in-progress / done)",
        hint: "Mapped preview only; original value preserved.",
        aliases: ["status", "state", "progress", "done"],
      },
      {
        key: "priority",
        label: "Priority",
        kind: "enum",
        dbPath: "tasks.priority (low / medium / high)",
        hint: "Priority level.",
        aliases: ["priority", "urgency", "importance"],
      },
      {
        key: "dueDate",
        label: "Due date",
        kind: "date",
        dbPath: "tasks.dueDate",
        hint: "Optional deadline (never invented).",
        aliases: ["due date", "due", "deadline", "date"],
      },
      {
        key: "category",
        label: "Category",
        kind: "text",
        dbPath: "tasks.category",
        hint: "business, production, orders, university, or personal.",
        aliases: ["category", "type", "group", "area", "tag"],
      },
      {
        key: "description",
        label: "Description / Notes",
        kind: "text",
        dbPath: "tasks.description",
        hint: "Additional task details.",
        aliases: ["description", "notes", "note", "details", "comment"],
      },
    ],
  },
  "crochet-inventory": {
    role: "crochet-inventory",
    label: "Crochet Inventory",
    recommendedTarget: "products + finishedStock (partial)",
    mappingStatus: "partial",
    description:
      "Maps finished crochet pieces into products and finishedStock quantities. Note: DB v7 has no dedicated collection column on products.",
    expectedSheetNames: [
      "crochet inventory",
      "finished inventory",
      "inventory",
      "stock",
      "products",
      "finished stock",
    ],
    fields: [
      {
        key: "name",
        label: "Product / Piece name",
        required: true,
        kind: "text",
        dbPath: "products.name",
        hint: "Name of finished crochet piece.",
        aliases: ["name", "product", "item", "piece", "title", "description"],
      },
      {
        key: "category",
        label: "Category",
        kind: "text",
        dbPath: "products.category",
        hint: "Product category.",
        aliases: ["category", "type", "collection", "group"],
      },
      {
        key: "quantity",
        label: "Quantity on hand",
        kind: "number",
        dbPath: "finishedStock.quantityOnHand",
        hint: "Ready-made unit count.",
        aliases: ["quantity", "qty", "stock", "count", "on hand", "available", "units"],
      },
      {
        key: "price",
        label: "Selling price (TND)",
        kind: "money",
        dbPath: "products.basePriceMillimes",
        hint: "Exact millimes.",
        aliases: ["price", "selling price", "sale price", "unit price", "tnd", "value"],
      },
      {
        key: "cost",
        label: "Production cost (TND)",
        kind: "money",
        dbPath: "products.productionCostMillimes",
        hint: "Optional cost basis.",
        aliases: ["cost", "production cost", "unit cost", "material cost"],
      },
      {
        key: "color",
        label: "Color / Theme",
        kind: "text",
        dbPath: "products.colorTheme",
        hint: "Colorway description.",
        aliases: ["color", "colour", "color theme", "shade", "palette"],
      },
      {
        key: "sku",
        label: "SKU / Code",
        kind: "text",
        dbPath: "products.sku",
        hint: "Optional unique code.",
        aliases: ["sku", "code", "id", "ref"],
      },
      {
        key: "notes",
        label: "Notes",
        kind: "text",
        dbPath: "finishedStock.notes",
        hint: "Storage location or notes.",
        aliases: ["notes", "note", "location", "details", "comment"],
      },
    ],
  },
  materials: {
    role: "materials",
    label: "Materials (Supplier Price Catalogue)",
    recommendedTarget: "suppliers + supplierCatalogueItems (NOT inventory/transactions)",
    mappingStatus: "partial",
    description:
      "Maps to a Supplier Price Catalogue (suppliers + proposed Phase 2 supplierCatalogueItems), NOT yarnLots inventory and NOT financial transactions. All numeric prices are already TND despite '$' labels (zero conversion). Shipping is fixed once per supplier order. Bulk offer applies at exact-quantity: 10 skeins ONLY.",
    expectedSheetNames: ["materials", "supplies", "yarn", "yarn inventory", "raw materials"],
    fields: [
      {
        key: "name",
        label: "Material / Item name",
        required: true,
        kind: "text",
        dbPath: "supplierCatalogueItems.itemName",
        hint: "Catalogue item or yarn line name.",
        aliases: ["name", "material", "yarn", "item", "supply", "product", "description"],
      },
      {
        key: "brand",
        label: "Brand",
        kind: "text",
        dbPath: "supplierCatalogueItems.brand",
        hint: "Optional brand name.",
        aliases: ["brand", "maker", "manufacturer"],
      },
      {
        key: "color",
        label: "Color / Variant",
        kind: "text",
        dbPath: "supplierCatalogueItems.variant",
        hint: "Optional shade or specification.",
        aliases: ["color", "colour", "shade", "color code", "code", "variant"],
      },
      {
        key: "cost",
        label: "Standard unit price (TND, label only)",
        kind: "money",
        dbPath: "supplierCatalogueItems.standardUnitPriceMillimes",
        hint: "Already TND despite '$' symbol. Zero currency conversion; raw source value preserved in audit metadata.",
        aliases: [
          "standard price",
          "unit price",
          "price",
          "cost",
          "price per skein",
          "purchase cost",
          "tnd",
        ],
      },
      {
        key: "bulkQty",
        label: "Bulk offer exact qty",
        kind: "number",
        dbPath: "supplierCatalogueItems.bulkExactQuantity (default: 10)",
        hint: "Confirmed rule: exact-quantity: 10 ONLY (not 9, 11, 20, 30, or other quantities).",
        aliases: ["bulk qty", "bulk quantity", "offer qty", "pack qty", "moq", "quantity", "qty"],
      },
      {
        key: "bulkUnitPrice",
        label: "Bulk unit price at exact qty (TND)",
        kind: "money",
        dbPath: "supplierCatalogueItems.bulkUnitPriceMillimes",
        hint: "Applied ONLY when order quantity equals the exact bulk quantity (10). Zero currency conversion.",
        aliases: ["bulk price", "bulk unit price", "10 price", "offer price", "discount price", "wholesale price"],
      },
      {
        key: "shippingFee",
        label: "Fixed shipping fee per order (TND)",
        kind: "money",
        dbPath: "suppliers.defaultShippingFeeMillimes / catalogue",
        hint: "Fixed fee charged ONCE per supplier order regardless of quantity. Zero currency conversion.",
        aliases: ["shipping", "shipping fee", "delivery", "delivery fee", "freight"],
      },
      {
        key: "supplier",
        label: "Supplier",
        kind: "text",
        dbPath: "suppliers.name (fill-blank-only match)",
        hint: "Checked read-only against existing suppliers. Any conflict triggers manual review.",
        aliases: ["supplier", "vendor", "shop", "store", "source", "bought from"],
      },
      {
        key: "supplierContact",
        label: "Supplier contact / handle",
        kind: "text",
        dbPath: "suppliers.phone / suppliers.instagram (conflict check)",
        hint: "Checked read-only for identity/contact conflicts against existing suppliers.",
        aliases: ["contact", "phone", "instagram", "ig", "email", "supplier contact"],
      },
      {
        key: "category",
        label: "Material type",
        kind: "text",
        dbPath: "supplierCatalogueItems.category",
        hint: "Yarn, hardware, packaging, charm, etc.",
        aliases: ["category", "type", "kind", "group"],
      },
      {
        key: "notes",
        label: "Notes",
        kind: "text",
        dbPath: "supplierCatalogueItems.notes",
        hint: "Additional catalogue notes or terms.",
        aliases: ["notes", "note", "details", "comment"],
      },
    ],
  },
  "custom-prices": {
    role: "custom-prices",
    label: "Prices of custom orders",
    recommendedTarget: "Needs schema design (pricing matrix)",
    mappingStatus: "needs-design",
    description:
      "DB v7 only stores per-request quotations (customOrders.quotationMillimes), not a reusable custom-order pricing matrix. Preserved for review until Phase 2 design.",
    expectedSheetNames: [
      "prices of custom orders",
      "custom prices",
      "custom pricing",
      "pricing",
      "price list",
    ],
    fields: [],
  },
  discounts: {
    role: "discounts",
    label: "Discounts",
    recommendedTarget: "Needs schema design (discounts/coupons)",
    mappingStatus: "needs-design",
    description:
      "DB v7 has no discounts/coupons table and no discountMillimes field on orders. Preserved for review until Phase 2 design.",
    expectedSheetNames: ["discounts", "discount", "coupons", "promos", "promo codes"],
    fields: [],
  },
  gifts: {
    role: "gifts",
    label: "Gifts list",
    recommendedTarget: "Needs schema design (closest: wishlistItems)",
    mappingStatus: "needs-design",
    description:
      "DB v7 has no dedicated gifts/freebies ledger table. Review whether rows are personal gift ideas, customer freebies, or wishlist items before importing.",
    expectedSheetNames: ["gifts list", "gifts", "gift list", "freebies", "giveaways"],
    fields: [],
  },
  collection: {
    role: "collection",
    label: "Collection",
    recommendedTarget: "Needs schema design (collections)",
    mappingStatus: "needs-design",
    description:
      "DB v7 has no collections table and no collection field on products. Preserved for review until Phase 2 design.",
    expectedSheetNames: ["collection", "collections", "drops", "catalog"],
    fields: [],
  },
  web: {
    role: "web",
    label: "Web (excluded)",
    recommendedTarget: "EXCLUDED — never parsed, inspected, or imported",
    mappingStatus: "needs-design",
    description:
      "The 'web' worksheet is permanently excluded from Loopi Studio migration. No cells, formulas, or contents are read.",
    expectedSheetNames: ["web"],
    fields: [],
  },
  unknown: {
    role: "unknown",
    label: "Unrecognized sheet",
    recommendedTarget: "Needs manual review / role assignment",
    mappingStatus: "needs-design",
    description:
      "Sheet name did not match one of the 11 expected Loopi workbook sheets. You can manually assign a role above if it was renamed.",
    expectedSheetNames: [],
    fields: [],
  },
};

export const ASSIGNABLE_ROLES: KnownSheetRole[] = [
  "orders",
  "income",
  "budget",
  "tasks",
  "crochet-inventory",
  "materials",
  "custom-prices",
  "discounts",
  "gifts",
  "collection",
  "web",
  "unknown",
];

function normalizeKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizePhone(value: string): string {
  return value.replace(/\D+/g, "");
}

function normalizeInstagram(value: string): string {
  return value.trim().toLowerCase().replace(/^@+/, "");
}

function stableShortHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function formatDateIsoUtc(d: Date): string {
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function cellValueToString(val: unknown): { text: string; warning?: string } {
  if (val === null || val === undefined) return { text: "" };
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return { text: "", warning: "Invalid Excel date value" };
    return { text: formatDateIsoUtc(val) };
  }
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return { text: "", warning: "Non-finite numeric value" };
    // Avoid floating noise like 12.345000000000001
    return { text: String(Number(val.toPrecision(12))) };
  }
  if (typeof val === "boolean") {
    return { text: val ? "YES" : "NO" };
  }
  if (typeof val === "string") {
    return { text: val.trim() };
  }
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if ("richText" in obj && Array.isArray(obj.richText)) {
      const joined = obj.richText
        .map((part) => (part && typeof part === "object" && "text" in part ? String((part as { text: unknown }).text ?? "") : ""))
        .join("")
        .trim();
      return { text: joined };
    }
    if ("result" in obj) {
      return cellValueToString(obj.result);
    }
    if ("error" in obj) {
      return { text: String(obj.error), warning: `Formula error: ${String(obj.error)}` };
    }
    if ("formula" in obj || "sharedFormula" in obj) {
      // Formula present without cached result value
      return { text: "", warning: "Formula cell has no cached value" };
    }
    if ("text" in obj || "hyperlink" in obj) {
      return { text: String(obj.text ?? obj.hyperlink ?? "").trim() };
    }
  }
  return { text: String(val).trim() };
}

/**
 * Exact TND to integer millimes parser (1 TND = 1000 millimes).
 * Never invents 0 for blank or unparseable values.
 */
export function parseTndToMillimes(rawInput: string): {
  millimes: number | null;
  error?: string;
} {
  const cleaned = rawInput
    .replace(/\u00a0/g, " ")
    .replace(/\b(tnd|dt|dinar|dinars)\b/gi, "")
    .replace(/\s+/g, "")
    .trim();

  if (!cleaned) return { millimes: null };

  // Handle common separators:
  // - "1,250.500" -> dot decimal
  // - "1.250,500" -> comma decimal
  // - "12,500"    -> comma decimal (3 digits in TND millimes!)
  // - "12.5"      -> dot decimal
  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (lastComma !== -1) {
    const commaCount = (cleaned.match(/,/g) || []).length;
    if (commaCount === 1) {
      normalized = cleaned.replace(",", ".");
    } else {
      return { millimes: null, error: `Ambiguous price format "${rawInput}"` };
    }
  }

  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { millimes: null, error: `Unparseable price "${rawInput}"` };
  }

  const parts = normalized.split(".");
  const isNegative = normalized.startsWith("-");
  const intPart = parts[0].replace("-", "");
  const fracPart = parts[1] ?? "";

  if (fracPart.length > 3) {
    // Reject silent truncation if >3 decimals carry non-zero digits
    const trailingExtra = fracPart.slice(3);
    if (!/^0+$/.test(trailingExtra)) {
      return {
        millimes: null,
        error: `Price "${rawInput}" has more than 3 decimal places (millimes precision)`,
      };
    }
  }

  const paddedFrac = (fracPart + "000").slice(0, 3);
  const absMillimes = Number(intPart) * 1000 + Number(paddedFrac);
  if (!Number.isSafeInteger(absMillimes)) {
    return { millimes: null, error: `Price "${rawInput}" exceeds safe integer range` };
  }
  return { millimes: isNegative ? -absMillimes : absMillimes };
}

/**
 * Formats integer millimes WITHOUT truncating non-zero millimes (shows up to 3 decimals).
 */
export function formatExactTndMillimes(millimes: number): string {
  const negative = millimes < 0;
  const abs = Math.abs(Math.round(millimes));
  const whole = Math.floor(abs / 1000);
  const rem = abs % 1000;
  if (rem === 0) return `${negative ? "-" : ""}${whole} TND`;
  if (rem % 10 === 0) {
    return `${negative ? "-" : ""}${whole}.${String(rem / 10).padStart(2, "0")} TND`;
  }
  return `${negative ? "-" : ""}${whole}.${String(rem).padStart(3, "0")} TND`;
}

/**
 * Parses `materials` prices under the confirmed rule:
 * Numeric amounts are ALREADY TND despite `"$"` / `"USD"` labels in Excel.
 * Strips currency symbols as display labels ONLY — ZERO currency conversion —
 * and preserves the original source value & symbol for audit metadata.
 */
export function parseMaterialsTndPreserveLabel(rawInput: string): {
  millimes: number | null;
  sourceCurrencySymbol: string | null;
  sourcePriceRaw: string;
  audit: CurrencyAuditMeta;
  error?: string;
} {
  const sourcePriceRaw = rawInput.trim();
  const hasDollar = /\$|\busd\b/i.test(sourcePriceRaw);
  const hasTnd = /\b(tnd|dt|dinar|dinars)\b/i.test(sourcePriceRaw);
  const sourceCurrencySymbol = hasDollar ? "$" : hasTnd ? "TND" : null;

  const numericOnly = sourcePriceRaw
    .replace(/\$/g, "")
    .replace(/\busd\b/gi, "")
    .trim();

  const parsed = parseTndToMillimes(numericOnly);
  const note = hasDollar
    ? "Source had '$' label — treated as TND directly with zero currency conversion."
    : hasTnd
    ? "Source labeled in TND — preserved exactly."
    : "Numeric amount preserved as TND (exact millimes, zero conversion).";

  return {
    millimes: parsed.millimes,
    sourceCurrencySymbol,
    sourcePriceRaw,
    audit: {
      sourcePriceRaw,
      sourceCurrencySymbol,
      conversionApplied: false,
      note,
    },
    error: parsed.error,
  };
}

/**
 * Calculates landed cost & effective unit cost for a Supplier Price Catalogue item.
 * - Shipping is a fixed fee charged ONCE per supplier order regardless of quantity.
 * - Bulk pricing applies ONLY when `quantity === requiredQuantity` (`exact-quantity: 10`),
 *   NEVER to 9, 11, 20, 30, or any other quantity.
 */
export function calculateLandedCost(
  standardUnitPriceMillimes: number,
  quantity: number,
  shippingFeeMillimes: number,
  bulkRule?: { requiredQuantity: number; bulkUnitPriceMillimes: number } | null,
): LandedCostComparisonRow {
  const safeQty = Math.max(1, Math.round(quantity));
  const safeShipping = Math.max(0, Math.round(shippingFeeMillimes));
  const bulkApplied = Boolean(bulkRule && safeQty === bulkRule.requiredQuantity);
  const unitPriceMillimes = bulkApplied && bulkRule
    ? bulkRule.bulkUnitPriceMillimes
    : standardUnitPriceMillimes;
  const itemsSubtotalMillimes = unitPriceMillimes * safeQty;
  const landedTotalMillimes = itemsSubtotalMillimes + safeShipping;
  const effectiveUnitCostMillimes = Math.round(landedTotalMillimes / safeQty);

  return {
    quantity: safeQty,
    bulkApplied,
    bulkRuleType: bulkRule ? "exact-quantity" : "none",
    unitPriceMillimes,
    itemsSubtotalMillimes,
    shippingFeeMillimes: safeShipping,
    landedTotalMillimes,
    effectiveUnitCostMillimes,
  };
}

function sanitizeFormulaLiteralStrings(formula: string): string {
  return formula
    .trim()
    .replace(/"(?:[^"]|"")*"/g, '"[STR]"')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[EMAIL]")
    .replace(/(?:https?:\/\/|www\.)\S+/gi, "[URL]")
    .replace(/\d{7,}/g, "[NUM]");
}

function extractSanitizedFormula(val: unknown): string | null {
  if (!val || typeof val !== "object") return null;
  const obj = val as Record<string, unknown>;
  if (typeof obj.formula === "string" && obj.formula.trim()) {
    return sanitizeFormulaLiteralStrings(obj.formula);
  }
  if (typeof obj.sharedFormula === "string" && obj.sharedFormula.trim()) {
    return `[shared:${sanitizeFormulaLiteralStrings(obj.sharedFormula)}]`;
  }
  return null;
}

function colLettersToIndex(letters: string): number {
  let result = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    result = result * 26 + (upper.charCodeAt(i) - 64);
  }
  return result; // 1-based
}

function parseRangeColumnIndex(address: string): number | undefined {
  const firstSegment = address.split(/[ ,]/)[0]?.trim() ?? "";
  const match = firstSegment.match(/^\$?([A-Za-z]+)/);
  if (!match) return undefined;
  return colLettersToIndex(match[1]);
}

function parseInlineListFormula(formula: string): string[] {
  const trimmed = formula.trim();
  const unquoted =
    trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2
      ? trimmed.slice(1, -1)
      : trimmed;
  // Split on commas or semicolons (some European locales store ';')
  const sep = unquoted.includes(",") ? "," : unquoted.includes(";") ? ";" : ",";
  return unquoted
    .split(sep)
    .map((item) => item.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
}

type ExcelWorksheetLike = {
  name: string;
  getCell: (row: number, col: number) => { value: unknown };
  rowCount: number;
  columnCount: number;
};

type ExcelWorkbookLike = {
  getWorksheet: (name: string) => ExcelWorksheetLike | undefined;
};

function resolveListValidation(
  formula: string,
  currentSheet: ExcelWorksheetLike,
  workbook: ExcelWorkbookLike,
): { options: string[]; unresolvedReason?: string } {
  const raw = formula.trim();
  if (!raw) return { options: [], unresolvedReason: "Empty validation formula" };

  // Inline quoted list like "\"Pending,Done\"" or literal "A,B,C"
  if ((raw.startsWith('"') && raw.endsWith('"')) || (!raw.includes("!") && !raw.includes("$") && raw.includes(","))) {
    const opts = parseInlineListFormula(raw);
    return { options: Array.from(new Set(opts)) };
  }

  // Range reference like "'My Sheet'!$A$1:$A$10", "Lists!$B$2:$B$5", "$Z$1:$Z$6", "A1:A10"
  const cleanFormula = raw.replace(/^=/, "").trim();
  const rangeMatch = cleanFormula.match(
    /^(?:(?:'((?:[^']|'')+)'|([^!]+))!)?\$?([A-Za-z]+)\$?(\d+)(?::\$?([A-Za-z]+)\$?(\d+))?$/,
  );

  if (!rangeMatch) {
    return {
      options: [],
      unresolvedReason: `Formula reference "${raw}" could not be resolved automatically (named range or dynamic formula).`,
    };
  }

  const sheetName = (rangeMatch[1]?.replace(/''/g, "'") ?? rangeMatch[2] ?? "").trim();
  const targetSheet = sheetName ? workbook.getWorksheet(sheetName) : currentSheet;
  if (!targetSheet) {
    return {
      options: [],
      unresolvedReason: `Referenced sheet "${sheetName}" was not found in this workbook.`,
    };
  }

  const startCol = colLettersToIndex(rangeMatch[3]);
  const startRow = Number(rangeMatch[4]);
  const endCol = rangeMatch[5] ? colLettersToIndex(rangeMatch[5]) : startCol;
  const endRow = rangeMatch[6] ? Number(rangeMatch[6]) : startRow;

  const maxCells = 500;
  let visited = 0;
  const seen = new Set<string>();
  const options: string[] = [];

  for (let r = Math.min(startRow, endRow); r <= Math.max(startRow, endRow); r += 1) {
    for (let c = Math.min(startCol, endCol); c <= Math.max(startCol, endCol); c += 1) {
      visited += 1;
      if (visited > maxCells) break;
      const cellVal = cellValueToString(targetSheet.getCell(r, c).value).text;
      if (cellVal && !seen.has(cellVal)) {
        seen.add(cellVal);
        options.push(cellVal);
      }
    }
    if (visited > maxCells) break;
  }

  if (options.length === 0) {
    return { options: [], unresolvedReason: `Referenced range "${raw}" contains no values.` };
  }
  return { options };
}

export function recognizeSheet(
  name: string,
  headers: string[],
): { role: KnownSheetRole; confidence: "high" | "medium" | "low" } {
  const normName = normalizeKey(name);

  // Exact name match first (handles all 11 expected sheet names)
  for (const role of ASSIGNABLE_ROLES) {
    if (role === "unknown") continue;
    const meta = SHEET_ROLE_CATALOG[role];
    if (meta.expectedSheetNames.some((expected) => normalizeKey(expected) === normName)) {
      return { role, confidence: "high" };
    }
  }

  // Partial sheet name match
  for (const role of ASSIGNABLE_ROLES) {
    if (role === "unknown") continue;
    const meta = SHEET_ROLE_CATALOG[role];
    if (
      meta.expectedSheetNames.some(
        (expected) =>
          normName.includes(normalizeKey(expected)) || normalizeKey(expected).includes(normName),
      ) &&
      normName.length >= 3
    ) {
      return { role, confidence: "medium" };
    }
  }

  // Header-signature fallback for renamed sheets
  const normHeaders = new Set(headers.map(normalizeKey).filter(Boolean));
  if (
    normHeaders.has("owner") &&
    (normHeaders.has("deliverable") || normHeaders.has("posting status") || normHeaders.has("order id"))
  ) {
    return { role: "orders", confidence: "high" };
  }

  let bestRole: KnownSheetRole = "unknown";
  let bestScore = 0;

  for (const role of ["orders", "income", "budget", "tasks", "crochet-inventory", "materials"] as KnownSheetRole[]) {
    const meta = SHEET_ROLE_CATALOG[role];
    let score = 0;
    for (const field of meta.fields) {
      const matched = field.aliases.some((alias) => normHeaders.has(normalizeKey(alias)));
      if (matched) score += field.required ? 2 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestRole = role;
    }
  }

  if (bestScore >= 4) return { role: bestRole, confidence: "medium" };
  if (bestScore >= 3) return { role: bestRole, confidence: "low" };
  return { role: "unknown", confidence: "low" };
}

export function autoMapColumns(sheet: ParsedSheet, role: KnownSheetRole): Record<string, string> {
  const meta = SHEET_ROLE_CATALOG[role];
  const map: Record<string, string> = {};
  const usedHeaders = new Set<string>();
  const normHeaders = sheet.headers.map((h) => ({ raw: h, norm: normalizeKey(h) }));

  // Pass 1: exact normalized match against aliases
  for (const field of meta.fields) {
    const normAliases = field.aliases.map(normalizeKey);
    const exact = normHeaders.find(
      (h) => !usedHeaders.has(h.raw) && h.norm && normAliases.includes(h.norm),
    );
    if (exact) {
      map[field.key] = exact.raw;
      usedHeaders.add(exact.raw);
    }
  }

  // Pass 2: safe substring match for remaining unmapped fields
  for (const field of meta.fields) {
    if (map[field.key]) continue;
    const normAliases = field.aliases.map(normalizeKey).filter((a) => a.length >= 4);
    const partial = normHeaders.find(
      (h) =>
        !usedHeaders.has(h.raw) &&
        h.norm.length >= 3 &&
        normAliases.some((a) => h.norm.includes(a) || a.includes(h.norm)),
    );
    if (partial) {
      map[field.key] = partial.raw;
      usedHeaders.add(partial.raw);
    }
  }

  return map;
}

/**
 * Parses an ArrayBuffer / Uint8Array of an .xlsx / .xlsm workbook locally.
 * Dynamically imports `exceljs` to keep initial app load fast.
 */
export async function parseExcelBuffer(
  data: ArrayBuffer | Uint8Array,
  fileName: string,
  fileSizeBytes?: number,
): Promise<ParsedWorkbook> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xls")) {
    throw new Error(
      "Legacy binary .xls format is not supported by the browser-safe ExcelJS parser. Please re-save your workbook as .xlsx in Excel, LibreOffice Calc, or Google Sheets and try again.",
    );
  }
  if (!lower.endsWith(".xlsx") && !lower.endsWith(".xlsm")) {
    throw new Error(
      `Unsupported file type "${fileName}". Please select an .xlsx Excel workbook.`,
    );
  }

  const ExcelJSModule = await import("exceljs");
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;
  const workbook = new ExcelJS.Workbook();

  const arrayBuffer =
    data instanceof Uint8Array
      ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
      : data;

  await workbook.xlsx.load(arrayBuffer as ArrayBuffer);

  const warnings: string[] = [];
  const isMacroEnabled = lower.endsWith(".xlsm");
  if (isMacroEnabled) {
    warnings.push(
      "This workbook is macro-enabled (.xlsm). Only worksheet data and validation rules are read; macros are ignored for safety.",
    );
  }

  const sheets: ParsedSheet[] = [];

  workbook.worksheets.forEach((worksheet, idx) => {
    // STRICT EXCLUSION: never read cells, headers, formulas, or validations from the 'web' sheet
    if (normalizeKey(worksheet.name) === "web") {
      sheets.push({
        name: worksheet.name,
        index: idx,
        isEmpty: true,
        headerRowIndex: 0,
        headers: [],
        rows: [],
        rawRowCount: 0,
        dataRowCount: 0,
        validations: [],
        columnOptions: {},
        detectedRole: "web",
        confidence: "high",
        recommendedTarget: "EXCLUDED — never parsed or imported",
        mappingStatus: "needs-design",
        notes: ["Excluded by policy: zero cells, formulas, or contents were read from this sheet."],
      });
      return;
    }

    const rowCount = worksheet.rowCount || 0;
    const colCount = worksheet.columnCount || 0;
    const sheetNotes: string[] = [];

    if (rowCount === 0 || colCount === 0) {
      const { role, confidence } = recognizeSheet(worksheet.name, []);
      const meta = SHEET_ROLE_CATALOG[role];
      sheets.push({
        name: worksheet.name,
        index: idx,
        isEmpty: true,
        headerRowIndex: 0,
        headers: [],
        rows: [],
        rawRowCount: 0,
        dataRowCount: 0,
        validations: [],
        columnOptions: {},
        detectedRole: role,
        confidence,
        recommendedTarget: meta.recommendedTarget,
        mappingStatus: meta.mappingStatus,
        notes: ["Sheet is empty (no rows or columns detected)."],
      });
      return;
    }

    // Read candidate header rows (inspect first 8 non-empty rows to skip single-cell title banners)
    let headerRowIndex = 0;
    let firstNonEmptyRow = 0;
    let firstNonEmptyCount = 0;

    const maxScan = Math.min(rowCount, 10);
    for (let r = 1; r <= maxScan; r += 1) {
      const row = worksheet.getRow(r);
      let nonEmpty = 0;
      for (let c = 1; c <= colCount; c += 1) {
        const str = cellValueToString(row.getCell(c).value).text;
        if (str) nonEmpty += 1;
      }
      if (nonEmpty > 0 && firstNonEmptyRow === 0) {
        firstNonEmptyRow = r;
        firstNonEmptyCount = nonEmpty;
      }
      if (nonEmpty >= 2) {
        headerRowIndex = r;
        break;
      }
    }

    if (headerRowIndex === 0) {
      headerRowIndex = firstNonEmptyRow;
    } else if (firstNonEmptyRow > 0 && firstNonEmptyRow < headerRowIndex && firstNonEmptyCount === 1) {
      sheetNotes.push(
        `Skipped single-cell banner on row ${firstNonEmptyRow}; detected header row on row ${headerRowIndex}.`,
      );
    }

    if (headerRowIndex === 0) {
      const { role, confidence } = recognizeSheet(worksheet.name, []);
      const meta = SHEET_ROLE_CATALOG[role];
      sheets.push({
        name: worksheet.name,
        index: idx,
        isEmpty: true,
        headerRowIndex: 0,
        headers: [],
        rows: [],
        rawRowCount: rowCount,
        dataRowCount: 0,
        validations: [],
        columnOptions: {},
        detectedRole: role,
        confidence,
        recommendedTarget: meta.recommendedTarget,
        mappingStatus: meta.mappingStatus,
        notes: ["Sheet contains only empty cells."],
      });
      return;
    }

    // Determine effective column width including any non-empty cells below header row
    let maxUsedCol = 0;
    for (let r = headerRowIndex; r <= rowCount; r += 1) {
      const row = worksheet.getRow(r);
      const rowLen = Math.max(row.cellCount || 0, colCount);
      for (let c = 1; c <= rowLen; c += 1) {
        if (cellValueToString(row.getCell(c).value).text) {
          if (c > maxUsedCol) maxUsedCol = c;
        }
      }
    }

    // Build deduplicated header list
    const headerRow = worksheet.getRow(headerRowIndex);
    const seenHeaders = new Map<string, number>();
    const headers: string[] = [];
    for (let c = 1; c <= maxUsedCol; c += 1) {
      const rawHeader = cellValueToString(headerRow.getCell(c).value).text;
      const base = rawHeader || `Column ${c}`;
      const count = seenHeaders.get(base) ?? 0;
      seenHeaders.set(base, count + 1);
      headers.push(count === 0 ? base : `${base} (${count + 1})`);
    }

    if (Array.from(seenHeaders.values()).some((n) => n > 1)) {
      sheetNotes.push("Duplicate header names were detected and disambiguated with suffixes.");
    }

    // Parse data rows & collect sanitized formula shape summaries (zero literal PII)
    const rows: ParsedRow[] = [];
    const formulaMap = new Map<string, { count: number; patterns: Set<string> }>();
    let formulaWarningCount = 0;
    for (let r = headerRowIndex + 1; r <= rowCount; r += 1) {
      const row = worksheet.getRow(r);
      const rawCells: string[] = [];
      const values: Record<string, string> = {};
      let hasAnyValue = false;

      for (let c = 1; c <= headers.length; c += 1) {
        const cellVal = row.getCell(c).value;
        const headerName = headers[c - 1];
        const formulaShape = extractSanitizedFormula(cellVal);
        if (formulaShape) {
          let entry = formulaMap.get(headerName);
          if (!entry) {
            entry = { count: 0, patterns: new Set<string>() };
            formulaMap.set(headerName, entry);
          }
          entry.count += 1;
          if (entry.patterns.size < 5) {
            entry.patterns.add(formulaShape);
          }
        }
        const res = cellValueToString(cellVal);
        if (res.warning) formulaWarningCount += 1;
        if (res.text) hasAnyValue = true;
        rawCells.push(res.text);
        values[headerName] = res.text;
      }

      if (hasAnyValue) {
        rows.push({
          rowNumber: r,
          values,
          rawCells,
        });
      }
    }

    const formulaSummaries: Record<string, FormulaSummary> = {};
    formulaMap.forEach((info, headerName) => {
      formulaSummaries[headerName] = {
        count: info.count,
        patterns: Array.from(info.patterns),
      };
    });

    if (formulaWarningCount > 0) {
      sheetNotes.push(
        `${formulaWarningCount} formula cell(s) had errors or no cached result value.`,
      );
    }

    // Extract Excel Data Validation rules & dropdown option lists
    const validations: DataValidationRule[] = [];
    const columnOptionsMap = new Map<string, Set<string>>();
    const seenValidationKeys = new Set<string>();

    const dvModel = (
      worksheet as unknown as {
        dataValidations?: {
          model?: Record<
            string,
            {
              type?: string;
              operator?: string;
              allowBlank?: boolean;
              formulae?: unknown[];
              promptTitle?: string;
              prompt?: string;
            }
          >;
        };
      }
    ).dataValidations?.model;

    if (dvModel && typeof dvModel === "object") {
      for (const [address, rule] of Object.entries(dvModel)) {
        if (!rule || !rule.type) continue;
        const rawFormula =
          Array.isArray(rule.formulae) && rule.formulae.length > 0
            ? String(rule.formulae[0] ?? "")
            : undefined;
        const colIdx = parseRangeColumnIndex(address);
        const headerName =
          colIdx && colIdx >= 1 && colIdx <= headers.length ? headers[colIdx - 1] : undefined;

        let options: string[] = [];
        let unresolvedReason: string | undefined;

        if (rule.type === "list" && rawFormula) {
          const resolved = resolveListValidation(rawFormula, worksheet, workbook);
          options = resolved.options;
          unresolvedReason = resolved.unresolvedReason;
        }

        const dedupeKey = `${headerName ?? address}|${rule.type}|${rawFormula ?? ""}`;
        if (!seenValidationKeys.has(dedupeKey)) {
          seenValidationKeys.add(dedupeKey);
          validations.push({
            address,
            type: rule.type,
            operator: rule.operator,
            allowBlank: rule.allowBlank,
            options,
            rawFormula,
            unresolvedReason,
            promptTitle: rule.promptTitle,
            prompt: rule.prompt,
            columnIndex: colIdx,
            headerName,
          });
        }

        if (headerName && options.length > 0) {
          let set = columnOptionsMap.get(headerName);
          if (!set) {
            set = new Set<string>();
            columnOptionsMap.set(headerName, set);
          }
          options.forEach((opt) => set!.add(opt));
        }
      }
    }

    const columnOptions: Record<string, string[]> = {};
    columnOptionsMap.forEach((set, header) => {
      columnOptions[header] = Array.from(set);
    });

    const { role, confidence } = recognizeSheet(worksheet.name, headers);
    const meta = SHEET_ROLE_CATALOG[role];

    sheets.push({
      name: worksheet.name,
      index: idx,
      isEmpty: rows.length === 0 && headers.length === 0,
      headerRowIndex,
      headers,
      rows,
      rawRowCount: Math.max(0, rowCount - headerRowIndex),
      dataRowCount: rows.length,
      validations,
      columnOptions,
      formulaSummaries,
      detectedRole: role,
      confidence,
      recommendedTarget: meta.recommendedTarget,
      mappingStatus: meta.mappingStatus,
      notes: sheetNotes,
    });
  });

  if (sheets.length === 0) {
    warnings.push("Workbook contains no worksheets.");
  }

  return {
    fileName,
    fileSizeBytes: fileSizeBytes ?? arrayBuffer.byteLength,
    parsedAt: new Date().toISOString(),
    sheetCount: sheets.length,
    sheets,
    warnings,
    isMacroEnabled,
  };
}

export async function parseExcelFile(file: File): Promise<ParsedWorkbook> {
  const buffer = await file.arrayBuffer();
  return parseExcelBuffer(buffer, file.name, file.size);
}

/**
 * Loads a READ-ONLY snapshot of existing IndexedDB tables solely for
 * duplicate and linkable-record detection. Performs zero mutations.
 */
export async function loadExistingDbSnapshot(): Promise<ExistingDbSnapshot> {
  const [
    customers,
    orders,
    products,
    suppliers,
    yarnLots,
    tasks,
    transactions,
    budgets,
    wishlistItems,
  ] = await Promise.all([
    db.customers.toArray(),
    db.orders.toArray(),
    db.products.toArray(),
    db.suppliers.toArray(),
    db.yarnLots.toArray(),
    db.tasks.toArray(),
    db.transactions.toArray(),
    db.budgets.toArray(),
    db.wishlistItems.toArray(),
  ]);

  return {
    loadedAt: new Date().toISOString(),
    customers,
    orders,
    products,
    suppliers,
    yarnLots,
    tasks,
    transactions,
    budgets,
    wishlistItems,
  };
}

export function createEmptyDbSnapshot(): ExistingDbSnapshot {
  return {
    loadedAt: new Date().toISOString(),
    customers: [],
    orders: [],
    products: [],
    suppliers: [],
    yarnLots: [],
    tasks: [],
    transactions: [],
    budgets: [],
    wishlistItems: [],
  };
}

function emptyCounts(): ClassificationCounts {
  return {
    total: 0,
    newCount: 0,
    linkableCount: 0,
    possibleDuplicateCount: 0,
    needsReviewCount: 0,
    invalidCount: 0,
    unmappableCount: 0,
  };
}

function bumpCount(counts: ClassificationCounts, classification: RecordClassification) {
  counts.total += 1;
  switch (classification) {
    case "new":
      counts.newCount += 1;
      break;
    case "linkable":
      counts.linkableCount += 1;
      break;
    case "possible-duplicate":
      counts.possibleDuplicateCount += 1;
      break;
    case "needs-review":
      counts.needsReviewCount += 1;
      break;
    case "invalid":
      counts.invalidCount += 1;
      break;
    case "unmappable":
      counts.unmappableCount += 1;
      break;
  }
}

function classifyCustomerMatch(
  rawName: string,
  existingCustomers: Customer[],
  intraSheetNames: Map<string, string[]>,
  extraSignals?: { phone?: string; email?: string; instagram?: string },
): {
  status: "new" | "linkable" | "possible-duplicate" | "needs-review" | "missing";
  note?: string;
} {
  const trimmed = rawName.trim();
  if (!trimmed) return { status: "missing", note: "Customer (Owner) is blank." };

  const norm = normalizeKey(trimmed);
  const digits = normalizePhone(extraSignals?.phone || trimmed);
  const ig = normalizeInstagram(extraSignals?.instagram || trimmed);
  const emailLower = (extraSignals?.email || (trimmed.includes("@") ? trimmed : ""))
    .trim()
    .toLowerCase();

  // Check exact name match against existing DB customers (read-only)
  const nameMatches = existingCustomers.filter((c) => normalizeKey(c.name) === norm);

  // Check exact contact matches (phone / email / Instagram)
  const contactMatches = existingCustomers.filter(
    (c) =>
      (emailLower && c.email && c.email.trim().toLowerCase() === emailLower) ||
      (digits.length >= 7 && c.phone && normalizePhone(c.phone) === digits) ||
      (ig.length >= 3 && c.instagram && normalizeInstagram(c.instagram) === ig),
  );

  // Conflict rule: phone/email/handle matches an existing customer whose NAME conflicts!
  const conflictingByContact = contactMatches.find((c) => normalizeKey(c.name) !== norm);
  if (conflictingByContact) {
    return {
      status: "needs-review",
      note: `Identity conflict: phone/email/handle matches existing customer "${conflictingByContact.name}", but row name is "${trimmed}". Manual review required — never auto-linked.`,
    };
  }

  // Conflict rule: exact name match exists, check if provided contact info conflicts with it
  if (nameMatches.length === 1) {
    const matched = nameMatches[0];
    const phoneConflict = Boolean(
      extraSignals?.phone?.trim() &&
        digits.length >= 7 &&
        matched.phone &&
        normalizePhone(matched.phone) !== digits,
    );
    const emailConflict = Boolean(
      extraSignals?.email?.trim() &&
        emailLower &&
        matched.email &&
        matched.email.trim().toLowerCase() !== emailLower,
    );
    const igConflict = Boolean(
      extraSignals?.instagram?.trim() &&
        ig.length >= 3 &&
        matched.instagram &&
        normalizeInstagram(matched.instagram) !== ig,
    );
    if (phoneConflict || emailConflict || igConflict) {
      return {
        status: "needs-review",
        note: `Identity conflict with existing customer "${matched.name}": matching name but conflicting contact info. Manual review required.`,
      };
    }
    return {
      status: "linkable",
      note: `Matches confirmed existing customer "${matched.name}" (read-only check; never auto-merged).`,
    };
  }

  if (nameMatches.length > 1) {
    return {
      status: "needs-review",
      note: `Ambiguous match: ${nameMatches.length} existing customers share name "${trimmed}". Manual review required.`,
    };
  }

  // Fuzzy similarity NEVER auto-links — always triggers review.
  const fuzzyExisting = existingCustomers.find((c) => {
    const cNorm = normalizeKey(c.name);
    return (
      cNorm.length >= 3 &&
      norm.length >= 3 &&
      (cNorm.includes(norm) || norm.includes(cNorm))
    );
  });
  if (fuzzyExisting) {
    return {
      status: "needs-review",
      note: `Similar name to existing customer "${fuzzyExisting.name}" — manual review required (never auto-merged on vague similarity).`,
    };
  }

  // Intra-sheet casing/whitespace variants (e.g. "Sarra" vs "sarra ")
  const variants = intraSheetNames.get(norm) ?? [];
  if (variants.length > 1) {
    return {
      status: "possible-duplicate",
      note: `Multiple spelling/casing variants in sheet: ${variants.map((v) => `"${v}"`).join(", ")}.`,
    };
  }

  return { status: "new" };
}

function classifySupplierMatch(
  rawSupplier: string,
  rawContact: string,
  existingSuppliers: Supplier[],
): {
  status: "new" | "linkable" | "needs-review" | "missing";
  note?: string;
} {
  const trimmed = rawSupplier.trim();
  if (!trimmed) return { status: "missing", note: "Supplier name is blank." };

  const norm = normalizeKey(trimmed);
  const contactTrimmed = rawContact.trim();
  const digits = normalizePhone(contactTrimmed);
  const ig = normalizeInstagram(contactTrimmed);
  const emailLower = contactTrimmed.includes("@") ? contactTrimmed.toLowerCase() : "";

  const nameMatches = existingSuppliers.filter((s) => normalizeKey(s.name) === norm);

  // Conflict: contact matches a DIFFERENT supplier name
  const contactConflict = existingSuppliers.find(
    (s) =>
      normalizeKey(s.name) !== norm &&
      ((emailLower && s.email && s.email.trim().toLowerCase() === emailLower) ||
        (digits.length >= 7 && s.phone && normalizePhone(s.phone) === digits) ||
        (ig.length >= 3 && s.instagram && normalizeInstagram(s.instagram) === ig)),
  );
  if (contactConflict) {
    return {
      status: "needs-review",
      note: `Supplier conflict: contact info matches existing supplier "${contactConflict.name}", not "${trimmed}". Manual review required.`,
    };
  }

  if (nameMatches.length === 1) {
    const existing = nameMatches[0];
    const phoneConflict = Boolean(
      digits.length >= 7 && existing.phone && normalizePhone(existing.phone) !== digits,
    );
    const emailConflict = Boolean(
      emailLower && existing.email && existing.email.trim().toLowerCase() !== emailLower,
    );
    const igConflict = Boolean(
      ig.length >= 3 && existing.instagram && normalizeInstagram(existing.instagram) !== ig,
    );
    if (phoneConflict || emailConflict || igConflict) {
      return {
        status: "needs-review",
        note: `Supplier conflict with "${existing.name}": existing contact details differ. Never overwritten automatically.`,
      };
    }
    return {
      status: "linkable",
      note: `Matches existing supplier "${existing.name}" (non-destructive, fill-blank-only).`,
    };
  }

  if (nameMatches.length > 1) {
    return {
      status: "needs-review",
      note: `Ambiguous match: ${nameMatches.length} existing suppliers share name "${trimmed}".`,
    };
  }

  return { status: "new", note: `New supplier "${trimmed}" (preview only).` };
}

function interpretDoneFlag(rawDone: string): OrderItemCompletionStatus {
  const norm = rawDone.trim().toLowerCase();
  if (["yes", "y", "true", "1", "oui"].includes(norm)) return "completed-packaged-delivered";
  if (["no", "n", "false", "0", "non"].includes(norm)) return "not-fully-completed";
  return "unknown";
}

function interpretItemProductionStatus(rawStatus: string): OrderItemProductionStatus {
  const norm = normalizeKey(rawStatus);
  if (norm === "not started") return "not-started";
  if (norm === "in progress") return "in-progress";
  if (norm === "blocked") return "blocked";
  if (norm === "completed") return "completed";
  return "unknown";
}

function interpretItemPostingStatus(rawPosting: string): OrderItemPostingStatus {
  const norm = rawPosting.trim().toLowerCase();
  if (["yes", "y", "true", "oui"].includes(norm)) return "yes";
  if (["no", "n", "false", "non"].includes(norm)) return "no";
  return "unknown";
}

function looksLikeValidIsoDate(raw: string): boolean {
  if (!raw.trim()) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    const d = new Date(`${raw.trim()}T00:00:00Z`);
    return !Number.isNaN(d.getTime());
  }
  const d = new Date(raw.trim());
  return !Number.isNaN(d.getTime());
}

/**
 * Analyzes a parsed sheet read-only with the user's current role & column mapping.
 */
export function analyzeSheetPreview(
  sheet: ParsedSheet,
  role: KnownSheetRole,
  columnMap: Record<string, string>,
  existingDb: ExistingDbSnapshot,
): SheetAnalysis {
  const meta = SHEET_ROLE_CATALOG[role];
  const mappedHeaders = new Set(Object.values(columnMap).filter(Boolean));
  const unmappedColumns = sheet.headers.filter((h) => !mappedHeaders.has(h));
  const sheetWarnings: string[] = [...sheet.notes];
  const counts = emptyCounts();
  const analyzedRows: AnalyzedRow[] = [];

  if (sheet.isEmpty || sheet.dataRowCount === 0) {
    return {
      sheetName: sheet.name,
      role,
      mappingStatus: meta.mappingStatus,
      recommendedTarget: meta.recommendedTarget,
      columnMap,
      unmappedColumns,
      rows: [],
      counts,
      sheetWarnings,
    };
  }

  // Sheets without a DB v7 target schema yet
  if (meta.mappingStatus === "needs-design" || meta.fields.length === 0) {
    sheetWarnings.push(meta.description);
    for (const row of sheet.rows) {
      const previewParts = sheet.headers
        .slice(0, 3)
        .map((h) => row.values[h])
        .filter(Boolean);
      const item: AnalyzedRow = {
        rowNumber: row.rowNumber,
        classification: "unmappable",
        summaryTitle: previewParts[0] || `Row ${row.rowNumber}`,
        summarySubtitle: previewParts.slice(1).join(" · ") || "Preserved for Phase 2 design",
        mapped: {},
        rawOriginal: { ...row.values },
        warnings: ["Target Loopi Studio table not yet designed in DB v7."],
        errors: [],
      };
      bumpCount(counts, item.classification);
      analyzedRows.push(item);
    }
    return {
      sheetName: sheet.name,
      role,
      mappingStatus: meta.mappingStatus,
      recommendedTarget: meta.recommendedTarget,
      columnMap,
      unmappedColumns,
      rows: analyzedRows,
      counts,
      sheetWarnings,
    };
  }

  // Dedicated `orders` grouping & interpretation logic
  if (role === "orders") {
    const intraOwnerVariants = new Map<string, Set<string>>();
    for (const row of sheet.rows) {
      const rawOwner = columnMap.owner ? row.values[columnMap.owner] ?? "" : "";
      if (!rawOwner.trim()) continue;
      const norm = normalizeKey(rawOwner);
      let set = intraOwnerVariants.get(norm);
      if (!set) {
        set = new Set<string>();
        intraOwnerVariants.set(norm, set);
      }
      set.add(rawOwner);
    }
    const intraOwnerMap = new Map<string, string[]>();
    intraOwnerVariants.forEach((set, k) => intraOwnerMap.set(k, Array.from(set)));

    const groups = new Map<string, GroupedOrderPreview>();
    let unnumberedXOrderCount = 0;
    let missingPriceRows = 0;
    let ambiguousDoneRows = 0;
    let unrecognizedProductionStatusRows = 0;
    let unrecognizedPostingStatusRows = 0;

    if (!columnMap.orderId) {
      sheetWarnings.push("No column mapped to 'order id' — each row will preview as a separate order.");
    }
    sheetWarnings.push(
      "Status, posting status, and done are preserved independently on EACH individual order item. Mixed YES/NO item values are never aggregated and overall order delivery/cancellation status is never inferred.",
    );
    sheetWarnings.push(
      "Orders sheet has no guaranteed order/delivery/payment dates. No dates or order numbers are invented.",
    );
    sheetWarnings.push(
      "Deliverable totals are item price sums only. Payment status is NOT assumed paid and orders are NOT auto-reconciled with the income sheet.",
    );

    for (const row of sheet.rows) {
      const taskItem = (columnMap.task ? row.values[columnMap.task] : "") ?? "";
      const ownerRaw = (columnMap.owner ? row.values[columnMap.owner] : "") ?? "";
      const statusRaw = (columnMap.status ? row.values[columnMap.status] : "") ?? "";
      const postingRaw = (columnMap.postingStatus ? row.values[columnMap.postingStatus] : "") ?? "";
      const deliverableRaw = (columnMap.deliverable ? row.values[columnMap.deliverable] : "") ?? "";
      const notesRaw = (columnMap.notes ? row.values[columnMap.notes] : "") ?? "";
      const doneRaw = (columnMap.done ? row.values[columnMap.done] : "") ?? "";
      const orderIdRaw = (columnMap.orderId ? row.values[columnMap.orderId] : "") ?? "";

      const rowWarnings: string[] = [];
      const rowErrors: string[] = [];

      if (!taskItem.trim()) {
        rowErrors.push("Missing ordered item (Task).");
      }

      // Read optional unmapped contact columns for conflict-aware customer identity checks
      const extraPhoneHeader = sheet.headers.find((h) => /\b(phone|tel|mobile|whatsapp)\b/i.test(h));
      const extraEmailHeader = sheet.headers.find((h) => /\b(email|mail)\b/i.test(h));
      const extraIgHeader = sheet.headers.find((h) => /\b(instagram|ig|handle)\b/i.test(h));
      const customerMatch = classifyCustomerMatch(
        ownerRaw,
        existingDb.customers,
        intraOwnerMap,
        {
          phone: extraPhoneHeader ? row.values[extraPhoneHeader] : undefined,
          email: extraEmailHeader ? row.values[extraEmailHeader] : undefined,
          instagram: extraIgHeader ? row.values[extraIgHeader] : undefined,
        },
      );
      if (customerMatch.status === "missing") {
        rowWarnings.push("Owner (customer) is blank — manual review required.");
      } else if (
        (customerMatch.status === "possible-duplicate" || customerMatch.status === "needs-review") &&
        customerMatch.note
      ) {
        rowWarnings.push(customerMatch.note);
      }

      const notePlacementStatus: NotePlacementStatus = notesRaw.trim()
        ? "pending-review"
        : "none";
      if (notePlacementStatus === "pending-review") {
        rowWarnings.push(
          `Notes preserved verbatim with row location (${sheet.name} row ${row.rowNumber}, order id "${orderIdRaw.trim() || "(blank)"}") — placement pending review (do not assume item-level or order-level).`,
        );
      }

      const parsedPrice = parseTndToMillimes(deliverableRaw);
      if (!deliverableRaw.trim()) {
        missingPriceRows += 1;
        rowWarnings.push("Deliverable price is missing (kept null — not set to 0).");
      } else if (parsedPrice.error) {
        missingPriceRows += 1;
        rowWarnings.push(parsedPrice.error);
      }

      const productionStatus = interpretItemProductionStatus(statusRaw);
      if (statusRaw.trim() && productionStatus === "unknown") {
        unrecognizedProductionStatusRows += 1;
        rowWarnings.push(
          `Unrecognized item Status "${statusRaw}" (expected Not started, In progress, Blocked, or Completed). Raw value preserved.`,
        );
      }

      const postingState = interpretItemPostingStatus(postingRaw);
      if (postingRaw.trim() && postingState === "unknown") {
        unrecognizedPostingStatusRows += 1;
        rowWarnings.push(
          `Unrecognized item posting status "${postingRaw}" (expected yes or no). Raw value preserved.`,
        );
      }

      const completionState = interpretDoneFlag(doneRaw);
      if (doneRaw.trim() && completionState === "unknown") {
        ambiguousDoneRows += 1;
        rowWarnings.push(
          `Unrecognized item done value "${doneRaw}" (expected YES or NO). Raw value preserved.`,
        );
      }

      const trimmedOrderId = orderIdRaw.trim();
      const isUnnumberedLegacyX = trimmedOrderId.toLowerCase() === "x";
      const isBlankOrderId = trimmedOrderId === "";

      let internalPreviewKey: string;
      if (isUnnumberedLegacyX) {
        unnumberedXOrderCount += 1;
        const hash = stableShortHash(`${sheet.name}|${row.rowNumber}|${ownerRaw}|${taskItem}`);
        internalPreviewKey = `legacy-x-r${row.rowNumber}-${hash}`;
        rowWarnings.push(
          `Original order id is "${trimmedOrderId}" (real unnumbered order). Assigned distinct internal identity ${internalPreviewKey}.`,
        );
      } else if (isBlankOrderId) {
        const hash = stableShortHash(`${sheet.name}|${row.rowNumber}|${ownerRaw}|${taskItem}`);
        internalPreviewKey = `legacy-blank-r${row.rowNumber}-${hash}`;
        rowWarnings.push(
          `Order id is blank. Kept as distinct order with preview identity ${internalPreviewKey}.`,
        );
      } else {
        internalPreviewKey = `legacy-id-${trimmedOrderId}`;
      }

      const existingOrder =
        !isUnnumberedLegacyX && !isBlankOrderId
          ? existingDb.orders.find(
              (o) => normalizeKey(o.orderNumber) === normalizeKey(trimmedOrderId),
            )
          : undefined;

      let rowClassification: RecordClassification;
      if (rowErrors.length > 0) {
        rowClassification = "invalid";
      } else if (customerMatch.status === "needs-review") {
        rowClassification = "needs-review";
      } else if (existingOrder) {
        rowClassification = "linkable";
      } else if (customerMatch.status === "possible-duplicate") {
        rowClassification = "possible-duplicate";
      } else if (customerMatch.status === "linkable") {
        rowClassification = "linkable";
      } else if (
        customerMatch.status === "missing" ||
        notePlacementStatus === "pending-review" ||
        parsedPrice.error ||
        (statusRaw.trim() && productionStatus === "unknown") ||
        (postingRaw.trim() && postingState === "unknown") ||
        (doneRaw.trim() && completionState === "unknown")
      ) {
        rowClassification = "needs-review";
      } else {
        rowClassification = "new";
      }

      const analyzed: AnalyzedRow = {
        rowNumber: row.rowNumber,
        classification: rowClassification,
        summaryTitle: taskItem || "(Missing item)",
        summarySubtitle: `${ownerRaw || "(No customer)"} · order id: ${
          trimmedOrderId || "(blank)"
        } · Status: ${statusRaw || "—"} · posting: ${postingRaw || "—"} · done: ${doneRaw || "—"}`,
        mapped: {
          task: taskItem,
          owner: ownerRaw,
          status: statusRaw,
          postingStatus: postingRaw,
          deliverable: deliverableRaw,
          notes: notesRaw,
          done: doneRaw,
          orderId: trimmedOrderId,
        },
        rawOriginal: { ...row.values },
        warnings: rowWarnings,
        errors: rowErrors,
        matchedEntityLabel: existingOrder
          ? `Order #${existingOrder.orderNumber}`
          : customerMatch.note,
        moneyPreviewMillimes: parsedPrice.millimes,
        moneyPreviewField: "Deliverable",
        internalPreviewKey,
        originalOrderId: trimmedOrderId,
        notePlacementStatus,
      };
      bumpCount(counts, rowClassification);
      analyzedRows.push(analyzed);

      // Group into order preview (never aggregating item statuses or inferring order delivery)
      let group = groups.get(internalPreviewKey);
      if (!group) {
        group = {
          internalPreviewKey,
          originalOrderId: trimmedOrderId || "(blank)",
          isUnnumberedLegacyX,
          isBlankOrderId,
          ownerRaw,
          customerClassification: customerMatch.status,
          customerMatchNote: customerMatch.note,
          orderClassification: rowClassification,
          itemCount: 0,
          items: [],
          deliverableSumMillimes: 0,
          knownDeliverableSumMillimes: 0,
          hasMissingOrInvalidPrice: false,
          warnings: [],
          errors: [],
        };
        groups.set(internalPreviewKey, group);
      }

      group.items.push({
        rowNumber: row.rowNumber,
        sourceSheet: sheet.name,
        originalOrderId: trimmedOrderId || "(blank)",
        taskItem,
        deliverableRaw,
        priceMillimes: parsedPrice.millimes,
        originalProductionStatus: statusRaw,
        productionStatus,
        postingStatus: postingRaw,
        postingState,
        doneRaw,
        completionState,
        notes: notesRaw,
        notePlacementStatus,
        warnings: rowWarnings,
        errors: rowErrors,
        classification: rowClassification,
        rawOriginal: { ...row.values },
      });
      group.itemCount += 1;

      if (parsedPrice.millimes !== null) {
        group.knownDeliverableSumMillimes += parsedPrice.millimes;
      } else {
        group.hasMissingOrInvalidPrice = true;
      }
      if (group.items.length > 1) {
        // Check if grouped rows have mixed owners
        if (normalizeKey(group.ownerRaw) !== normalizeKey(ownerRaw)) {
          group.warnings.push(
            `Rows sharing order id "${trimmedOrderId}" have different Owner values ("${group.ownerRaw}" vs "${ownerRaw}").`,
          );
          group.orderClassification = "needs-review";
        }
      }
      if (rowErrors.length > 0) {
        group.errors.push(...rowErrors);
        group.orderClassification = "invalid";
      } else if (existingOrder && group.orderClassification !== "invalid") {
        group.orderClassification = "linkable";
      }
    }

    const groupedOrders = Array.from(groups.values()).map((g) => {
      if (g.hasMissingOrInvalidPrice) {
        g.deliverableSumMillimes = null;
      } else {
        g.deliverableSumMillimes = g.knownDeliverableSumMillimes;
      }
      if (g.isUnnumberedLegacyX) {
        g.warnings.push("Unnumbered legacy order (original order id = 'x') preserved separately.");
      }
      return g;
    });

    if (unnumberedXOrderCount > 0) {
      sheetWarnings.push(
        `${unnumberedXOrderCount} row(s) have order id = "x". Treated as separate real orders with unique internal preview identities (never discarded or merged).`,
      );
    }
    if (missingPriceRows > 0) {
      sheetWarnings.push(
        `${missingPriceRows} order row(s) have missing or unparseable Deliverable price values.`,
      );
    }
    if (unrecognizedProductionStatusRows > 0) {
      sheetWarnings.push(
        `${unrecognizedProductionStatusRows} order item(s) have unrecognized "Status" values (expected Not started, In progress, Blocked, or Completed).`,
      );
    }
    if (unrecognizedPostingStatusRows > 0) {
      sheetWarnings.push(
        `${unrecognizedPostingStatusRows} order item(s) have unrecognized "posting status" values (expected yes or no).`,
      );
    }
    if (ambiguousDoneRows > 0) {
      sheetWarnings.push(
        `${ambiguousDoneRows} order item(s) have unrecognized "done" values (expected YES or NO).`,
      );
    }

    return {
      sheetName: sheet.name,
      role,
      mappingStatus: meta.mappingStatus,
      recommendedTarget: meta.recommendedTarget,
      columnMap,
      unmappedColumns,
      rows: analyzedRows,
      counts,
      sheetWarnings,
      groupedOrders,
      unnumberedXOrderCount,
      groupedOrderCount: groupedOrders.length,
    };
  }

  // Generic row-level preview analysis for income, budget (monthly cash flow),
  // tasks, crochet-inventory (available-to-sell), and materials (supplier price catalogue)
  if (role === "income") {
    sheetWarnings.push(
      "Income entries are NOT auto-reconciled with the orders sheet. Missing dates remain unknown (never invented). Identical transactions produce review warnings and are NEVER auto-skipped.",
    );
  }
  if (role === "budget") {
    sheetWarnings.push(
      "Monthly cash flow rule: Beginning-of-month opening balances (monthlyCashBalances preview) are strictly separated from income, expenses, and budgets category limits. Actual expenses map to transactions (type: expense).",
    );
  }
  if (role === "crochet-inventory") {
    sheetWarnings.push(
      "Quantities represent currently available-to-sell finishedStock.quantityOnHand. Zero-stock rows are preserved cleanly; quantitySold and gifted counts are never invented.",
    );
  }
  if (role === "materials") {
    sheetWarnings.push(
      "Supplier Price Catalogue preview (suppliers + proposed supplierCatalogueItems) — NOT yarnLots inventory and NOT financial transactions. All numeric prices are already TND despite '$' labels (zero conversion). Shipping is fixed once per supplier order. Bulk discount applies at exact-quantity: 10 skeins ONLY.",
    );
  }

  const seenIncomeSignatures = new Map<string, number>();
  const seenExpenseSignatures = new Map<string, number>();
  let duplicateTxWarningCount = 0;
  let zeroStockCount = 0;
  let tndLabelOnlyCount = 0;

  const budgetCashFlowSummary: BudgetCashFlowSummary = {
    openingBalanceCount: 0,
    openingBalancesTotalMillimes: 0,
    openingBalancesUndatedCount: 0,
    expenseCount: 0,
    datedExpensesTotalMillimes: 0,
    undatedExpenseCount: 0,
    undatedExpensesTotalMillimes: 0,
    unknownTypeCount: 0,
    duplicateWarningCount: 0,
  };

  for (const row of sheet.rows) {
    const mapped: Record<string, string> = {};
    for (const field of meta.fields) {
      const col = columnMap[field.key];
      mapped[field.key] = col ? row.values[col] ?? "" : "";
    }

    const rowWarnings: string[] = [];
    const rowErrors: string[] = [];
    let matchedEntityLabel: string | undefined;
    let classification: RecordClassification = "new";
    let moneyPreviewMillimes: number | null = null;
    let moneyPreviewField: string | undefined;
    let currencyAudit: CurrencyAuditMeta | undefined;
    let cataloguePreview: SupplierCatalogueRowPreview | undefined;
    let cashFlowEntryType: CashFlowEntryType | undefined;
    let zeroStock: boolean | undefined;
    let duplicateTxWarning: string | undefined;
    let dateIsUnknown: boolean | undefined;

    for (const field of meta.fields) {
      if (field.required && !mapped[field.key]?.trim()) {
        rowErrors.push(`Missing required field: ${field.label}.`);
      }
      if (field.kind === "money" && mapped[field.key]?.trim() && role !== "materials") {
        const parsed = parseTndToMillimes(mapped[field.key]);
        if (parsed.error) {
          rowWarnings.push(parsed.error);
        } else if (moneyPreviewMillimes === null) {
          moneyPreviewMillimes = parsed.millimes;
          moneyPreviewField = field.label;
        }
      }
      if (field.kind === "date" && mapped[field.key]?.trim()) {
        if (!looksLikeValidIsoDate(mapped[field.key])) {
          rowWarnings.push(`Unrecognized date "${mapped[field.key]}" — remains unknown (no date invented).`);
          dateIsUnknown = true;
        }
      }
    }

    if (rowErrors.length > 0) {
      classification = "invalid";
    } else if (role === "income") {
      const amount = parseTndToMillimes(mapped.amount ?? "").millimes;
      const dateStr = (mapped.date ?? "").trim();
      const descNorm = normalizeKey(mapped.description ?? "");
      const hasValidDate = looksLikeValidIsoDate(dateStr);
      if (!hasValidDate) {
        dateIsUnknown = true;
        rowWarnings.push("Date is missing or unrecognized — kept unknown (never substituted with import date).");
      }

      const txSig = hasValidDate && amount !== null ? `${dateStr}|${amount}|${descNorm}` : "";
      const prevRow = txSig ? seenIncomeSignatures.get(txSig) : undefined;
      if (txSig && prevRow === undefined) {
        seenIncomeSignatures.set(txSig, row.rowNumber);
      }

      const dbDup = hasValidDate && amount !== null
        ? existingDb.transactions.find(
            (t) =>
              t.type === "income" &&
              t.amountMillimes === amount &&
              t.date === dateStr &&
              normalizeKey(t.description) === descNorm,
          )
        : undefined;

      if (dbDup || prevRow !== undefined) {
        duplicateTxWarningCount += 1;
        duplicateTxWarning = dbDup
          ? `Possible duplicate transaction (matches existing income tx on ${dbDup.date} for ${formatExactTndMillimes(dbDup.amountMillimes)}) — never auto-skipped; two identical transactions may be legitimate.`
          : `Possible duplicate transaction (matches row ${prevRow} in this sheet) — never auto-skipped; two identical transactions may be legitimate.`;
        rowWarnings.push(duplicateTxWarning);
        classification = "needs-review";
        matchedEntityLabel = dbDup
          ? `Review duplicate: existing tx (${dbDup.date})`
          : `Review duplicate: row ${prevRow}`;
      } else if (!hasValidDate) {
        classification = "needs-review";
      } else if (mapped.orderRef) {
        rowWarnings.push(`Has order ref "${mapped.orderRef}" — verify against orders to avoid double-counting.`);
        classification = "needs-review";
      }
    } else if (role === "budget") {
      const typeHint = normalizeKey(`${mapped.entryType ?? ""} ${mapped.category ?? ""} ${mapped.name ?? ""}`);
      const isOpeningBalance =
        /\b(opening|beginning|starting|initial|carryover|carry over|solde initial|solde ouverture|reste)\b/.test(
          typeHint,
        ) && !/\b(expense|spent|purchase|paid|cost|fee|bill)\b/.test(normalizeKey(mapped.entryType ?? ""));
      const isExplicitExpense = /\b(expense|spent|spending|cost|purchase|outflow|depense|dépense|fee|shipping|yarn|packaging|tool)\b/.test(
        typeHint,
      );

      if (isOpeningBalance) {
        cashFlowEntryType = "opening-balance";
      } else if (isExplicitExpense || (mapped.name && mapped.amount)) {
        cashFlowEntryType = "expense";
      } else {
        cashFlowEntryType = "unknown";
      }

      const amount = parseTndToMillimes(mapped.amount ?? "").millimes;
      const dateStr = (mapped.period ?? "").trim();
      const hasValidDate = looksLikeValidIsoDate(dateStr);
      if (!dateStr || !hasValidDate) {
        dateIsUnknown = true;
      }

      if (cashFlowEntryType === "opening-balance") {
        budgetCashFlowSummary.openingBalanceCount += 1;
        if (amount !== null) budgetCashFlowSummary.openingBalancesTotalMillimes += amount;
        if (!hasValidDate) {
          budgetCashFlowSummary.openingBalancesUndatedCount += 1;
          rowWarnings.push("Opening balance has no valid month/date — kept unknown (never invented).");
        }
        matchedEntityLabel = "monthlyCashBalances (opening balance — separate from income & expense)";
        if (rowWarnings.length > 0) classification = "needs-review";
      } else if (cashFlowEntryType === "expense") {
        budgetCashFlowSummary.expenseCount += 1;
        if (hasValidDate) {
          if (amount !== null) budgetCashFlowSummary.datedExpensesTotalMillimes += amount;
        } else {
          budgetCashFlowSummary.undatedExpenseCount += 1;
          if (amount !== null) budgetCashFlowSummary.undatedExpensesTotalMillimes += amount;
          rowWarnings.push("Expense date is missing or unrecognized — kept unknown (never substituted with import date).");
        }

        const descNorm = normalizeKey(mapped.name ?? "");
        const txSig = hasValidDate && amount !== null ? `${dateStr}|${amount}|${descNorm}` : "";
        const prevRow = txSig ? seenExpenseSignatures.get(txSig) : undefined;
        if (txSig && prevRow === undefined) {
          seenExpenseSignatures.set(txSig, row.rowNumber);
        }

        const dbDup = hasValidDate && amount !== null
          ? existingDb.transactions.find(
              (t) =>
                t.type === "expense" &&
                t.amountMillimes === amount &&
                t.date === dateStr &&
                normalizeKey(t.description) === descNorm,
            )
          : undefined;

        if (dbDup || prevRow !== undefined) {
          budgetCashFlowSummary.duplicateWarningCount += 1;
          duplicateTxWarningCount += 1;
          duplicateTxWarning = dbDup
            ? `Possible duplicate expense transaction (matches existing tx on ${dbDup.date} for ${formatExactTndMillimes(dbDup.amountMillimes)}) — never auto-skipped.`
            : `Possible duplicate expense transaction (matches row ${prevRow} in this sheet) — never auto-skipped.`;
          rowWarnings.push(duplicateTxWarning);
          classification = "needs-review";
          matchedEntityLabel = dbDup
            ? `Review duplicate: existing expense (${dbDup.date})`
            : `Review duplicate: row ${prevRow}`;
        } else {
          matchedEntityLabel = "transactions (type: expense)";
        }
      } else {
        budgetCashFlowSummary.unknownTypeCount += 1;
        classification = "needs-review";
        rowWarnings.push("Confirm whether row is an opening balance or an actual expense.");
      }
    } else if (role === "tasks") {
      const dup = existingDb.tasks.find(
        (t) => normalizeKey(t.title) === normalizeKey(mapped.title ?? ""),
      );
      if (dup) {
        classification = "possible-duplicate";
        matchedEntityLabel = `Existing task "${dup.title}"`;
      }
    } else if (role === "crochet-inventory") {
      const rawQty = (mapped.quantity ?? "").trim();
      if (rawQty !== "") {
        const numericQty = Number(rawQty.replace(/,/g, "."));
        if (!Number.isNaN(numericQty) && numericQty === 0) {
          zeroStock = true;
          zeroStockCount += 1;
        } else if (Number.isNaN(numericQty) || numericQty < 0) {
          rowWarnings.push(`Unusual available-to-sell quantity "${rawQty}" — review before importing.`);
        }
      } else {
        rowWarnings.push("Quantity on hand is blank — kept unknown (never assumed 0).");
      }

      const match = existingDb.products.find(
        (p) =>
          normalizeKey(p.name) === normalizeKey(mapped.name ?? "") ||
          (mapped.sku && p.sku && normalizeKey(p.sku) === normalizeKey(mapped.sku)),
      );
      if (match) {
        classification = "linkable";
        matchedEntityLabel = `Existing product "${match.name}" · available-to-sell`;
      } else {
        matchedEntityLabel = zeroStock
          ? "Available-to-sell: 0 stock (preserved cleanly)"
          : "Available-to-sell (finishedStock.quantityOnHand)";
      }
    } else if (role === "materials") {
      const stdParsed = mapped.cost?.trim()
        ? parseMaterialsTndPreserveLabel(mapped.cost)
        : null;
      const shipParsed = mapped.shippingFee?.trim()
        ? parseMaterialsTndPreserveLabel(mapped.shippingFee)
        : null;
      const bulkPriceParsed = mapped.bulkUnitPrice?.trim()
        ? parseMaterialsTndPreserveLabel(mapped.bulkUnitPrice)
        : null;

      if (stdParsed?.sourceCurrencySymbol === "$" || shipParsed?.sourceCurrencySymbol === "$" || bulkPriceParsed?.sourceCurrencySymbol === "$") {
        tndLabelOnlyCount += 1;
      }

      if (stdParsed?.error) rowWarnings.push(`Standard price: ${stdParsed.error}`);
      if (shipParsed?.error) rowWarnings.push(`Shipping fee: ${shipParsed.error}`);
      if (bulkPriceParsed?.error) rowWarnings.push(`Bulk unit price: ${bulkPriceParsed.error}`);

      if (stdParsed && stdParsed.millimes !== null) {
        moneyPreviewMillimes = stdParsed.millimes;
        moneyPreviewField = "Standard price (TND)";
        currencyAudit = stdParsed.audit;
      }

      let bulkOfferRequiredQty: number | null = null;
      const rawBulkQty = (mapped.bulkQty ?? "").trim();
      if (rawBulkQty) {
        const parsedQty = Number(rawBulkQty);
        if (Number.isInteger(parsedQty) && parsedQty > 0) {
          bulkOfferRequiredQty = parsedQty;
        } else {
          rowWarnings.push(`Unparseable bulk offer quantity "${rawBulkQty}".`);
        }
      } else if (bulkPriceParsed && bulkPriceParsed.millimes !== null) {
        // Confirmed specification default: bulk offer applies at exact-quantity: 10
        bulkOfferRequiredQty = 10;
      }

      const bulkRule =
        bulkPriceParsed && bulkPriceParsed.millimes !== null && bulkOfferRequiredQty !== null
          ? {
              requiredQuantity: bulkOfferRequiredQty,
              bulkUnitPriceMillimes: bulkPriceParsed.millimes,
            }
          : null;

      const effectiveShipping = shipParsed?.millimes ?? 0;
      const landedCostComparisons: LandedCostComparisonRow[] =
        stdParsed && stdParsed.millimes !== null
          ? [1, 5, 10].map((qty) =>
              calculateLandedCost(stdParsed.millimes!, qty, effectiveShipping, bulkRule),
            )
          : [];

      const supplierCheck = classifySupplierMatch(
        mapped.supplier ?? "",
        mapped.supplierContact ?? "",
        existingDb.suppliers,
      );
      if (supplierCheck.status === "needs-review" && supplierCheck.note) {
        rowWarnings.push(supplierCheck.note);
        classification = "needs-review";
      } else if (supplierCheck.status === "linkable") {
        classification = "linkable";
      }

      const bulkOfferRule: SupplierCatalogueRowPreview["bulkOfferRule"] =
        bulkRule === null
          ? "none"
          : bulkRule.requiredQuantity === 10
          ? "exact-quantity: 10"
          : "exact-quantity";

      const bulkOfferNote =
        bulkRule === null
          ? "No bulk pricing offer specified."
          : `Applies at exact-quantity: ${bulkRule.requiredQuantity} ONLY (does not apply to ${bulkRule.requiredQuantity - 1}, ${bulkRule.requiredQuantity + 1}, ${bulkRule.requiredQuantity * 2}, or other quantities).`;

      cataloguePreview = {
        supplierName: mapped.supplier ?? "",
        supplierMatchStatus: supplierCheck.status,
        supplierMatchNote: supplierCheck.note,
        standardPriceMillimes: stdParsed?.millimes ?? null,
        standardPriceAudit: stdParsed?.audit,
        shippingFeeMillimes: shipParsed?.millimes ?? null,
        shippingFeeAudit: shipParsed?.audit,
        bulkOfferRequiredQty: bulkRule?.requiredQuantity ?? null,
        bulkOfferRule,
        bulkUnitPriceMillimes: bulkRule?.bulkUnitPriceMillimes ?? null,
        bulkPriceAudit: bulkPriceParsed?.audit,
        bulkOfferNote,
        landedCostComparisons,
      };

      matchedEntityLabel =
        supplierCheck.note || "Supplier Price Catalogue item (not inventory/transaction)";
    }

    if (classification === "new" && rowWarnings.length > 0) {
      classification = "needs-review";
    }

    const summaryTitle =
      mapped.name || mapped.title || mapped.description || `Row ${row.rowNumber}`;
    const summarySubtitle = Object.entries(mapped)
      .filter(([k, v]) => v && !["name", "title", "description", "notes"].includes(k))
      .slice(0, 4)
      .map(([k, v]) => `${k}: ${v}`)
      .join(" · ");

    bumpCount(counts, classification);
    analyzedRows.push({
      rowNumber: row.rowNumber,
      classification,
      summaryTitle,
      summarySubtitle,
      mapped,
      rawOriginal: { ...row.values },
      warnings: rowWarnings,
      errors: rowErrors,
      matchedEntityLabel,
      moneyPreviewMillimes,
      moneyPreviewField,
      currencyAudit,
      cataloguePreview,
      cashFlowEntryType,
      zeroStock,
      duplicateTxWarning,
      dateIsUnknown,
    });
  }

  return {
    sheetName: sheet.name,
    role,
    mappingStatus: meta.mappingStatus,
    recommendedTarget: meta.recommendedTarget,
    columnMap,
    unmappedColumns,
    rows: analyzedRows,
    counts,
    sheetWarnings,
    budgetCashFlowSummary: role === "budget" ? budgetCashFlowSummary : undefined,
    duplicateTxWarningCount:
      role === "income" || role === "budget" ? duplicateTxWarningCount : undefined,
    zeroStockCount: role === "crochet-inventory" ? zeroStockCount : undefined,
    tndLabelOnlyCount: role === "materials" ? tndLabelOnlyCount : undefined,
  };
}

export function buildDryRunSummary(
  workbook: ParsedWorkbook,
  analyses: Record<string, SheetAnalysis>,
): DryRunSummary {
  const counts = emptyCounts();
  let emptySheets = 0;
  let mappableSheets = 0;
  let partialSheets = 0;
  let needsDesignSheets = 0;
  let totalDataRows = 0;
  const crossSheetWarnings: string[] = [...workbook.warnings];

  let hasOrders = false;
  let hasIncome = false;

  for (const sheet of workbook.sheets) {
    if (sheet.isEmpty || sheet.dataRowCount === 0) {
      emptySheets += 1;
      continue;
    }
    totalDataRows += sheet.dataRowCount;
    const analysis = analyses[sheet.name];
    if (!analysis) continue;

    if (analysis.role === "orders") hasOrders = true;
    if (analysis.role === "income") hasIncome = true;

    if (analysis.mappingStatus === "mappable") mappableSheets += 1;
    else if (analysis.mappingStatus === "partial") partialSheets += 1;
    else needsDesignSheets += 1;

    counts.total += analysis.counts.total;
    counts.newCount += analysis.counts.newCount;
    counts.linkableCount += analysis.counts.linkableCount;
    counts.possibleDuplicateCount += analysis.counts.possibleDuplicateCount;
    counts.needsReviewCount += analysis.counts.needsReviewCount;
    counts.invalidCount += analysis.counts.invalidCount;
    counts.unmappableCount += analysis.counts.unmappableCount;
  }

  if (hasOrders && hasIncome) {
    crossSheetWarnings.push(
      "Both 'orders' and 'income' sheets are present. Phase 1 does NOT auto-reconcile totals between them — review differences manually before Phase 2 import to prevent double-counting.",
    );
  }

  const unrecognized = workbook.sheets.filter(
    (s) => !s.isEmpty && analyses[s.name]?.role === "unknown",
  );
  if (unrecognized.length > 0) {
    crossSheetWarnings.push(
      `${unrecognized.length} sheet(s) were not automatically recognized: ${unrecognized
        .map((s) => `"${s.name}"`)
        .join(", ")}. You can assign a role manually inside each sheet tab.`,
    );
  }

  return {
    totalSheets: workbook.sheetCount,
    emptySheets,
    mappableSheets,
    partialSheets,
    needsDesignSheets,
    totalDataRows,
    counts,
    crossSheetWarnings,
  };
}
