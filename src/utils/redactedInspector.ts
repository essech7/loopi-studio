// Phase 1.5 Conservative Anonymized 5-Sheet Inspector
// ---------------------------------------------------------------------------
// Strictly pure, browser-local inspection utility.
// - ZERO database imports or writes
// - ZERO localStorage / sessionStorage usage
// - ZERO network requests (fetch, XMLHttpRequest, sendBeacon, WebSocket)
// - Default-deny masking: uncertain personal/free-text values are ALWAYS masked.

import type { KnownSheetRole, ParsedSheet, ParsedWorkbook } from "./excelMigration";

export const TARGET_FIVE_SHEETS: ReadonlyArray<{
  displayName: string;
  role: Extract<KnownSheetRole, "custom-prices" | "discounts" | "gifts" | "collection">;
  aliases: string[];
}> = [
  {
    displayName: "Prices of custom orders",
    role: "custom-prices",
    aliases: ["prices of custom orders", "custom prices", "custom pricing", "pricing", "price list"],
  },
  {
    displayName: "discounts",
    role: "discounts",
    aliases: ["discounts", "discount", "coupons", "promos", "promo codes"],
  },
  {
    displayName: "gifts list",
    role: "gifts",
    aliases: ["gifts list", "gifts", "gift list", "freebies", "giveaways"],
  },
  {
    displayName: "collection",
    role: "collection",
    aliases: ["collection", "collections", "drops", "catalog"],
  },
];

export type RedactedColumnType =
  | "empty"
  | "number/currency"
  | "date"
  | "boolean"
  | "dropdown/enum"
  | "mixed"
  | "text (masked)";

export type RedactedColumnProfile = {
  header: string;
  sanitizedHeader: string;
  inferredType: RedactedColumnType;
  sensitivityClass: "identity" | "contact" | "address" | "free-text" | "general";
  nonEmptyCount: number;
  emptyCount: number;
  formulaCount: number;
  formulaPatterns: string[];
  hasDropdown: boolean;
  dropdownOptionsRedacted: string[];
  dropdownUnresolvedCount: number;
};

export type RedactedSampleRow = {
  rowNumber: number;
  cells: Record<string, string>;
};

export type InspectedSheetReport = {
  targetDisplayName: string;
  targetRole: Extract<KnownSheetRole, "custom-prices" | "discounts" | "gifts" | "collection">;
  status: "found" | "empty" | "missing";
  actualSheetName: string | null;
  rowCount: number;
  columnCount: number;
  headerRowIndex: number;
  columns: RedactedColumnProfile[];
  sampleRows: RedactedSampleRow[];
  totalFormulaCells: number;
  validationCount: number;
  privacyNote: string;
  notes: string[];
};

export type FiveSheetInspectionReport = {
  generatedAt: string;
  fileName: string;
  localOnlyConfirmed: true;
  sheets: InspectedSheetReport[];
  foundCount: number;
  emptyCount: number;
  missingCount: number;
  totalSampleRows: number;
  tokenLegend: string[];
};

function normalizeHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function headerTokens(value: string): Set<string> {
  return new Set(normalizeHeader(value).split(" ").filter(Boolean));
}

function classifyColumnSensitivity(
  header: string,
): "identity" | "contact" | "address" | "free-text" | "general" {
  const norm = normalizeHeader(header);
  const tokens = headerTokens(header);

  const addressKeys = [
    "address",
    "location",
    "city",
    "street",
    "governorate",
    "postal",
    "zip",
    "region",
    "country",
    "domicile",
    "adresse",
    "ville",
  ];
  if (addressKeys.some((k) => tokens.has(k) || norm.includes(k))) {
    return "address";
  }

  const contactKeys = [
    "phone",
    "tel",
    "telephone",
    "mobile",
    "gsm",
    "whatsapp",
    "email",
    "mail",
    "instagram",
    "ig",
    "handle",
    "facebook",
    "fb",
    "tiktok",
    "social",
    "contact",
    "dm",
    "username",
  ];
  if (contactKeys.some((k) => tokens.has(k))) {
    return "contact";
  }

  const identityKeys = [
    "name",
    "owner",
    "customer",
    "client",
    "recipient",
    "receiver",
    "sender",
    "person",
    "buyer",
    "gifted",
    "beneficiary",
    "who",
    "for",
    "to",
    "from",
    "nom",
    "prenom",
    "user",
  ];
  if (identityKeys.some((k) => tokens.has(k))) {
    // Allow product/item/collection/discount/gift title columns to remain "general"
    // ONLY when clearly not a person name.
    const clearlyNonPerson =
      (tokens.has("product") ||
        tokens.has("item") ||
        tokens.has("piece") ||
        tokens.has("collection") ||
        tokens.has("drop") ||
        tokens.has("discount") ||
        tokens.has("promo") ||
        tokens.has("coupon") ||
        tokens.has("code") ||
        tokens.has("tier") ||
        tokens.has("category") ||
        tokens.has("page") ||
        tokens.has("section")) &&
      !tokens.has("customer") &&
      !tokens.has("client") &&
      !tokens.has("owner") &&
      !tokens.has("recipient") &&
      !tokens.has("receiver") &&
      !tokens.has("person") &&
      !tokens.has("buyer");
    if (!clearlyNonPerson) {
      return "identity";
    }
  }

  const freeTextKeys = [
    "note",
    "notes",
    "comment",
    "comments",
    "description",
    "desc",
    "detail",
    "details",
    "memo",
    "message",
    "reason",
    "link",
    "url",
    "website",
    "text",
    "caption",
    "bio",
    "preference",
    "preferences",
    "feedback",
    "review",
    "remark",
    "remarks",
    "instruction",
    "instructions",
    "info",
    "commentaire",
    "motif",
  ];
  if (freeTextKeys.some((k) => tokens.has(k) || norm.includes(k))) {
    return "free-text";
  }

  return "general";
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const SOCIAL_URL_RE =
  /(?:https?:\/\/|www\.)?(?:instagram\.com|instagr\.am|facebook\.com|fb\.com|tiktok\.com|wa\.me|whatsapp\.com|t\.me|x\.com|twitter\.com|pinterest\.com|etsy\.com|linkedin\.com)\S*/i;
const GENERAL_URL_RE = /(?:https?:\/\/|www\.)\S+/i;
const HANDLE_RE = /(^|\s)@[A-Za-z0-9._-]{2,}/;
const PHONE_RE = /(?:\+?\d[\d\s\-().]{5,}\d)/;

const SAFE_STANDARD_TOKENS = new Set([
  "yes",
  "no",
  "y",
  "n",
  "true",
  "false",
  "oui",
  "non",
  "0",
  "1",
  "active",
  "inactive",
  "enabled",
  "disabled",
  "open",
  "closed",
  "pending",
  "done",
  "completed",
  "not started",
  "in progress",
  "blocked",
  "cancelled",
  "canceled",
  "draft",
  "published",
  "archived",
  "live",
  "hidden",
  "public",
  "private",
  "small",
  "medium",
  "large",
  "xs",
  "s",
  "m",
  "l",
  "xl",
  "xxl",
  "mini",
  "micro",
  "maxi",
  "standard",
  "custom",
  "regular",
  "big",
  "tiny",
  "short",
  "long",
  "percentage",
  "percent",
  "fixed",
  "flat",
  "amount",
  "free",
  "paid",
  "unpaid",
  "partial",
  "available",
  "sold",
  "reserved",
  "out of stock",
  "in stock",
  "low stock",
  "summer",
  "winter",
  "spring",
  "autumn",
  "fall",
  "seasonal",
  "evergreen",
  "ramadan",
  "eid",
  "valentine",
  "valentines",
  "christmas",
  "gift",
  "freebie",
  "giveaway",
  "sample",
  "promo",
  "discount",
  "coupon",
  "bundle",
  "kit",
  "single",
  "set",
  "pair",
  "tnd",
  "dt",
  "usd",
  "eur",
  "gbp",
  "cash",
  "d17",
  "transfer",
  "card",
  "cod",
  "new",
  "used",
  "n/a",
  "na",
  "none",
  "tbd",
  "both",
  "all",
  "item",
  "order",
  "subtotal",
  "total",
  "shipping",
  "delivery",
  "online",
  "offline",
  "instagram",
  "website",
  "shop",
  "store",
  "dm",
  "keychain",
  "plushie",
  "bag",
  "tote",
  "pouch",
  "hat",
  "beanie",
  "scarf",
  "cardigan",
  "sweater",
  "top",
  "flower",
  "bouquet",
  "coaster",
  "bookmark",
  "charm",
  "blanket",
  "amigurumi",
  "accessory",
  "accessories",
  "decor",
  "home",
  "jewelry",
  "earrings",
  "hairclip",
  "scrunchie",
  "headband",
  "bow",
  "doll",
]);

function isPlainNumberLike(trimmed: string): boolean {
  // Reject 7+ consecutive digits (could be a phone number or ID) unless it has a decimal part
  if (/^\+?\d{7,}$/.test(trimmed.replace(/[\s-]/g, "")) && !trimmed.includes(".")) {
    return false;
  }
  return /^-?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,4})?$/.test(trimmed) || /^-?\d+(?:\.\d{1,4})?$/.test(trimmed);
}

function isCurrencyOrPercentLike(trimmed: string): boolean {
  return (
    /^[$€£]?\s*-?\d+(?:[.,]\d{1,4})?\s*(?:tnd|dt|dinar|dinars|usd|eur|gbp|[$€£%])?$/i.test(trimmed) &&
    (/[€£$%]|\b(?:tnd|dt|dinar|dinars|usd|eur|gbp)\b/i.test(trimmed))
  );
}

function isDateLike(trimmed: string): boolean {
  if (/^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(trimmed)) {
    return true;
  }
  if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(trimmed)) {
    return true;
  }
  return false;
}

function isBooleanLike(trimmed: string): boolean {
  return ["yes", "no", "y", "n", "true", "false", "oui", "non"].includes(trimmed.toLowerCase());
}

function countDigits(value: string): number {
  let count = 0;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value.charCodeAt(i);
    if (ch >= 48 && ch <= 57) count += 1;
  }
  return count;
}

function containsDirectPiiPattern(trimmed: string): string | null {
  if (EMAIL_RE.test(trimmed)) return "[EMAIL]";
  if (SOCIAL_URL_RE.test(trimmed)) return "[SOCIAL_URL]";
  if (GENERAL_URL_RE.test(trimmed)) return "[URL]";
  if (HANDLE_RE.test(trimmed)) return "[HANDLE]";
  if (countDigits(trimmed) >= 7 && PHONE_RE.test(trimmed) && !isDateLike(trimmed) && !isCurrencyOrPercentLike(trimmed)) {
    return "[PHONE]";
  }
  return null;
}

export function sanitizeHeaderLabel(header: string): string {
  const trimmed = header.trim();
  if (!trimmed) return "(Blank header)";
  const pii = containsDirectPiiPattern(trimmed);
  if (pii) return `${pii} (header masked)`;
  return trimmed;
}

/**
 * Strips quoted string literals from Excel formulas so structural formula shapes
 * can be inspected without leaking embedded names, phone numbers, URLs, or text.
 */
export function sanitizeFormulaPattern(formula: string): string {
  return formula
    .trim()
    .replace(/"(?:[^"]|"")*"/g, '"[STR]"')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[EMAIL]")
    .replace(/(?:https?:\/\/|www\.)\S+/gi, "[URL]")
    .replace(/\d{7,}/g, "[NUM]");
}

export type RedactionSession = {
  nameTokens: Map<string, string>;
  nextNameIndex: number;
};

export function createRedactionSession(): RedactionSession {
  return {
    nameTokens: new Map<string, string>(),
    nextNameIndex: 1,
  };
}

function tokenForName(session: RedactionSession, raw: string): string {
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
  const existing = session.nameTokens.get(key);
  if (existing) return existing;
  const token = `[NAME_${session.nextNameIndex}]`;
  session.nextNameIndex += 1;
  session.nameTokens.set(key, token);
  return token;
}

export function redactCellValue(
  rawValue: string,
  header: string,
  session: RedactionSession,
  safeDropdownSet?: ReadonlySet<string>,
): string {
  const trimmed = rawValue.trim();
  if (!trimmed) return "";

  const sensitivity = classifyColumnSensitivity(header);

  // 1. Direct PII patterns always win (even in numeric/general columns).
  const directPii = containsDirectPiiPattern(trimmed);
  if (directPii) {
    return directPii;
  }

  // 2. Column-level conservative policies.
  if (sensitivity === "address") {
    return "[ADDRESS]";
  }
  if (sensitivity === "contact") {
    // Allow plain boolean/yes-no markers like "DM" / "NO" only if single short safe token
    if (isBooleanLike(trimmed)) return trimmed.toUpperCase();
    return "[CONTACT]";
  }
  if (sensitivity === "identity") {
    if (isBooleanLike(trimmed)) return trimmed.toUpperCase();
    return tokenForName(session, trimmed);
  }
  if (sensitivity === "free-text") {
    return `[TEXT, ${trimmed.length} chars]`;
  }

  // 3. General columns: allow ONLY provably non-PII structured values.
  if (isDateLike(trimmed)) return trimmed;
  if (isCurrencyOrPercentLike(trimmed)) return trimmed;
  if (isPlainNumberLike(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase().replace(/\s+/g, " ");
  if (SAFE_STANDARD_TOKENS.has(lower)) {
    return trimmed;
  }

  // Allow standardized short enum values ONLY if they also match SAFE_STANDARD_TOKENS
  // (never leak custom dropdown values that might hold real customer names or codes).
  if (safeDropdownSet && safeDropdownSet.has(trimmed) && SAFE_STANDARD_TOKENS.has(lower)) {
    return trimmed;
  }

  // 4. Default-deny fallback for anything uncertain.
  return `[REDACTED, ${trimmed.length} chars]`;
}

function inferColumnType(
  values: string[],
  hasDropdown: boolean,
  sensitivity: "identity" | "contact" | "address" | "free-text" | "general",
): RedactedColumnType {
  const nonEmpty = values.map((v) => v.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return "empty";

  if (sensitivity === "identity" || sensitivity === "contact" || sensitivity === "address" || sensitivity === "free-text") {
    return "text (masked)";
  }

  let boolCount = 0;
  let numCount = 0;
  let dateCount = 0;
  let safeEnumCount = 0;
  let otherCount = 0;

  for (const v of nonEmpty) {
    if (isBooleanLike(v)) {
      boolCount += 1;
    } else if (isDateLike(v)) {
      dateCount += 1;
    } else if (isPlainNumberLike(v) || isCurrencyOrPercentLike(v)) {
      numCount += 1;
    } else if (SAFE_STANDARD_TOKENS.has(v.toLowerCase().replace(/\s+/g, " "))) {
      safeEnumCount += 1;
    } else {
      otherCount += 1;
    }
  }

  const total = nonEmpty.length;
  if (boolCount === total) return "boolean";
  if (dateCount === total) return "date";
  if (numCount === total) return "number/currency";
  if (hasDropdown && otherCount === 0) return "dropdown/enum";
  if (safeEnumCount === total) return "dropdown/enum";
  if (otherCount === total) return "text (masked)";

  const distinctKinds = [boolCount, dateCount, numCount, safeEnumCount, otherCount].filter(
    (n) => n > 0,
  ).length;
  if (distinctKinds > 1) return "mixed";
  return "text (masked)";
}

function pickRepresentativeRows(sheet: ParsedSheet, maxRows = 5): ParsedSheet["rows"] {
  const nonEmpty = sheet.rows.filter((r) => r.rawCells.some((c) => c.trim().length > 0));
  if (nonEmpty.length <= maxRows) return nonEmpty;

  const selected: ParsedSheet["rows"] = [];
  const usedRowNumbers = new Set<number>();

  // First 3 non-empty rows preserve top-of-sheet structure
  for (const row of nonEmpty.slice(0, 3)) {
    selected.push(row);
    usedRowNumbers.add(row.rowNumber);
  }

  // Up to 2 remaining rows with the most populated columns
  const remaining = nonEmpty
    .slice(3)
    .map((row) => ({
      row,
      filled: row.rawCells.filter((c) => c.trim().length > 0).length,
    }))
    .sort((a, b) => b.filled - a.filled || a.row.rowNumber - b.row.rowNumber);

  for (const entry of remaining) {
    if (selected.length >= maxRows) break;
    if (!usedRowNumbers.has(entry.row.rowNumber)) {
      selected.push(entry.row);
      usedRowNumbers.add(entry.row.rowNumber);
    }
  }

  return selected.sort((a, b) => a.rowNumber - b.rowNumber);
}

function findMatchingSheet(
  workbook: ParsedWorkbook,
  target: (typeof TARGET_FIVE_SHEETS)[number],
): ParsedSheet | undefined {
  const normAliases = target.aliases.map(normalizeHeader);
  const eligibleSheets = workbook.sheets.filter(
    (s) => normalizeHeader(s.name) !== "web" && s.detectedRole !== "web"
  );
  const exact = eligibleSheets.find((s) => normAliases.includes(normalizeHeader(s.name)));
  if (exact) return exact;

  // Fallback: match by detectedRole
  return eligibleSheets.find((s) => s.detectedRole === target.role);
}

export function buildFiveSheetInspectionReport(
  workbook: ParsedWorkbook,
): FiveSheetInspectionReport {
  const session = createRedactionSession();
  const sheets: InspectedSheetReport[] = [];
  let foundCount = 0;
  let emptyCount = 0;
  let missingCount = 0;
  let totalSampleRows = 0;

  for (const target of TARGET_FIVE_SHEETS) {
    const matched = findMatchingSheet(workbook, target);

    if (!matched) {
      missingCount += 1;
      sheets.push({
        targetDisplayName: target.displayName,
        targetRole: target.role,
        status: "missing",
        actualSheetName: null,
        rowCount: 0,
        columnCount: 0,
        headerRowIndex: 0,
        columns: [],
        sampleRows: [],
        totalFormulaCells: 0,
        validationCount: 0,
        privacyNote: "Sheet not present in the loaded workbook.",
        notes: [],
      });
      continue;
    }

    if (matched.isEmpty || matched.dataRowCount === 0) {
      emptyCount += 1;
      sheets.push({
        targetDisplayName: target.displayName,
        targetRole: target.role,
        status: "empty",
        actualSheetName: matched.name,
        rowCount: 0,
        columnCount: matched.headers.length,
        headerRowIndex: matched.headerRowIndex,
        columns: matched.headers.map((header) => ({
          header,
          sanitizedHeader: sanitizeHeaderLabel(header),
          inferredType: "empty",
          sensitivityClass: classifyColumnSensitivity(header),
          nonEmptyCount: 0,
          emptyCount: 0,
          formulaCount: matched.formulaSummaries?.[header]?.count ?? 0,
          formulaPatterns: (matched.formulaSummaries?.[header]?.patterns ?? []).map(
            sanitizeFormulaPattern,
          ),
          hasDropdown: (matched.columnOptions[header]?.length ?? 0) > 0,
          dropdownOptionsRedacted: (matched.columnOptions[header] ?? []).map((opt) =>
            redactCellValue(opt, header, session),
          ),
          dropdownUnresolvedCount: matched.validations.filter(
            (v) => v.headerName === header && Boolean(v.unresolvedReason),
          ).length,
        })),
        sampleRows: [],
        totalFormulaCells: Object.values(matched.formulaSummaries ?? {}).reduce(
          (sum, f) => sum + f.count,
          0,
        ),
        validationCount: matched.validations.length,
        privacyNote: "Sheet exists but has no populated data rows.",
        notes: [...matched.notes],
      });
      continue;
    }

    foundCount += 1;
    const columns: RedactedColumnProfile[] = matched.headers.map((header) => {
      const colValues = matched.rows.map((r) => r.values[header] ?? "");
      const nonEmptyCount = colValues.filter((v) => v.trim().length > 0).length;
      const sensitivity = classifyColumnSensitivity(header);
      const rawOptions = matched.columnOptions[header] ?? [];
      const hasDropdown =
        rawOptions.length > 0 || matched.validations.some((v) => v.headerName === header);
      const formulaInfo = matched.formulaSummaries?.[header];
      const formulaPatterns = Array.from(
        new Set((formulaInfo?.patterns ?? []).map(sanitizeFormulaPattern)),
      );

      // Redact dropdown options conservatively too (dropdowns may list real customer names!).
      const dropdownOptionsRedacted = rawOptions.map((opt) =>
        redactCellValue(opt, header, session),
      );

      return {
        header,
        sanitizedHeader: sanitizeHeaderLabel(header),
        inferredType: inferColumnType(colValues, hasDropdown, sensitivity),
        sensitivityClass: sensitivity,
        nonEmptyCount,
        emptyCount: colValues.length - nonEmptyCount,
        formulaCount: formulaInfo?.count ?? 0,
        formulaPatterns,
        hasDropdown,
        dropdownOptionsRedacted,
        dropdownUnresolvedCount: matched.validations.filter(
          (v) => v.headerName === header && Boolean(v.unresolvedReason),
        ).length,
      };
    });

    const representative = pickRepresentativeRows(matched, 5);
    const sampleRows: RedactedSampleRow[] = representative.map((row) => {
      const cells: Record<string, string> = {};
      for (const col of columns) {
        const safeSet = new Set(matched.columnOptions[col.header] ?? []);
        cells[col.sanitizedHeader] = redactCellValue(
          row.values[col.header] ?? "",
          col.header,
          session,
          safeSet,
        );
      }
      return {
        rowNumber: row.rowNumber,
        cells,
      };
    });
    totalSampleRows += sampleRows.length;

    const totalFormulaCells = columns.reduce((sum, c) => sum + c.formulaCount, 0);

    sheets.push({
      targetDisplayName: target.displayName,
      targetRole: target.role,
      status: "found",
      actualSheetName: matched.name,
      rowCount: matched.dataRowCount,
      columnCount: matched.headers.length,
      headerRowIndex: matched.headerRowIndex,
      columns,
      sampleRows,
      totalFormulaCells,
      validationCount: matched.validations.length,
      privacyNote:
        "Conservative default-deny masking applied. Names, contacts, addresses, URLs, handles, free-text notes, and uncertain strings are redacted.",
      notes: [...matched.notes],
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    fileName: workbook.fileName,
    localOnlyConfirmed: true,
    sheets,
    foundCount,
    emptyCount,
    missingCount,
    totalSampleRows,
    tokenLegend: [
      "[NAME_N] = masked person/customer/recipient identifier (consistent within this summary)",
      "[EMAIL], [PHONE], [HANDLE], [CONTACT], [ADDRESS] = masked personal/contact details",
      "[URL], [SOCIAL_URL] = masked web or social links",
      "[TEXT, N chars] = masked free-text note/description/details",
      "[REDACTED, N chars] = default-deny mask for any uncertain non-standard text",
      '"[STR]" = quoted string literal stripped from an Excel formula pattern',
    ],
  };
}

/**
 * Formats the redacted 5-sheet inspection report as plain text for human review
 * BEFORE copying. Never includes raw unredacted rows or personal data.
 */
export function formatRedactedFiveSheetSummary(report: FiveSheetInspectionReport): string {
  const lines: string[] = [];
  lines.push("LOOPI STUDIO — ANONYMIZED 4-SHEET STRUCTURAL SUMMARY ('web' EXCLUDED)");
  lines.push("=========================================================================");
  lines.push(`File: ${report.fileName}`);
  lines.push(`Generated locally: ${report.generatedAt}`);
  lines.push(
    `Sheets status: ${report.foundCount} found, ${report.emptyCount} empty, ${report.missingCount} missing (total sample rows shown: ${report.totalSampleRows})`,
  );
  lines.push(
    "Privacy notice: Generated 100% client-side with default-deny masking. The 'web' sheet is completely excluded (zero cells read). Review this entire text before copying or sharing.",
  );
  lines.push("");
  lines.push("Token legend:");
  for (const item of report.tokenLegend) {
    lines.push(`- ${item}`);
  }
  lines.push("");

  for (const sheet of report.sheets) {
    lines.push(`----------------------------------------------------------------`);
    lines.push(
      `Sheet: ${sheet.targetDisplayName}${
        sheet.actualSheetName && sheet.actualSheetName !== sheet.targetDisplayName
          ? ` (matched tab: "${sheet.actualSheetName}")`
          : ""
      }`,
    );
    lines.push(
      `Status: ${sheet.status.toUpperCase()} | Data rows: ${sheet.rowCount} | Columns: ${sheet.columnCount} | Header row: ${sheet.headerRowIndex || "—"} | Formula cells: ${sheet.totalFormulaCells} | Validations: ${sheet.validationCount}`,
    );

    if (sheet.status === "missing") {
      lines.push("  (Not found in workbook.)");
      lines.push("");
      continue;
    }

    if (sheet.columns.length > 0) {
      lines.push("Columns & inferred types:");
      for (const col of sheet.columns) {
        const parts: string[] = [
          col.inferredType,
          `${col.nonEmptyCount} populated / ${col.emptyCount} empty`,
        ];
        if (col.sensitivityClass !== "general") {
          parts.push(`masked:${col.sensitivityClass}`);
        }
        if (col.formulaCount > 0) {
          parts.push(
            `formulas: ${col.formulaCount}${
              col.formulaPatterns.length > 0
                ? ` [${col.formulaPatterns.slice(0, 3).join(" | ")}]`
                : ""
            }`,
          );
        }
        if (col.hasDropdown) {
          const optsLabel =
            col.dropdownOptionsRedacted.length > 0
              ? col.dropdownOptionsRedacted.slice(0, 12).join(", ")
              : "unresolved range";
          parts.push(`dropdown: {${optsLabel}}`);
        }
        lines.push(`  - ${col.sanitizedHeader}: ${parts.join(" · ")}`);
      }
    }

    if (sheet.sampleRows.length > 0) {
      lines.push(`Redacted representative rows (${sheet.sampleRows.length}):`);
      for (const row of sheet.sampleRows) {
        const pairs = Object.entries(row.cells)
          .filter(([, val]) => val !== "")
          .map(([key, val]) => `${key}=${val}`);
        lines.push(`  Row ${row.rowNumber}: ${pairs.length > 0 ? pairs.join(" | ") : "(blank)"}`);
      }
    }

    if (sheet.notes.length > 0) {
      lines.push("Sheet notes:");
      for (const note of sheet.notes) {
        lines.push(`  * ${note}`);
      }
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}
