# Loopi Studio — Phase A Architecture Notes, Audits & Recovery Procedure

## 1. File-Level Phase A Checklist

- [x] Harden `.gitignore` (backups, encrypted exports, `*.xlsm`, `dev-dist/`, `supabase/.temp/`, `.aistudio/`).
- [x] Initialize Git repository (`main`), record working v7 baseline commit (`4ec07ca`), tag `baseline-v7`.
- [x] Create `.env.example` (public `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` placeholders only).
- [x] Author PostgreSQL migrations (`0001_init_schema.sql`, `0002_rls_policies.sql`, `0003_workspace_bootstrap.sql`) covering all 42 business tables + RLS + Storage + workspace bootstrap RPC.
- [x] Author `supabase/tests/rls_verification.sql` (manual two-account isolation & SQL constraint test script).
- [x] Install `@supabase/supabase-js` and create `src/cloud/supabaseClient.ts` + `src/cloud/CloudAccountPanel.tsx` (Settings integration, zero API-key UI).
- [x] Upgrade Dexie to v8 (`src/db/database.ts`): additive 9 business tables + 4 local-only sync metadata tables + optional fields on existing tables (zero destructive migration).
- [x] Preserve backward-compatible backup & restore (`src/db/backup.ts`): `BACKUP_FORMAT_VERSION = 8` supporting v1–v8 restores + **AES-256-GCM passphrase-encrypted portable export/import** (Web Crypto PBKDF2-SHA256 + random salt + IV).
- [x] Create foundational mutation gateway (`src/db/repo.ts`) with explicit **sync classification registry** (only genuine business mutations enqueue into `syncOutbox`).
- [x] Fix independently testable v7/A.1 compatibility bugs (`paymentStatus ??` / `"unknown"` preservation, null `tx.date` guards, `legacy-imported`/`refunded` KPI exclusion, `BrandAtelier` 10-sticker default, `BackupSettings` v1–v8 copy + validate-before-safety-backup, `notifications.ts` derived yarn stock + normalized scoop statuses + `0`-stock noise, `MysteryScoops` `"Order value"` label with not-cash-collected note).
- [x] Hard-skip the `web` workbook sheet **before reading any cell values** in `src/utils/excelMigration.ts` and remove `web` from `src/utils/redactedInspector.ts`.
- [x] Apply safe mobile/tablet CSS improvements (`env(safe-area-inset-*)`, `<=1024px` drawer breakpoint, `>=44px` tap targets, `>=16px` mobile inputs, `dvh` modals, `<440px` topbar polish).
- [ ] **Manual owner action (external blocker):** Provision live Supabase project, configure `.env.local`, disable public signups, enable MFA, apply SQL migrations, run `supabase/tests/rls_verification.sql`.

---

## 2. Classification of Existing Database Writes (153 sites across 28 files)

> **Rule:** Only genuine **shared business-data mutations** enter `syncOutbox`. Device-specific preferences, temporary UI state, and locally computed notification scans stay **local-only**.

| File | Writes | Sync Class | Notes for Phase B |
| :--- | :---: | :--- | :--- |
| `src/components/MysteryScoops.tsx` | 25 | **SYNC (business + RPC)** | Tiers/packs/orders/payments/allocations/stock moves. Payment & allocation ops must use atomic RPCs. |
| `src/components/PatternLibrary.tsx` | 10 | **SYNC (row + Storage)** | Pattern rows sync; `mediaAssets` blobs go to private Storage bucket (`media-assets`). |
| `src/components/CardLibrary.tsx` | 10 | **SYNC (row + Storage)** | Card definitions sync; custom artwork blobs go to private Storage. |
| `src/utils/scoopRandomizer.ts` | 9 | **SYNC (immutable snapshot)** | Selection snapshots & flips are append-only/lock-once records. |
| `src/components/YarnInventory.tsx` | 9 | **SYNC (ledger RPC)** | See §3 Inventory Migration Map below. |
| `src/components/InspirationWishlist.tsx` | 9 | **SYNC (field-merge)** | Wishlist, linked project/task creation. |
| `src/components/CustomOrdersManager.tsx` | 9 | **SYNC (strict + RPC)** | Requests, quotes, approvals, payments, loyalty hooks. |
| `src/components/FinishedStock.tsx` | 8 | **SYNC (ledger RPC)** | See §3 Inventory Migration Map below. |
| `src/components/CustomersOrders.tsx` | 7 | **SYNC (strict + RPC)** | Orders, items, customers (keep `notes`/`specialNotes` separate & private). |
| `src/components/TodoList.tsx` | 6 | **SYNC (field-merge)** | Task CRUD and `sortOrder`. |
| `src/components/NotificationsCenter.tsx` | 6 | **HYBRID (state-only)** | Sync only explicit user `isRead`/`isDismissed`/`isArchived`/`snoozedUntil` keyed by `dedupeKey`. |
| `src/components/BrandAtelier.tsx` | 6 | **SYNC (field-merge)** | Saved brand print designs (starter default updated to 10 stickers). |
| `src/components/SuppliersManager.tsx` | 5 | **SYNC (field-merge)** | Suppliers & future TND/`exact-quantity: 10` catalogue items. |
| `src/components/CalendarWorkspace.tsx` | 5 | **SYNC (field-merge)** | Calendar events & dragged task due dates. |
| `src/components/FinancesIdeas.tsx` | 4 | **SYNC (strict conflict)** | Transactions (`income`/`expense`) — **never** silent LWW. |
| `src/components/BudgetTracker.tsx` | 4 | **SYNC (field-merge)** | Category budgets. |
| `src/components/ScoopPrepStudio.tsx` | 3 | **SYNC (snapshot lock)** | Prep sessions & locked snapshots (zero private customer notes projected). |
| `src/components/ProductCatalog.tsx` | 3 | **SYNC (field-merge)** | Products, optional `collectionId`, `isPrototype`/`isSellable`. |
| `src/components/NotebookZone.tsx` | 3 | **SYNC (field-merge)** | Studio notes. |
| `src/utils/notifications.ts` | 2 | **LOCAL-ONLY (computed)** | `syncSmartNotifications()` computes alerts locally from synced data; `notification-prefs` can be workspace or device-scoped. |
| `src/components/OverviewDashboard.tsx` | 2 | **LOCAL-ONLY (UI layout)** | `db.settings.put({ key: "dashboard-widgets" })` is per-device layout preference — do **not** enqueue to `syncOutbox`. |
| `src/components/CardRevealTheatre.tsx` | 2 | **SYNC (immutable flips)** | Flip reveal records linked to saved snapshot. |
| `src/utils/preferences.ts` | 1 | **LOCAL-ONLY (device)** | `atelier-preferences` (sound, volume, motion, haptics, sidebarCollapsed) stay local per device. |
| `src/utils/format.ts` | 1 | **SYNC (append-only)** | `logActivity()` writes append-only `activityLogs`. |
| `src/utils/excelMigration.ts` | 1 | **RPC-ONLY (Phase D)** | One-time `commit_migration_batch()` locked by `source_file_sha256`. |
| `src/db/backup.ts` | 1 | **RPC-ONLY (Restore)** | Local restore uses `restore_workspace_epoch()` once cloud sync is active. |
| `src/components/ProjectsManager.tsx` | 1 | **SYNC (field-merge)** | Projects CRUD. |
| `src/components/IncomeTracker.tsx` | 1 | **READ-ONLY** | Query only (regex match was inside `toArray()`). |

---

## 3. Inventory Mutation Map & Opening-Stock Parity Plan

Before adopting server-recomputed append-only stock ledgers in Phase B, **no existing inventory calculation is replaced** during Phase A.

### A. Finished Stock (`finishedStock` + `stockMovements`)
- **Current quantity sources & derived values:**
  - `available = Math.max(0, quantityOnHand - quantityReserved)` (`FinishedStock.tsx:215`, `notifications.ts:137`)
  - `quantityOnHand`, `quantityReserved`, `quantitySold` stored directly on `finishedStock`.
- **Every current mutation site:**
  1. `FinishedStock.tsx:91–135` (`handleAddStock`): increments `quantityOnHand` + appends `stockMovements(type="addition")`.
  2. `FinishedStock.tsx:166–189` (`handleAdjustStock`): guards `newOnHand >= quantityReserved`, updates `quantityOnHand` + appends `stockMovements(type="adjustment")`.
  3. `MysteryScoops.tsx:736–755`: allocates stock for card flip (`scoopCardAllocations` + updates `finishedStock` + `stockMovements`).
  4. `MysteryScoops.tsx:779–805`: reverses/fulfills stock on scoop status change (`finishedStock` + `stockMovements`).
  5. `scoopRandomizer.ts`: reads/checks available finished stock during selection generation.
- **Opening-stock migration semantics (Phase A.1 helper in `src/utils/inventoryAccounting.ts`):**
  - Sum **only physical movement types**: `addition`, `adjustment`, `fulfillment`, and `opening-balance`.
  - **Explicitly exclude** `reservation` and `release` entries — those track `quantityReserved` only and must **never** be summed into `quantityOnHand` (otherwise a reserved-then-fulfilled item would double-count as `-2`).
  - If `delta = existing.quantityOnHand - physicalMovementSum !== 0`, emit **one** idempotent `stockMovements` row with `type = 'opening-balance'`, `referenceType = 'migration'`, `quantityChange = delta`, `idempotencyKey = 'opening-fs:' || finishedStock.id`.
  - **Parity invariant:** `SUM(stock_movements.quantity_change WHERE type IN ('addition','adjustment','fulfillment','opening-balance'))` equals pre-migration `quantityOnHand` **exactly** for every row (including untouched `0`-stock imported baseline rows).
  - Duplicate retries hit `UNIQUE (workspace_id, idempotency_key)` and safely no-op.

### B. Yarn Inventory (`yarnLots` + `yarnStockBatches` + `yarnSkeins` + `yarnAllocations` + `yarnMovements`)
- **Current quantity sources & derived values (`YarnInventory.tsx:113–164`):**
  - `batchStock = SUM(yarnStockBatches.quantity * yarnStockBatches.skeinWeightGrams)`
  - `skeinStock = SUM(yarnSkeins.remainingWeightGrams WHERE status !== 'archived')`
  - `legacyStock = lot.legacyStockGrams ?? lot.remainingWeightGrams ?? 0`
  - `physical = batchStock + skeinStock + legacyStock`
  - `reserved = SUM(max(0, reservedGrams - consumedGrams) WHERE status IN ('reserved', 'partially-consumed'))`
  - `available = Math.max(0, physical - reserved)`
  - *Phase A.1 update:* `notifications.ts` and `OverviewDashboard.tsx` now compute derived `physical` stock via `computeYarnLotStock()` instead of reading `lot.remainingWeightGrams` directly, and `YarnInventory.tsx` records `referenceId` (`batch.id` or `skein.id`) on purchase movements.
- **Every current mutation site:**
  1. `YarnInventory.tsx:228–254`: create/edit `yarnLots` (initializes `legacyStockGrams: 0`).
  2. `YarnInventory.tsx:276–314`: archive/restore/delete empty `yarnLots`.
  3. `YarnInventory.tsx:364–416`: add stock (`batch` or individual `skein`) + append `yarnMovements(type="purchase")`.
- **Opening-stock migration semantics (for Phase B):**
  - Preserve existing `yarnStockBatches`, `yarnSkeins`, `yarnAllocations`, and `legacyStockGrams` verbatim — **zero recalculation or deletion**.
  - `materials` Excel sheet maps **only** to `supplierCatalogueItems` (never `yarnLots`).
  - Record an idempotent `yarnMovements(type="opening-balance", idempotencyKey='opening-yarn:' || lot.id)` if `legacyStockGrams > 0` without a prior `legacy-migration` movement.
  - **Parity invariant:** Before/after `physical`, `reserved`, and `available` grams match to `0.0g` for every lot.

---

## 4. Supabase Pricing, Automated Backups & PITR Evaluation

Based on current Supabase pricing (verified Dec 2026):

| Tier | Cost | Database / Storage | Automated Backups | Auto-Pause | Fit for Loopi Studio |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Free** | $0/mo | 500 MB DB, 1 GB Storage | **None** | Pauses after 7 days idle | Dev / testing only — **not recommended for live business data** |
| **Pro** | **$25/mo** *(includes $10 compute credit covering Micro)* | 8 GB DB, 100 GB Storage | **Daily backups (7-day retention, DB only)** | Never pauses | **Recommended for launch** + weekly portable encrypted exports |
| **Pro + PITR add-on** | **+$100/mo** *(7-day window, billed hourly/pro-rated)* | Same + WAL second-level recovery (~2 min RPO) | Replaces daily backups (physical, non-downloadable) | Never pauses | **Defer** for steady-state; optionally enable **temporarily** for a few hours during the one-time production Excel migration |

**Important gap:** Supabase database backups do **not** include Supabase Storage files (`media-assets` blobs) or Auth settings. Therefore Loopi Studio pairs cloud daily backups with the **portable encrypted v8 backup** (AES-256-GCM) containing all 42 tables + media blobs.

### Phase A.1 Security, Privacy & Phase B Restore Coordination Notes
- **Phase B `restore_workspace_epoch()` contract:** Once bidirectional cloud sync is active, local restore (`src/db/backup.ts`) must not silently overwrite a live cloud workspace. Phase B must coordinate restoration through `restore_workspace_epoch()`, advance the workspace sync epoch, and clear/reconcile local-only metadata tables (`syncOutbox`, `syncState`, `syncConflicts`, `mediaBlobCache`) while preserving device-local `settings` keys (`atelier-preferences`, `dashboard-widgets`).
- **Workspace-member privacy note (`customers.notes` / `customers.special_notes`):** These fields are visible to authenticated workspace members under RLS. They must never be projected into public views, unauthenticated endpoints, reveal theatre overlays, or shared exports.
- **Live concurrency verification (`supabase/tests/rls_verification.sql`):** Because no live PostgreSQL/Supabase instance is attached in this sandbox environment, executable PL/pgSQL assertions and concurrent `bootstrap_workspace()` / `assign_sync_metadata()` advisory-lock contention tests are **NOT RUN** here and must be executed against a staging Supabase project before Phase B rollout.

---

## 5. Git Recovery Procedure

Every phase uses a dedicated commit on `main`. Baseline v7 is tagged `baseline-v7` (`4ec07ca`).

```bash
# Inspect commit history & tags
git log --oneline --decorate

# Compare current state against the v7 baseline
git diff baseline-v7

# Recover a single file safely without losing other work
git checkout baseline-v7 -- path/to/file.ts

# Roll back an entire phase cleanly (preserves history)
git revert <commit-hash>

# Emergency read-only branch from the original v7 baseline
git checkout -b recover-v7 baseline-v7
```

*(Never run `git reset --hard` or `git clean -fd` unless you have saved a fresh backup of any local uncommitted work.)*
