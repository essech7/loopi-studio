import { Fragment, useMemo, useRef, useState, type DragEvent } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { downloadBackup } from "../db/backup";
import { formatFileSize } from "../utils/lolaAssets";
import {
  ASSIGNABLE_ROLES,
  SHEET_ROLE_CATALOG,
  analyzeSheetPreview,
  autoMapColumns,
  buildDryRunSummary,
  createEmptyDbSnapshot,
  formatExactTndMillimes,
  loadExistingDbSnapshot,
  parseExcelFile,
  type ExistingDbSnapshot,
  type KnownSheetRole,
  type MappingReadiness,
  type ParsedWorkbook,
  type RecordClassification,
  type SheetAnalysis,
} from "../utils/excelMigration";
import {
  buildFiveSheetInspectionReport,
  formatRedactedFiveSheetSummary,
  type FiveSheetInspectionReport,
} from "../utils/redactedInspector";

type FilterOption = "all" | RecordClassification;

const CLASSIFICATION_LABEL: Record<RecordClassification, string> = {
  new: "New",
  linkable: "Linkable",
  "possible-duplicate": "Possible duplicate",
  "needs-review": "Needs review",
  invalid: "Invalid",
  unmappable: "Unmappable",
};

const READINESS_LABEL: Record<MappingReadiness, string> = {
  mappable: "Mappable",
  partial: "Partial mapping",
  "needs-design": "Needs design",
};

const PREVIEW_PAGE_SIZE = 50;

export default function ImportMigration() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [dbSnapshot, setDbSnapshot] = useState<ExistingDbSnapshot>(() =>
    createEmptyDbSnapshot(),
  );
  const [roleOverrides, setRoleOverrides] = useState<Record<string, KnownSheetRole>>({});
  const [columnMaps, setColumnMaps] = useState<Record<string, Record<string, string>>>({});
  const [activeSheetName, setActiveSheetName] = useState<string>("");

  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState("");
  const [dragActive, setDragActive] = useState(false);

  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");
  const [backupError, setBackupError] = useState(false);

  const [ordersViewMode, setOrdersViewMode] = useState<"grouped" | "rows">("grouped");
  const [classificationFilter, setClassificationFilter] = useState<FilterOption>("all");
  const [expandedRowNumbers, setExpandedRowNumbers] = useState<Record<string, boolean>>({});
  const [visibleLimit, setVisibleLimit] = useState(PREVIEW_PAGE_SIZE);

  // Phase 1.5 Anonymized 5-sheet inspector UI state (ephemeral, never persisted)
  const [expandedInspectorSheets, setExpandedInspectorSheets] = useState<Record<string, boolean>>({});
  const [showRedactedModal, setShowRedactedModal] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<"" | "copied" | "failed">("");

  async function handleFile(file: File | undefined | null) {
    if (!file) return;
    setParsing(true);
    setParseError("");
    setExpandedRowNumbers({});
    setClassificationFilter("all");
    setVisibleLimit(PREVIEW_PAGE_SIZE);

    try {
      // Load Excel workbook locally & read-only snapshot of existing DB for comparison
      const [parsed, snapshot] = await Promise.all([
        parseExcelFile(file),
        loadExistingDbSnapshot(),
      ]);

      const nextRoles: Record<string, KnownSheetRole> = {};
      const nextMaps: Record<string, Record<string, string>> = {};
      for (const sheet of parsed.sheets) {
        nextRoles[sheet.name] = sheet.detectedRole;
        nextMaps[sheet.name] = autoMapColumns(sheet, sheet.detectedRole);
      }

      setWorkbook(parsed);
      setDbSnapshot(snapshot);
      setRoleOverrides(nextRoles);
      setColumnMaps(nextMaps);

      const firstNonEmpty =
        parsed.sheets.find((s) => !s.isEmpty)?.name ?? parsed.sheets[0]?.name ?? "";
      setActiveSheetName(firstNonEmpty);
    } catch (err) {
      setWorkbook(null);
      setActiveSheetName("");
      setParseError(
        err instanceof Error ? err.message : "Could not read the selected Excel file.",
      );
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    void handleFile(file);
  }

  async function handleSafetyBackup() {
    setBackupBusy(true);
    setBackupMessage("");
    setBackupError(false);
    try {
      const result = await downloadBackup();
      setBackupMessage(
        `Safety backup downloaded: ${result.recordCount} records across ${result.tableCount} tables (${formatFileSize(result.sizeBytes)}).`,
      );
    } catch (err) {
      setBackupError(true);
      setBackupMessage(err instanceof Error ? err.message : "Backup export failed.");
    } finally {
      setBackupBusy(false);
    }
  }

  function handleClearWorkbook() {
    setWorkbook(null);
    setActiveSheetName("");
    setRoleOverrides({});
    setColumnMaps({});
    setParseError("");
    setExpandedRowNumbers({});
    setClassificationFilter("all");
    setVisibleLimit(PREVIEW_PAGE_SIZE);
    setExpandedInspectorSheets({});
    setShowRedactedModal(false);
    setCopyFeedback("");
  }

  function handleRoleChange(sheetName: string, nextRole: KnownSheetRole) {
    const sheet = workbook?.sheets.find((s) => s.name === sheetName);
    setRoleOverrides((prev) => ({ ...prev, [sheetName]: nextRole }));
    if (sheet) {
      setColumnMaps((prev) => ({
        ...prev,
        [sheetName]: autoMapColumns(sheet, nextRole),
      }));
    }
    setClassificationFilter("all");
    setExpandedRowNumbers({});
    setVisibleLimit(PREVIEW_PAGE_SIZE);
  }

  function handleColumnMapChange(sheetName: string, targetFieldKey: string, headerName: string) {
    setColumnMaps((prev) => ({
      ...prev,
      [sheetName]: {
        ...(prev[sheetName] ?? {}),
        [targetFieldKey]: headerName,
      },
    }));
  }

  function handleResetColumnMap(sheetName: string) {
    const sheet = workbook?.sheets.find((s) => s.name === sheetName);
    if (!sheet) return;
    const role = roleOverrides[sheetName] ?? sheet.detectedRole;
    setColumnMaps((prev) => ({
      ...prev,
      [sheetName]: autoMapColumns(sheet, role),
    }));
  }

  function toggleRowExpanded(key: string) {
    setExpandedRowNumbers((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  // Compute read-only dry-run analyses for every sheet
  const analyses = useMemo<Record<string, SheetAnalysis>>(() => {
    if (!workbook) return {};
    const out: Record<string, SheetAnalysis> = {};
    for (const sheet of workbook.sheets) {
      const role = roleOverrides[sheet.name] ?? sheet.detectedRole;
      const map = columnMaps[sheet.name] ?? {};
      out[sheet.name] = analyzeSheetPreview(sheet, role, map, dbSnapshot);
    }
    return out;
  }, [workbook, roleOverrides, columnMaps, dbSnapshot]);

  const dryRunSummary = useMemo(() => {
    if (!workbook) return null;
    return buildDryRunSummary(workbook, analyses);
  }, [workbook, analyses]);

  const fiveSheetReport = useMemo<FiveSheetInspectionReport | null>(() => {
    if (!workbook) return null;
    return buildFiveSheetInspectionReport(workbook);
  }, [workbook]);

  const redactedSummaryText = useMemo(() => {
    if (!fiveSheetReport) return "";
    return formatRedactedFiveSheetSummary(fiveSheetReport);
  }, [fiveSheetReport]);

  function toggleInspectorSheet(key: string) {
    setExpandedInspectorSheets((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleCopyRedactedSummary() {
    if (!redactedSummaryText) return;
    try {
      await navigator.clipboard.writeText(redactedSummaryText);
      setCopyFeedback("copied");
      window.setTimeout(() => setCopyFeedback(""), 2600);
    } catch {
      setCopyFeedback("failed");
    }
  }

  const activeSheet = workbook?.sheets.find((s) => s.name === activeSheetName) ?? null;
  const activeRole: KnownSheetRole = activeSheet
    ? roleOverrides[activeSheet.name] ?? activeSheet.detectedRole
    : "unknown";
  const activeRoleMeta = SHEET_ROLE_CATALOG[activeRole];
  const activeAnalysis = activeSheet ? analyses[activeSheet.name] ?? null : null;

  const filteredRows = useMemo(() => {
    if (!activeAnalysis) return [];
    if (classificationFilter === "all") return activeAnalysis.rows;
    return activeAnalysis.rows.filter((r) => r.classification === classificationFilter);
  }, [activeAnalysis, classificationFilter]);

  const filteredGroups = useMemo(() => {
    const groups = activeAnalysis?.groupedOrders ?? [];
    if (classificationFilter === "all") return groups;
    return groups.filter(
      (g) =>
        g.orderClassification === classificationFilter ||
        g.items.some((item) => item.classification === classificationFilter),
    );
  }, [activeAnalysis, classificationFilter]);

  const visibleRows = filteredRows.slice(0, visibleLimit);
  const visibleGroups = filteredGroups.slice(0, visibleLimit);

  return (
    <div className="yarn-inventory migration-workspace">
      <div className="yarn-heading">
        <div>
          <div className="eyebrow">DATA MIGRATION · PHASE 1.5</div>
          <h1>Import &amp; Migration</h1>
          <p>
            Inspect, map, and validate your Excel workbook 100% locally in your browser. Zero
            uploads, zero raw row persistence, and zero database writes during Phase 1.5.
          </p>
        </div>

        <div className="yarn-heading-actions">
          <button
            type="button"
            className="yarn-button yarn-button-secondary"
            onClick={() => void handleSafetyBackup()}
            disabled={backupBusy}
          >
            <Download size={16} />
            {backupBusy ? "Exporting backup…" : "Export safety backup"}
          </button>

          {workbook && (
            <button
              type="button"
              className="yarn-button yarn-button-secondary"
              onClick={handleClearWorkbook}
            >
              <X size={16} />
              Clear workbook
            </button>
          )}
        </div>
      </div>

      {/* Phase 1.5 Read-Only Safety Banner */}
      <div className="migration-safety-banner" role="status">
        <ShieldCheck size={18} />
        <div>
          <strong>Phase 1.5 Read-Only Inspection &amp; Preview Mode</strong>
          <span>
            100% browser-local parsing via ExcelJS. Raw workbook rows are never uploaded or saved
            to IndexedDB / localStorage. Existing DB records are read-only for conflict and
            duplicate checks.
          </span>
        </div>
        <span className="migration-lock-badge">
          <Lock size={12} /> DB writes locked
        </span>
      </div>

      {backupMessage && (
        <div
          className={backupError ? "yarn-error" : "inline-success"}
          role={backupError ? "alert" : "status"}
        >
          {backupError ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
          <span>{backupMessage}</span>
        </div>
      )}

      {parseError && (
        <div className="yarn-error" role="alert">
          <AlertTriangle size={16} />
          <span>{parseError}</span>
        </div>
      )}

      {/* Upload / Dropzone */}
      <section className="panel migration-upload-panel">
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.xlsm"
          className="migration-hidden-input"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />

        {!workbook ? (
          <div
            className={`migration-dropzone ${dragActive ? "drag-active" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
          >
            <span className="migration-drop-icon">
              <FileSpreadsheet size={28} strokeWidth={1.5} />
            </span>
            <h2>{parsing ? "Reading workbook locally…" : "Select your Excel workbook (.xlsx)"}</h2>
            <p>
              Drag and drop <strong>Management.xlsx</strong> here or click to browse your device.
              Processed entirely offline inside your browser.
            </p>
            <button
              type="button"
              className="yarn-button yarn-button-primary"
              disabled={parsing}
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
            >
              <Upload size={16} />
              {parsing ? "Parsing…" : "Choose .xlsx file"}
            </button>
            <small className="migration-hint">
              Supports .xlsx (and macro-ignored .xlsm). Legacy binary .xls files should be re-saved
              as .xlsx first.
            </small>
          </div>
        ) : (
          <div className="migration-workbook-bar">
            <div className="migration-workbook-info">
              <span className="migration-file-icon">
                <FileSpreadsheet size={22} />
              </span>
              <div>
                <strong>{workbook.fileName}</strong>
                <small>
                  {formatFileSize(workbook.fileSizeBytes)} · {workbook.sheetCount} sheet
                  {workbook.sheetCount === 1 ? "" : "s"} · Parsed{" "}
                  {new Date(workbook.parsedAt).toLocaleTimeString()} · Compared read-only against{" "}
                  {dbSnapshot.customers.length} customers, {dbSnapshot.orders.length} orders,{" "}
                  {dbSnapshot.products.length} products, {dbSnapshot.yarnLots.length} yarn lots
                </small>
              </div>
            </div>
            <button
              type="button"
              className="yarn-button yarn-button-secondary"
              disabled={parsing}
              onClick={() => fileInputRef.current?.click()}
            >
              <RefreshCw size={15} />
              Load another file
            </button>
          </div>
        )}
      </section>

      {/* Global Dry-Run Summary & Sheet Browser */}
      {workbook && dryRunSummary && (
        <>
          <div className="loopi-kpi-grid migration-kpi-grid">
            <div className="loopi-kpi-card">
              <small>Sheets found</small>
              <strong>{dryRunSummary.totalSheets}</strong>
              <span>
                {dryRunSummary.mappableSheets} mappable · {dryRunSummary.partialSheets} partial ·{" "}
                {dryRunSummary.needsDesignSheets} needs design
              </span>
            </div>
            <div className="loopi-kpi-card">
              <small>Data rows</small>
              <strong>{dryRunSummary.totalDataRows}</strong>
              <span>{dryRunSummary.emptySheets} empty sheet(s) skipped</span>
            </div>
            <div className="loopi-kpi-card">
              <small>New records</small>
              <strong>{dryRunSummary.counts.newCount}</strong>
              <span>Preview only</span>
            </div>
            <div className="loopi-kpi-card">
              <small>Linkable / Dupes</small>
              <strong>
                {dryRunSummary.counts.linkableCount} / {dryRunSummary.counts.possibleDuplicateCount}
              </strong>
              <span>Never auto-merged</span>
            </div>
            <div className="loopi-kpi-card">
              <small>Needs review</small>
              <strong>{dryRunSummary.counts.needsReviewCount}</strong>
              <span>Ambiguous / missing info</span>
            </div>
            <div className="loopi-kpi-card">
              <small>Invalid / Unmappable</small>
              <strong>
                {dryRunSummary.counts.invalidCount} / {dryRunSummary.counts.unmappableCount}
              </strong>
              <span>Held for Phase 2</span>
            </div>
          </div>

          {dryRunSummary.crossSheetWarnings.length > 0 && (
            <section className="panel migration-warnings-panel">
              <div className="migration-section-title">
                <AlertTriangle size={16} />
                <h3>Workbook &amp; financial integrity notices</h3>
              </div>
              <ul className="migration-warning-list">
                {dryRunSummary.crossSheetWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Phase 1.5 Anonymized Five-Sheet Structural Inspector */}
          {fiveSheetReport && (
            <section className="panel migration-inspector-panel">
              <div className="migration-inspector-head">
                <div>
                  <div className="eyebrow">ANONYMIZED 4-SHEET INSPECTOR · &apos;web&apos; EXCLUDED</div>
                  <h3>Structural preview of unmapped workbook sheets</h3>
                  <p className="migration-role-desc">
                    Inspects <strong>Prices of custom orders</strong>, <strong>discounts</strong>,{" "}
                    <strong>gifts list</strong>, and <strong>collection</strong> locally with conservative default-deny masking. The{" "}
                    <strong>web</strong> sheet is completely excluded (zero cells read). Names,
                    contacts, addresses, handles, URLs, free-text notes, and quoted formula strings
                    are masked automatically.
                  </p>
                </div>
                <button
                  type="button"
                  className="yarn-button yarn-button-primary"
                  onClick={() => {
                    setCopyFeedback("");
                    setShowRedactedModal(true);
                  }}
                >
                  <Eye size={15} />
                  Preview &amp; Copy Redacted Summary
                </button>
              </div>

              <div className="migration-inspector-stats">
                <span className="migration-meta-badge">
                  Found: {fiveSheetReport.foundCount}
                </span>
                <span className="migration-meta-badge">
                  Empty: {fiveSheetReport.emptyCount}
                </span>
                <span className="migration-meta-badge">
                  Missing: {fiveSheetReport.missingCount}
                </span>
                <span className="migration-meta-badge">
                  Redacted sample rows: {fiveSheetReport.totalSampleRows}
                </span>
              </div>

              <div className="migration-inspector-grid">
                {fiveSheetReport.sheets.map((inspected) => {
                  const isOpen = Boolean(expandedInspectorSheets[inspected.targetRole]);
                  return (
                    <article
                      key={inspected.targetRole}
                      className={`migration-inspector-card status-${inspected.status}`}
                    >
                      <button
                        type="button"
                        className="migration-inspector-card-head"
                        onClick={() => toggleInspectorSheet(inspected.targetRole)}
                        aria-expanded={isOpen}
                      >
                        <div className="migration-inspector-card-title">
                          {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          <strong>{inspected.targetDisplayName}</strong>
                          {inspected.actualSheetName &&
                            inspected.actualSheetName !== inspected.targetDisplayName && (
                              <small>(tab: &ldquo;{inspected.actualSheetName}&rdquo;)</small>
                            )}
                        </div>
                        <div className="migration-inspector-card-meta">
                          <span className={`migration-status-tag inspector-${inspected.status}`}>
                            {inspected.status === "found"
                              ? "Found"
                              : inspected.status === "empty"
                              ? "Empty"
                              : "Missing"}
                          </span>
                          <small>
                            {inspected.rowCount} rows · {inspected.columnCount} cols
                            {inspected.totalFormulaCells > 0
                              ? ` · ${inspected.totalFormulaCells} formula(s)`
                              : ""}
                            {inspected.validationCount > 0
                              ? ` · ${inspected.validationCount} dropdown(s)`
                              : ""}
                          </small>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="migration-inspector-card-body">
                          <small className="migration-privacy-line">{inspected.privacyNote}</small>

                          {inspected.columns.length > 0 && (
                            <div className="migration-inspector-cols">
                              <div className="eyebrow">
                                COLUMNS, TYPES, FORMULAS &amp; DROPDOWNS
                              </div>
                              <div className="migration-inspector-col-list">
                                {inspected.columns.map((col) => (
                                  <div key={col.header} className="migration-inspector-col-row">
                                    <strong>{col.sanitizedHeader}</strong>
                                    <span className="migration-meta-badge">{col.inferredType}</span>
                                    {col.sensitivityClass !== "general" && (
                                      <span className="migration-mask-badge">
                                        masked:{col.sensitivityClass}
                                      </span>
                                    )}
                                    <small>
                                      {col.nonEmptyCount}/{col.nonEmptyCount + col.emptyCount} filled
                                    </small>
                                    {col.formulaCount > 0 && (
                                      <small className="migration-formula-chip">
                                        {col.formulaCount} formula(s):{" "}
                                        <code>{col.formulaPatterns.slice(0, 2).join(" | ")}</code>
                                      </small>
                                    )}
                                    {col.hasDropdown && (
                                      <small className="migration-dv-chip">
                                        Dropdown:{" "}
                                        {col.dropdownOptionsRedacted.length > 0
                                          ? col.dropdownOptionsRedacted.slice(0, 8).join(", ")
                                          : "unresolved range"}
                                      </small>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {inspected.sampleRows.length > 0 && (
                            <div className="migration-inspector-samples">
                              <div className="eyebrow">
                                CONSERVATIVELY MASKED SAMPLE ROWS ({inspected.sampleRows.length})
                              </div>
                              <div className="migration-table-wrap">
                                <table className="migration-preview-table migration-redacted-table">
                                  <thead>
                                    <tr>
                                      <th>Row</th>
                                      {inspected.columns.map((col) => (
                                        <th key={col.header}>{col.sanitizedHeader}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {inspected.sampleRows.map((sRow) => (
                                      <tr key={sRow.rowNumber}>
                                        <td className="migration-td-row">#{sRow.rowNumber}</td>
                                        {inspected.columns.map((col) => (
                                          <td key={col.header}>
                                            {sRow.cells[col.sanitizedHeader] || (
                                              <span className="migration-muted-dash">—</span>
                                            )}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <div className="migration-layout">
            {/* Sheet Navigation Sidebar */}
            <aside className="panel migration-sheet-nav" aria-label="Workbook sheets">
              <div className="eyebrow">WORKBOOK SHEETS ({workbook.sheetCount})</div>
              <div className="migration-sheet-list">
                {workbook.sheets.map((sheet) => {
                  const analysis = analyses[sheet.name];
                  const isActive = sheet.name === activeSheetName;
                  const role = roleOverrides[sheet.name] ?? sheet.detectedRole;
                  const status: MappingReadiness = analysis?.mappingStatus ?? sheet.mappingStatus;
                  return (
                    <button
                      key={sheet.name}
                      type="button"
                      className={`migration-sheet-item ${isActive ? "active" : ""}`}
                      onClick={() => {
                        setActiveSheetName(sheet.name);
                        setClassificationFilter("all");
                        setExpandedRowNumbers({});
                        setVisibleLimit(PREVIEW_PAGE_SIZE);
                      }}
                    >
                      <div className="migration-sheet-item-top">
                        <strong title={sheet.name}>{sheet.name}</strong>
                        <span className="migration-row-count">{sheet.dataRowCount}</span>
                      </div>
                      <div className="migration-sheet-item-meta">
                        <span className={`migration-status-tag status-${status}`}>
                          {sheet.isEmpty ? "Empty" : READINESS_LABEL[status]}
                        </span>
                        <small>{SHEET_ROLE_CATALOG[role].label}</small>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Active Sheet Inspector */}
            <div className="migration-sheet-content">
              {activeSheet && activeAnalysis && (
                <>
                  {/* Sheet Header & Role Override */}
                  <section className="panel">
                    <div className="migration-sheet-header">
                      <div>
                        <div className="eyebrow">
                          SHEET {activeSheet.index + 1} · {READINESS_LABEL[activeAnalysis.mappingStatus].toUpperCase()}
                        </div>
                        <h2>{activeSheet.name}</h2>
                        <p className="migration-target-line">
                          <Database size={14} /> Target:{" "}
                          <strong>{activeRoleMeta.recommendedTarget}</strong>
                          <span className="migration-confidence">
                            Detection: {activeSheet.confidence}
                          </span>
                        </p>
                      </div>

                      <div className="migration-role-override">
                        <label htmlFor="sheet-role-select">Interpret sheet as</label>
                        <select
                          id="sheet-role-select"
                          value={activeRole}
                          onChange={(e) =>
                            handleRoleChange(activeSheet.name, e.target.value as KnownSheetRole)
                          }
                        >
                          {ASSIGNABLE_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {SHEET_ROLE_CATALOG[r].label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <p className="migration-role-desc">{activeRoleMeta.description}</p>

                    {activeAnalysis.sheetWarnings.length > 0 && (
                      <div className="migration-inline-warnings">
                        {activeAnalysis.sheetWarnings.map((w, i) => (
                          <div key={i} className="migration-inline-warning-row">
                            <AlertTriangle size={14} />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Phase 1.5 Budget Monthly Cash Flow Strip */}
                    {activeRole === "budget" && activeAnalysis.budgetCashFlowSummary && (
                      <div className="migration-phase15-strip">
                        <div className="migration-phase15-card">
                          <small>Opening balances (separate)</small>
                          <strong>
                            {formatExactTndMillimes(
                              activeAnalysis.budgetCashFlowSummary.openingBalancesTotalMillimes,
                            )}
                          </strong>
                          <span>
                            {activeAnalysis.budgetCashFlowSummary.openingBalanceCount} row(s) →{" "}
                            <code>monthlyCashBalances</code>
                            {activeAnalysis.budgetCashFlowSummary.openingBalancesUndatedCount > 0
                              ? ` · ${activeAnalysis.budgetCashFlowSummary.openingBalancesUndatedCount} undated`
                              : ""}
                          </span>
                        </div>
                        <div className="migration-phase15-card">
                          <small>Dated expenses</small>
                          <strong>
                            {formatExactTndMillimes(
                              activeAnalysis.budgetCashFlowSummary.datedExpensesTotalMillimes,
                            )}
                          </strong>
                          <span>
                            → <code>transactions (type: expense)</code>
                          </span>
                        </div>
                        <div className="migration-phase15-card">
                          <small>Undated expenses (kept unknown)</small>
                          <strong>
                            {activeAnalysis.budgetCashFlowSummary.undatedExpenseCount} row(s)
                          </strong>
                          <span>
                            {formatExactTndMillimes(
                              activeAnalysis.budgetCashFlowSummary.undatedExpensesTotalMillimes,
                            )}{" "}
                            · no date invented
                          </span>
                        </div>
                        <div className="migration-phase15-card">
                          <small>Duplicate review warnings</small>
                          <strong>
                            {activeAnalysis.budgetCashFlowSummary.duplicateWarningCount}
                          </strong>
                          <span>Never auto-skipped</span>
                        </div>
                      </div>
                    )}

                    {/* Phase 1.5 Materials Supplier Catalogue Strip */}
                    {activeRole === "materials" && (
                      <div className="migration-phase15-strip">
                        <div className="migration-phase15-card">
                          <small>Currency audit rule</small>
                          <strong>Already TND</strong>
                          <span>
                            {activeAnalysis.tndLabelOnlyCount ?? 0} row(s) had &ldquo;$&rdquo;
                            label — zero conversion applied
                          </span>
                        </div>
                        <div className="migration-phase15-card">
                          <small>Shipping rule</small>
                          <strong>Fixed per order</strong>
                          <span>Charged once regardless of quantity</span>
                        </div>
                        <div className="migration-phase15-card">
                          <small>Bulk offer rule</small>
                          <strong>exact-quantity: 10</strong>
                          <span>Applies ONLY at qty 10 (not 9, 11, 20, 30)</span>
                        </div>
                        <div className="migration-phase15-card">
                          <small>Target model</small>
                          <strong>Price Catalogue</strong>
                          <span>NOT inventory / NOT transactions</span>
                        </div>
                      </div>
                    )}

                    {/* Phase 1.5 Crochet Inventory Summary Strip */}
                    {activeRole === "crochet-inventory" && (
                      <div className="migration-phase15-strip">
                        <div className="migration-phase15-card">
                          <small>Quantity meaning</small>
                          <strong>Available to sell</strong>
                          <span>
                            Maps to <code>finishedStock.quantityOnHand</code>
                          </span>
                        </div>
                        <div className="migration-phase15-card">
                          <small>Zero-stock rows</small>
                          <strong>{activeAnalysis.zeroStockCount ?? 0} preserved</strong>
                          <span>Treated cleanly (never invalid or missing)</span>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Editable Column Mapping */}
                  {activeRoleMeta.fields.length > 0 && !activeSheet.isEmpty && (
                    <section className="panel">
                      <div className="section-heading">
                        <div>
                          <div className="eyebrow">COLUMN MAPPING</div>
                          <h3>Map Excel columns to Loopi Studio fields</h3>
                        </div>
                        <button
                          type="button"
                          className="yarn-button yarn-button-secondary"
                          onClick={() => handleResetColumnMap(activeSheet.name)}
                        >
                          <RefreshCw size={14} />
                          Auto-map
                        </button>
                      </div>

                      <div className="migration-mapping-grid">
                        {activeRoleMeta.fields.map((field) => {
                          const selected = activeAnalysis.columnMap[field.key] ?? "";
                          const dropdownOpts = selected
                            ? activeSheet.columnOptions[selected] ?? []
                            : [];
                          return (
                            <div key={field.key} className="migration-mapping-row">
                              <div className="migration-mapping-target">
                                <strong>
                                  {field.label}
                                  {field.required && <span className="migration-req"> *</span>}
                                </strong>
                                <small>{field.dbPath}</small>
                              </div>
                              <div className="migration-mapping-select-wrap">
                                <select
                                  value={selected}
                                  aria-label={`Map ${field.label}`}
                                  onChange={(e) =>
                                    handleColumnMapChange(
                                      activeSheet.name,
                                      field.key,
                                      e.target.value,
                                    )
                                  }
                                >
                                  <option value="">— Not mapped —</option>
                                  {activeSheet.headers.map((header) => (
                                    <option key={header} value={header}>
                                      {header}
                                    </option>
                                  ))}
                                </select>
                                {dropdownOpts.length > 0 && (
                                  <small className="migration-dv-chip">
                                    {dropdownOpts.length} Excel dropdown option
                                    {dropdownOpts.length === 1 ? "" : "s"} detected
                                  </small>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {activeAnalysis.unmappedColumns.length > 0 && (
                        <div className="migration-unmapped-note">
                          <strong>Unmapped extra columns preserved in raw metadata:</strong>{" "}
                          {activeAnalysis.unmappedColumns.join(", ")}
                        </div>
                      )}
                    </section>
                  )}

                  {/* Excel Dropdowns & Data Validations */}
                  {activeSheet.validations.length > 0 && (
                    <section className="panel">
                      <div className="eyebrow">DATA VALIDATION &amp; DROPDOWNS</div>
                      <h3>Extracted Excel dropdown lists ({activeSheet.validations.length})</h3>
                      <p className="migration-role-desc">
                        Detected from the workbook&apos;s native data validation rules so future
                        editable imported records can keep consistent choices.
                      </p>
                      <div className="migration-validation-grid">
                        {activeSheet.validations.map((dv, idx) => (
                          <div key={`${dv.address}-${idx}`} className="migration-validation-card">
                            <div className="migration-dv-top">
                              <strong>{dv.headerName ?? dv.address}</strong>
                              <span className="migration-status-tag status-mappable">{dv.type}</span>
                            </div>
                            <small>
                              Range: {dv.address}
                              {dv.rawFormula ? ` · Formula: ${dv.rawFormula}` : ""}
                            </small>
                            {dv.options.length > 0 ? (
                              <div className="migration-dv-preview">
                                <label htmlFor={`dv-preview-${idx}`}>
                                  {dv.options.length} option(s):
                                </label>
                                <select id={`dv-preview-${idx}`} defaultValue={dv.options[0]}>
                                  {dv.options.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ) : dv.unresolvedReason ? (
                              <small className="migration-dv-warn">{dv.unresolvedReason}</small>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Record Preview (Grouped Orders or Row Table) */}
                  <section className="panel">
                    <div className="migration-preview-head">
                      <div>
                        <div className="eyebrow">DRY-RUN RECORD PREVIEW</div>
                        <h3>
                          {activeRole === "orders" && ordersViewMode === "grouped"
                            ? `${activeAnalysis.groupedOrderCount ?? 0} grouped order(s) from ${activeSheet.dataRowCount} row(s)`
                            : `${activeSheet.dataRowCount} parsed row(s)`}
                        </h3>
                        {activeRole === "orders" &&
                          (activeAnalysis.unnumberedXOrderCount ?? 0) > 0 && (
                            <small className="migration-sub-note">
                              Includes {activeAnalysis.unnumberedXOrderCount} real unnumbered order(s)
                              with original order id &quot;x&quot; kept separate.
                            </small>
                          )}
                      </div>

                      {activeRole === "orders" && (
                        <div className="yarn-tabs">
                          <button
                            type="button"
                            className={ordersViewMode === "grouped" ? "active" : ""}
                            onClick={() => setOrdersViewMode("grouped")}
                          >
                            Grouped orders
                          </button>
                          <button
                            type="button"
                            className={ordersViewMode === "rows" ? "active" : ""}
                            onClick={() => setOrdersViewMode("rows")}
                          >
                            Individual rows
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Classification Filters */}
                    {!activeSheet.isEmpty && (
                      <div className="migration-filter-row">
                        {(
                          [
                            ["all", `All (${activeAnalysis.counts.total})`],
                            ["new", `New (${activeAnalysis.counts.newCount})`],
                            ["linkable", `Linkable (${activeAnalysis.counts.linkableCount})`],
                            [
                              "possible-duplicate",
                              `Possible duplicate (${activeAnalysis.counts.possibleDuplicateCount})`,
                            ],
                            [
                              "needs-review",
                              `Needs review (${activeAnalysis.counts.needsReviewCount})`,
                            ],
                            ["invalid", `Invalid (${activeAnalysis.counts.invalidCount})`],
                            [
                              "unmappable",
                              `Unmappable (${activeAnalysis.counts.unmappableCount})`,
                            ],
                          ] as [FilterOption, string][]
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            className={`filter-chip ${classificationFilter === value ? "active" : ""}`}
                            onClick={() => {
                              setClassificationFilter(value);
                              setVisibleLimit(PREVIEW_PAGE_SIZE);
                            }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}

                    {activeSheet.isEmpty ? (
                      <div className="migration-empty-state">
                        This worksheet contains no data rows to preview.
                      </div>
                    ) : activeRole === "orders" && ordersViewMode === "grouped" ? (
                      <div className="migration-order-groups">
                        {visibleGroups.map((group) => {
                          const isExpanded = Boolean(expandedRowNumbers[group.internalPreviewKey]);
                          return (
                            <article
                              key={group.internalPreviewKey}
                              className="migration-order-card"
                            >
                              <div className="migration-order-card-top">
                                <div className="migration-order-title">
                                  <strong>
                                    {group.isUnnumberedLegacyX
                                      ? `Unnumbered order (original: "x")`
                                      : group.isBlankOrderId
                                      ? `Unnumbered order (blank id)`
                                      : `Legacy Order ID: ${group.originalOrderId}`}
                                  </strong>
                                  <small>
                                    Internal preview identity:{" "}
                                    <code>{group.internalPreviewKey}</code>
                                  </small>
                                </div>
                                <div className="migration-order-badges">
                                  <span
                                    className={`migration-class-badge class-${group.orderClassification}`}
                                  >
                                    {CLASSIFICATION_LABEL[group.orderClassification]}
                                  </span>
                                  <span className="migration-meta-badge">
                                    {group.itemCount} item{group.itemCount === 1 ? "" : "s"}
                                  </span>
                                  <span className="migration-meta-badge">
                                    Order delivery: Not inferred
                                  </span>
                                </div>
                              </div>

                              <div className="migration-order-meta-grid">
                                <div>
                                  <small>Customer (Owner)</small>
                                  <strong>{group.ownerRaw || "— Blank —"}</strong>
                                  <span className="migration-inline-note">
                                    Customer status: {group.customerClassification}
                                    {group.customerMatchNote ? ` · ${group.customerMatchNote}` : ""}
                                  </span>
                                </div>
                                <div>
                                  <small>Overall order delivery / status</small>
                                  <strong>Not inferred from items</strong>
                                  <span className="migration-inline-note">
                                    Not marked delivered, cancelled, or ready automatically
                                  </span>
                                </div>
                                <div>
                                  <small>Item price sum (NOT assumed paid)</small>
                                  <strong>
                                    {group.deliverableSumMillimes !== null
                                      ? formatExactTndMillimes(group.deliverableSumMillimes)
                                      : `${formatExactTndMillimes(group.knownDeliverableSumMillimes)} + missing`}
                                  </strong>
                                  <span className="migration-inline-note">
                                    Payment status unknown · no date invented
                                  </span>
                                </div>
                              </div>

                              <div className="migration-order-items">
                                {group.items.map((item) => (
                                  <div key={item.rowNumber} className="migration-order-item-row">
                                    <span className="migration-row-num">R{item.rowNumber}</span>
                                    <div className="migration-order-item-main">
                                      <strong>{item.taskItem || "(Missing item)"}</strong>
                                      {item.notes && (
                                        <small className="migration-pending-note">
                                          Notes: {item.notes}{" "}
                                          <span className="migration-pending-badge">
                                            Pending review — original row kept
                                          </span>
                                        </small>
                                      )}
                                      <div className="migration-item-fields">
                                        <span
                                          className={`migration-item-field status-${item.productionStatus}`}
                                        >
                                          <b>Status:</b> {item.originalProductionStatus || "—"}
                                        </span>
                                        <span
                                          className={`migration-item-field posting-${item.postingState}`}
                                        >
                                          <b>posting status:</b> {item.postingStatus || "—"}
                                        </span>
                                        <span
                                          className={`migration-item-field done-${item.completionState}`}
                                        >
                                          <b>done:</b>{" "}
                                          {item.completionState === "completed-packaged-delivered"
                                            ? `${item.doneRaw} (completed, packaged & delivered)`
                                            : item.completionState === "not-fully-completed"
                                            ? `${item.doneRaw} (not fully completed)`
                                            : item.doneRaw || "—"}
                                        </span>
                                      </div>
                                      <small className="migration-item-trace">
                                        Excel row {item.rowNumber} · original order id:{" "}
                                        <code>{item.originalOrderId}</code>
                                      </small>
                                    </div>
                                    <strong className="migration-money">
                                      {item.priceMillimes !== null
                                        ? formatExactTndMillimes(item.priceMillimes)
                                        : item.deliverableRaw || "—"}
                                    </strong>
                                  </div>
                                ))}
                              </div>

                              {(group.warnings.length > 0 || group.errors.length > 0) && (
                                <div className="migration-card-notices">
                                  {group.errors.map((e, i) => (
                                    <div key={`e-${i}`} className="migration-notice-err">
                                      {e}
                                    </div>
                                  ))}
                                  {group.warnings.map((w, i) => (
                                    <div key={`w-${i}`} className="migration-notice-warn">
                                      {w}
                                    </div>
                                  ))}
                                </div>
                              )}

                              <button
                                type="button"
                                className="migration-raw-toggle"
                                onClick={() => toggleRowExpanded(group.internalPreviewKey)}
                              >
                                {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                {isExpanded ? "Hide original Excel data" : "Inspect original Excel data"}
                              </button>
                              {isExpanded && (
                                <pre className="migration-raw-json">
                                  {JSON.stringify(
                                    {
                                      sourceSheet: activeSheet.name,
                                      originalOrderId: group.originalOrderId,
                                      internalPreviewKey: group.internalPreviewKey,
                                      rows: group.items.map((it) => ({
                                        sourceSheet: it.sourceSheet,
                                        sourceRow: it.rowNumber,
                                        originalOrderId: it.originalOrderId,
                                        notePlacementStatus: it.notePlacementStatus,
                                        itemStatuses: {
                                          productionStatusRaw: it.originalProductionStatus,
                                          productionStatusNormalized: it.productionStatus,
                                          postingStatusRaw: it.postingStatus,
                                          postingStateNormalized: it.postingState,
                                          doneRaw: it.doneRaw,
                                          completionStateNormalized: it.completionState,
                                        },
                                        raw: it.rawOriginal,
                                      })),
                                    },
                                    null,
                                    2,
                                  )}
                                </pre>
                              )}
                            </article>
                          );
                        })}

                        {filteredGroups.length === 0 && (
                          <div className="migration-empty-state">
                            No grouped orders match this filter.
                          </div>
                        )}

                        {filteredGroups.length > visibleLimit && (
                          <button
                            type="button"
                            className="yarn-button yarn-button-secondary"
                            onClick={() => setVisibleLimit((prev) => prev + PREVIEW_PAGE_SIZE)}
                          >
                            Show {Math.min(PREVIEW_PAGE_SIZE, filteredGroups.length - visibleLimit)}{" "}
                            more orders ({filteredGroups.length - visibleLimit} remaining)
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="migration-table-wrap">
                        <table className="migration-preview-table">
                          <thead>
                            <tr>
                              <th>Row</th>
                              <th>Classification</th>
                              <th>Record summary</th>
                              <th>Amount / Match</th>
                              <th>Notices</th>
                              <th>Raw</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleRows.map((row) => {
                              const rowKey = `${activeSheet.name}-r${row.rowNumber}`;
                              const isExpanded = Boolean(expandedRowNumbers[rowKey]);
                              return (
                                <Fragment key={rowKey}>
                                  <tr>
                                    <td className="migration-td-row">#{row.rowNumber}</td>
                                    <td>
                                      <span
                                        className={`migration-class-badge class-${row.classification}`}
                                      >
                                        {CLASSIFICATION_LABEL[row.classification]}
                                      </span>
                                    </td>
                                    <td>
                                      <strong className="migration-cell-title">
                                        {row.summaryTitle}
                                      </strong>
                                      {row.summarySubtitle && (
                                        <small className="migration-cell-sub">
                                          {row.summarySubtitle}
                                        </small>
                                      )}
                                      <div className="migration-row-badges">
                                        {row.cashFlowEntryType === "opening-balance" && (
                                          <span className="migration-pill-tag tag-opening">
                                            Opening balance
                                          </span>
                                        )}
                                        {row.cashFlowEntryType === "expense" && (
                                          <span className="migration-pill-tag tag-expense">
                                            Expense
                                          </span>
                                        )}
                                        {activeRole === "crochet-inventory" && (
                                          <span className="migration-pill-tag tag-stock">
                                            Available to sell
                                          </span>
                                        )}
                                        {row.zeroStock && (
                                          <span className="migration-pill-tag tag-zero">
                                            0 stock (preserved)
                                          </span>
                                        )}
                                        {row.notePlacementStatus === "pending-review" && (
                                          <span className="migration-pending-badge">
                                            Note placement pending review
                                          </span>
                                        )}
                                        {row.dateIsUnknown && (
                                          <span className="migration-pill-tag tag-warn">
                                            Date unknown
                                          </span>
                                        )}
                                        {row.currencyAudit?.sourceCurrencySymbol === "$" && (
                                          <span
                                            className="migration-pill-tag tag-tnd"
                                            title={row.currencyAudit.note}
                                          >
                                            Raw: {row.currencyAudit.sourcePriceRaw} · Label only —
                                            no conversion
                                          </span>
                                        )}
                                        {row.cataloguePreview?.bulkOfferRule ===
                                          "exact-quantity: 10" && (
                                          <span className="migration-pill-tag tag-bulk">
                                            exact-quantity: 10
                                          </span>
                                        )}
                                      </div>

                                      {/* Materials Landed Cost Comparison (qty 1 / 5 / 10) */}
                                      {row.cataloguePreview &&
                                        row.cataloguePreview.landedCostComparisons.length > 0 && (
                                          <div className="migration-landed-grid">
                                            {row.cataloguePreview.landedCostComparisons.map((lc) => (
                                              <div
                                                key={lc.quantity}
                                                className={`migration-landed-cell ${
                                                  lc.bulkApplied ? "bulk-applied" : ""
                                                }`}
                                              >
                                                <small>
                                                  Qty {lc.quantity}
                                                  {lc.bulkApplied ? " (exact offer)" : ""}
                                                </small>
                                                <strong>
                                                  {formatExactTndMillimes(lc.landedTotalMillimes)}
                                                </strong>
                                                <span>
                                                  {formatExactTndMillimes(
                                                    lc.effectiveUnitCostMillimes,
                                                  )}
                                                  /ea
                                                </span>
                                              </div>
                                            ))}
                                            {row.cataloguePreview.shippingFeeMillimes !== null && (
                                              <small className="migration-landed-ship">
                                                Fixed shipping:{" "}
                                                {formatExactTndMillimes(
                                                  row.cataloguePreview.shippingFeeMillimes,
                                                )}{" "}
                                                once/order
                                              </small>
                                            )}
                                          </div>
                                        )}

                                      {row.internalPreviewKey && (
                                        <small className="migration-cell-sub">
                                          ID: <code>{row.internalPreviewKey}</code>
                                        </small>
                                      )}
                                    </td>
                                    <td>
                                      {row.moneyPreviewMillimes !== null &&
                                        row.moneyPreviewMillimes !== undefined && (
                                          <strong className="migration-money">
                                            {formatExactTndMillimes(row.moneyPreviewMillimes)}
                                          </strong>
                                        )}
                                      {row.matchedEntityLabel && (
                                        <small className="migration-cell-sub">
                                          {row.matchedEntityLabel}
                                        </small>
                                      )}
                                    </td>
                                    <td className="migration-td-notices">
                                      {row.errors.map((e, i) => (
                                        <div key={`e-${i}`} className="migration-notice-err">
                                          {e}
                                        </div>
                                      ))}
                                      {row.warnings.map((w, i) => (
                                        <div key={`w-${i}`} className="migration-notice-warn">
                                          {w}
                                        </div>
                                      ))}
                                      {row.errors.length === 0 && row.warnings.length === 0 && (
                                        <small className="migration-ok-text">Ready</small>
                                      )}
                                    </td>
                                    <td>
                                      <button
                                        type="button"
                                        className="migration-raw-toggle"
                                        onClick={() => toggleRowExpanded(rowKey)}
                                        aria-label={`Inspect raw row ${row.rowNumber}`}
                                      >
                                        {isExpanded ? (
                                          <ChevronDown size={14} />
                                        ) : (
                                          <ChevronRight size={14} />
                                        )}
                                        JSON
                                      </button>
                                    </td>
                                  </tr>
                                  {isExpanded && (
                                    <tr key={`${rowKey}-raw`} className="migration-raw-tr">
                                      <td colSpan={6}>
                                        <pre className="migration-raw-json">
                                          {JSON.stringify(
                                            {
                                              sourceSheet: activeSheet.name,
                                              sourceRow: row.rowNumber,
                                              originalOrderId: row.originalOrderId,
                                              notePlacementStatus: row.notePlacementStatus,
                                              cashFlowEntryType: row.cashFlowEntryType,
                                              zeroStock: row.zeroStock,
                                              dateIsUnknown: row.dateIsUnknown,
                                              currencyAudit: row.currencyAudit,
                                              cataloguePreview: row.cataloguePreview,
                                              mapped: row.mapped,
                                              rawOriginal: row.rawOriginal,
                                            },
                                            null,
                                            2,
                                          )}
                                        </pre>
                                      </td>
                                    </tr>
                                  )}
                                </Fragment>
                              );
                            })}
                          </tbody>
                        </table>

                        {filteredRows.length === 0 && (
                          <div className="migration-empty-state">
                            No rows match this filter.
                          </div>
                        )}

                        {filteredRows.length > visibleLimit && (
                          <div className="migration-more-wrap">
                            <button
                              type="button"
                              className="yarn-button yarn-button-secondary"
                              onClick={() => setVisibleLimit((prev) => prev + PREVIEW_PAGE_SIZE)}
                            >
                              Show {Math.min(PREVIEW_PAGE_SIZE, filteredRows.length - visibleLimit)}{" "}
                              more rows ({filteredRows.length - visibleLimit} remaining)
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                </>
              )}

              {/* Phase 2 Commit Guard */}
              <section className="panel migration-commit-guard">
                <div>
                  <div className="eyebrow">PHASE 2 · TRANSACTIONAL IMPORT</div>
                  <h3>Commit approved records to Loopi Studio</h3>
                  <p>
                    Locked during Phase 1.5. After reviewing your anonymized 5-sheet summary,
                    aligned previews, schema gaps, and safety backup, Phase 2 will enable atomic,
                    idempotent imports with rollback tracking.
                  </p>
                </div>
                <button type="button" className="yarn-button yarn-button-secondary" disabled>
                  <Lock size={15} />
                  Commit records (Phase 2 — Locked)
                </button>
              </section>
            </div>
          </div>
        </>
      )}

      {/* Explicit Redacted Summary Preview & Copy Modal */}
      {showRedactedModal && fiveSheetReport && (
        <div
          className="migration-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="redacted-modal-title"
          onClick={() => setShowRedactedModal(false)}
        >
          <div className="migration-modal" onClick={(e) => e.stopPropagation()}>
            <div className="migration-modal-head">
              <div>
                <div className="eyebrow">REVIEW BEFORE COPYING · ZERO NETWORK CALLS</div>
                <h2 id="redacted-modal-title">Anonymized 5-sheet structural summary</h2>
              </div>
              <button
                type="button"
                className="migration-modal-close"
                aria-label="Close redacted summary preview"
                onClick={() => setShowRedactedModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="migration-modal-notice">
              <ShieldCheck size={16} />
              <span>
                Please review the exact redacted text below before copying. Generated 100% locally
                using default-deny masking — nothing has been uploaded or saved.
              </span>
            </div>

            <pre className="migration-modal-pre">{redactedSummaryText}</pre>

            <div className="migration-modal-foot">
              <span className="migration-copy-status" role="status">
                {copyFeedback === "copied"
                  ? "Copied redacted summary to clipboard."
                  : copyFeedback === "failed"
                  ? "Clipboard blocked by browser — please select and copy the text manually."
                  : "Nothing copied automatically."}
              </span>
              <div className="migration-modal-actions">
                <button
                  type="button"
                  className="yarn-button yarn-button-secondary"
                  onClick={() => setShowRedactedModal(false)}
                >
                  Close
                </button>
                <button
                  type="button"
                  className="yarn-button yarn-button-primary"
                  onClick={() => void handleCopyRedactedSummary()}
                >
                  {copyFeedback === "copied" ? <Check size={15} /> : <Copy size={15} />}
                  {copyFeedback === "copied" ? "Copied" : "Copy redacted summary"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
