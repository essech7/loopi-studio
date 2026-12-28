-- ============================================================================
-- Loopi Studio — Phase A Foundational Cloud Schema (PostgreSQL / Supabase)
-- Migration: 0001_init_schema.sql
--
-- Non-destructive baseline for all 42 business tables (33 v7 + 9 v8),
-- multi-tenant workspace isolation, sync metadata, and confirmed Loopi rules.
--
-- Confirmed business invariants enforced in SQL:
--   - All currency amounts are BIGINT integer millimes (1 TND = 1000).
--   - Missing historical dates stay NULL (never invented).
--   - `orders.status` supports 'legacy-imported' without inferring delivery.
--   - `customers.relationship` distinguishes 'Fave' from 'Regulars'.
--   - `customers.notes` and `special_notes` are private admin columns.
--   - `loyalty_cards`: max 1 active card per customer; 10 stickers per card.
--   - `loyalty_events`: append-only, unique (order_type, order_id, event_type).
--   - `supplier_catalogue_items`: TND millimes preserved; bulk rule exact qty 10.
--   - `import_batches`: unique (workspace_id, source_file_sha256) non-failed lock.
--   - `import_records`: HARD REJECT 'web' sheet via CHECK constraint.
--   - `monthly_cash_balances`: strictly separate from income `transactions`.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Core Auth, Workspace, Sync Metadata & Compatibility Gate
-- ----------------------------------------------------------------------------

create table if not exists public.app_meta (
  id smallint primary key default 1 check (id = 1),
  schema_version smallint not null default 8,
  min_compatible_client_version smallint not null default 8,
  updated_at timestamptz not null default now()
);

insert into public.app_meta (id, schema_version, min_compatible_client_version)
values (1, 8, 8)
on conflict (id) do nothing;

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  current_server_seq bigint not null default 0,
  restore_epoch integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index if not exists idx_workspace_members_user on public.workspace_members (user_id);

create table if not exists public.idempotency_keys (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_op_id uuid not null,
  operation_kind text not null,
  response_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (workspace_id, client_op_id)
);

create table if not exists public.workspace_restore_epochs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  epoch integer not null,
  reason text not null,
  backup_format_version smallint,
  restored_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, epoch)
);

create table if not exists public.sync_conflicts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  entity_type text not null,
  entity_id text not null,
  conflict_kind text not null check (conflict_kind in ('version-mismatch', 'edit-vs-delete', 'financial-review', 'loyalty-lock')),
  client_op_id uuid not null,
  local_payload jsonb not null,
  server_payload jsonb,
  status text not null default 'open' check (status in ('open', 'resolved-local', 'resolved-server', 'resolved-merged')),
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_sync_conflicts_ws_status on public.sync_conflicts (workspace_id, status);

-- ----------------------------------------------------------------------------
-- 2. Shared Trigger Helpers: Monotonic server_seq & Optimistic row_version
-- ----------------------------------------------------------------------------

create or replace function public.assign_sync_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seq bigint;
begin
  -- Prevent cross-workspace row transfer and preserve immutable created_at on UPDATE
  if tg_op = 'UPDATE' then
    if new.workspace_id is distinct from old.workspace_id then
      raise exception 'Changing workspace_id on % is forbidden', tg_table_name;
    end if;
    new.created_at := old.created_at;
  end if;

  -- Serialize per-workspace sequence allocation (64-bit key) so incremental pulls never miss commits.
  -- IMPORTANT: On Supabase, migrations run as superuser/owner `postgres`, which bypasses
  -- FORCE ROW LEVEL SECURITY on `public.workspaces` during this SECURITY DEFINER update.
  -- If deploying under a non-superuser role, verify non-owner member writes succeed in live tests.
  perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text, 0));

  update public.workspaces
  set current_server_seq = current_server_seq + 1,
      updated_at = now()
  where id = new.workspace_id
  returning current_server_seq into v_seq;

  if v_seq is null then
    raise exception 'Workspace % not found', new.workspace_id;
  end if;

  new.server_seq := v_seq;

  if tg_op = 'INSERT' then
    new.row_version := coalesce(new.row_version, 1);
    new.created_at := coalesce(new.created_at, now());
    new.updated_at := coalesce(new.updated_at, now());
  else
    new.row_version := old.row_version + 1;
    new.updated_at := now();
  end if;

  return new;
end;
$$;

revoke all on function public.assign_sync_metadata() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Domain Tables (33 existing v7 + 9 new v8 = 42 business tables)
-- ----------------------------------------------------------------------------

-- 3.1 CRM & Loyalty (1 v7 + 2 v8)
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  instagram text,
  address text,
  preferred_contact_method text,
  relationship text check (relationship is null or relationship in ('University', 'Online', 'Fave', 'Regulars', 'Other')),
  legacy_order_count integer check (legacy_order_count is null or legacy_order_count >= 0),
  legacy_sticker_count integer check (legacy_sticker_count is null or legacy_sticker_count >= 0),
  aliases jsonb not null default '[]'::jsonb,
  -- Strictly private admin columns: NEVER project to recording theatre or customer-facing views.
  -- PRIVACY NOTE: RLS scopes rows by workspace_id; any member inside the same workspace can SELECT
  -- these columns. Safe for the solo Loopi owner workspace. If non-owner/assistant roles are ever
  -- invited, move notes/special_notes into an owner-only table or restrict column grants before inviting.
  notes text,
  special_notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_ws_seq on public.customers (workspace_id, server_seq);

create table if not exists public.loyalty_cards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  card_number integer not null check (card_number >= 1),
  stickers_count integer not null default 0 check (stickers_count between 0 and 10),
  stickers_total integer not null default 10 check (stickers_total = 10),
  status text not null default 'active' check (status in ('active', 'completed', 'archived')),
  is_historical_split boolean not null default false,
  completed_at timestamptz,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- At most one active loyalty card per customer
create unique index if not exists uq_loyalty_cards_one_active
  on public.loyalty_cards (workspace_id, customer_id)
  where status = 'active' and deleted_at is null;

create table if not exists public.loyalty_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  loyalty_card_id uuid references public.loyalty_cards(id) on delete restrict,
  order_type text check (order_type is null or order_type in ('order', 'custom-order', 'scoop-order')),
  order_id uuid,
  event_type text not null check (event_type in (
    'reward-reserved',
    'reward-released',
    'sticker-awarded',
    'card-completed',
    'card-opened',
    'historical-import-adjustment',
    'gift-selected'
  )),
  sticker_number integer check (sticker_number is null or sticker_number between 1 and 10),
  reward_percent integer check (reward_percent is null or reward_percent in (5, 10, 25, 50)),
  is_free_gift boolean not null default false,
  discount_millimes bigint check (discount_millimes is null or discount_millimes >= 0),
  gift_catalogue_id uuid,
  gift_custom_label text,
  gift_personal_note text,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_loyalty_sticker_requires_order check (
    event_type <> 'sticker-awarded' or (order_type is not null and order_id is not null)
  )
);

-- Prevent duplicate sticker awards for the same delivered order
create unique index if not exists uq_loyalty_sticker_per_order
  on public.loyalty_events (workspace_id, order_type, order_id, event_type)
  where order_id is not null and event_type = 'sticker-awarded' and deleted_at is null;

-- 3.2 Suppliers & Catalogues (1 v7 + 4 v8)
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  category text not null check (category in ('yarn', 'hooks-tools', 'packaging', 'charms-hardware', 'printing', 'other')),
  contact_name text,
  phone text,
  email text,
  website text,
  instagram text,
  location text,
  lead_time_days integer check (lead_time_days is null or lead_time_days >= 0),
  notes text,
  materials text,
  is_favorite boolean not null default false,
  is_archived boolean not null default false,
  aliases jsonb not null default '[]'::jsonb,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.supplier_catalogue_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  item_name text not null,
  material_category text,
  unit_label text,
  -- Already TND millimes (zero currency conversion)
  unit_price_millimes bigint not null check (unit_price_millimes >= 0),
  shipping_per_order_millimes bigint not null default 0 check (shipping_per_order_millimes >= 0),
  -- Bulk offer applies strictly to exact quantity (e.g. exact-quantity: 10 only)
  bulk_rule_type text check (bulk_rule_type is null or bulk_rule_type = 'exact-quantity'),
  bulk_exact_quantity integer check (bulk_exact_quantity is null or bulk_exact_quantity > 0),
  bulk_total_price_millimes bigint check (bulk_total_price_millimes is null or bulk_total_price_millimes >= 0),
  source_meta jsonb not null default '{}'::jsonb,
  notes text,
  is_archived boolean not null default false,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (bulk_rule_type is null and bulk_exact_quantity is null and bulk_total_price_millimes is null)
    or (bulk_rule_type = 'exact-quantity' and bulk_exact_quantity is not null and bulk_total_price_millimes is not null)
  )
);

create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text,
  season_or_drop text,
  status text not null default 'concept' check (status in ('concept', 'planned', 'active', 'archived')),
  is_archived boolean not null default false,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.custom_pricing_catalogue (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null, -- Product/design name, NEVER a customer name
  category text,
  reference_price_millimes bigint check (reference_price_millimes is null or reference_price_millimes >= 0),
  min_price_millimes bigint check (min_price_millimes is null or min_price_millimes >= 0),
  max_price_millimes bigint check (max_price_millimes is null or max_price_millimes >= 0),
  size_or_variant text,
  notes text,
  is_archived boolean not null default false,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_custom_pricing_min_max check (
    min_price_millimes is null or max_price_millimes is null or min_price_millimes <= max_price_millimes
  )
);

create table if not exists public.gifts_catalogue (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  made_status text not null check (made_status in ('previously-made', 'wishlist-idea')),
  estimated_value_millimes bigint check (estimated_value_millimes is null or estimated_value_millimes >= 0),
  description text,
  notes text,
  is_archived boolean not null default false,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.3 Media Metadata (binary Blob lives in private Supabase Storage bucket)
create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_type text not null check (owner_type in ('yarn', 'project', 'product', 'order', 'pattern', 'custom-order', 'scoop-card', 'other')),
  owner_id uuid not null,
  filename text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  storage_path text,
  sha256 text,
  upload_status text not null default 'local-only' check (upload_status in ('local-only', 'uploading', 'uploaded', 'failed')),
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.4 Projects, Products, Inventory & Yarn (10 v7)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  status text not null check (status in ('idea', 'planned', 'in-progress', 'paused', 'completed', 'archived')),
  description text,
  start_date text,
  deadline text,
  completed_at timestamptz,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  sku text,
  name text not null,
  category text,
  description text,
  base_price_millimes bigint check (base_price_millimes is null or base_price_millimes >= 0),
  production_cost_millimes bigint check (production_cost_millimes is null or production_cost_millimes >= 0),
  estimated_minutes integer,
  difficulty text check (difficulty is null or difficulty in ('beginner', 'intermediate', 'advanced')),
  material text,
  color_theme text,
  weight_grams numeric,
  is_active boolean not null default true,
  collection_id uuid references public.collections(id) on delete set null,
  is_prototype boolean not null default false,
  is_sellable boolean not null default true,
  scoop_eligible boolean,
  rarity text check (rarity is null or rarity in ('standard', 'purple', 'gold')),
  is_gold_upgrade_eligible boolean,
  image_media_id uuid,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finished_stock (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity_on_hand integer not null default 0 check (quantity_on_hand >= 0),
  quantity_reserved integer not null default 0 check (quantity_reserved >= 0),
  quantity_sold integer not null default 0 check (quantity_sold >= 0),
  location text,
  notes text,
  is_imported_baseline boolean not null default false,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, product_id),
  constraint chk_finished_stock_on_hand_ge_reserved check (quantity_on_hand >= quantity_reserved)
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  finished_stock_id uuid not null references public.finished_stock(id) on delete restrict,
  type text not null check (type in ('addition', 'reservation', 'release', 'fulfillment', 'adjustment', 'opening-balance')),
  quantity_change integer not null,
  reference_type text check (reference_type is null or reference_type in ('order', 'scoop', 'manual', 'migration')),
  reference_id text,
  idempotency_key text,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_stock_movements_idem
  on public.stock_movements (workspace_id, idempotency_key)
  where idempotency_key is not null;

create table if not exists public.yarn_lots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  brand text not null,
  yarn_name text not null,
  color text not null,
  color_code text,
  weight_category text,
  total_weight_grams numeric not null default 0 check (total_weight_grams >= 0),
  remaining_weight_grams numeric not null default 0 check (remaining_weight_grams >= 0),
  legacy_stock_grams numeric check (legacy_stock_grams is null or legacy_stock_grams >= 0),
  is_archived boolean not null default false,
  purchase_cost_millimes bigint,
  supplier_id uuid references public.suppliers(id) on delete set null,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.yarn_stock_batches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  yarn_lot_id uuid not null references public.yarn_lots(id) on delete restrict,
  quantity integer not null check (quantity >= 0),
  skein_weight_grams numeric not null check (skein_weight_grams > 0),
  purchase_date text,
  supplier_id uuid references public.suppliers(id) on delete set null,
  purchase_cost_millimes bigint,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.yarn_skeins (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  yarn_lot_id uuid not null references public.yarn_lots(id) on delete restrict,
  source_batch_id uuid references public.yarn_stock_batches(id) on delete set null,
  initial_weight_grams numeric not null check (initial_weight_grams > 0),
  remaining_weight_grams numeric not null check (remaining_weight_grams >= 0),
  status text not null check (status in ('available', 'depleted', 'archived')),
  opened_at timestamptz,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.yarn_allocations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  yarn_lot_id uuid not null references public.yarn_lots(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  reserved_grams numeric not null default 0 check (reserved_grams >= 0),
  consumed_grams numeric not null default 0 check (consumed_grams >= 0),
  status text not null check (status in ('reserved', 'partially-consumed', 'consumed', 'released')),
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.yarn_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  yarn_lot_id uuid not null references public.yarn_lots(id) on delete restrict,
  type text not null check (type in ('purchase', 'opened', 'reservation', 'release', 'consumption', 'adjustment', 'waste', 'legacy-migration', 'opening-balance')),
  quantity_grams numeric not null,
  quantity_skeins integer,
  reference_type text check (reference_type is null or reference_type in ('project', 'batch', 'skein', 'manual', 'migration')),
  reference_id text,
  idempotency_key text,
  description text not null,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_yarn_movements_idem
  on public.yarn_movements (workspace_id, idempotency_key)
  where idempotency_key is not null;

create table if not exists public.patterns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  description text,
  category text,
  difficulty text check (difficulty is null or difficulty in ('beginner', 'intermediate', 'advanced')),
  hook_size_mm numeric,
  yarn_weight text,
  html_content text,
  is_favorite boolean not null default false,
  notes text,
  tags jsonb not null default '[]'::jsonb,
  materials text,
  file_asset_id uuid,
  thumbnail_asset_id uuid,
  original_filename text,
  file_mime_type text,
  file_size_bytes bigint,
  file_uploaded_at timestamptz,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.5 Mystery Scoops (6 v7)
create table if not exists public.scoop_tiers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text,
  start_card_count integer not null check (start_card_count >= 0),
  price_millimes bigint not null check (price_millimes >= 0),
  is_active boolean not null default true,
  is_archived boolean not null default false,
  theme text,
  notes text,
  eligible_categories jsonb not null default '[]'::jsonb,
  eligible_product_ids jsonb not null default '[]'::jsonb,
  allowed_upgrade_types jsonb not null default '[]'::jsonb,
  upgrade_limit integer,
  max_gold_upgrades integer,
  extra_product_rules text,
  freebie_rules text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scoop_packs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text,
  tier_id uuid references public.scoop_tiers(id) on delete set null,
  card_count integer not null check (card_count >= 0),
  price_millimes bigint not null check (price_millimes >= 0),
  theme text,
  included_notes text,
  is_active boolean not null default true,
  is_archived boolean not null default false,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scoop_cards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  roman_numeral text,
  product_id uuid references public.products(id) on delete set null,
  category text,
  rarity text not null check (rarity in ('standard', 'purple', 'gold', 'wish-color')),
  lola_pose_id text,
  artwork_media_id uuid,
  frame_theme text check (frame_theme is null or frame_theme in ('dusty-rose', 'botanical-plum', 'antique-sepia', 'royal-gold')),
  admin_value_millimes bigint,
  copy_count integer not null default 1 check (copy_count >= 0),
  is_eligible boolean not null default true,
  is_available boolean not null default true,
  notes text,
  eligible_tier_ids jsonb not null default '[]'::jsonb,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scoop_orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_number text not null,
  customer_id uuid references public.customers(id) on delete restrict,
  tier_id uuid references public.scoop_tiers(id) on delete restrict,
  pack_id uuid references public.scoop_packs(id) on delete set null,
  tier_snapshot_name text,
  tier_snapshot_card_count integer,
  tier_snapshot_price_millimes bigint,
  pack_snapshot_name text,
  color_theme_preference text,
  skip_list text,
  notes text,
  status text not null,
  total_millimes bigint not null default 0,
  product_subtotal_millimes bigint,
  delivery_fee_millimes bigint,
  discount_millimes bigint,
  payment_status text check (payment_status is null or payment_status in ('unpaid', 'partial', 'paid')),
  paid_amount_millimes bigint,
  deadline text,
  packaging_status text,
  delivery_status text,
  estimated_delivery_date text,
  actual_delivery_date text,
  lucky_color text,
  preferred_colors jsonb not null default '[]'::jsonb,
  preferred_styles jsonb not null default '[]'::jsonb,
  customer_notes text,
  admin_notes text,
  packaging_cost_millimes bigint,
  additional_cost_millimes bigint,
  manual_product_cost_override_millimes bigint,
  extra_products_notes text,
  freebies_notes text,
  gold_upgrades_count integer,
  selection_locked boolean not null default false,
  active_snapshot_id uuid,
  -- Loyalty linkage (additive)
  reserved_loyalty_event_id uuid,
  loyalty_discount_percent integer check (loyalty_discount_percent is null or loyalty_discount_percent in (5, 10, 25, 50)),
  loyalty_free_gift boolean not null default false,
  gift_catalogue_id uuid references public.gifts_catalogue(id) on delete set null,
  gift_custom_label text,
  gift_personal_note text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scoop_selection_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  scoop_order_id uuid not null references public.scoop_orders(id) on delete cascade,
  version integer not null,
  is_locked boolean not null default false,
  is_active boolean not null default true,
  tier_name text not null,
  requested_card_count integer not null,
  actual_card_count integer not null,
  cards jsonb not null default '[]'::jsonb,
  gold_count integer not null default 0,
  purple_count integer not null default 0,
  wish_color_count integer not null default 0,
  audit_note text,
  replaced_by_snapshot_id uuid,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scoop_card_flips (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  scoop_order_id uuid not null references public.scoop_orders(id) on delete cascade,
  card_index integer not null,
  card_type text not null check (card_type in ('standard', 'purple', 'gold', 'wish-color')),
  is_upgraded boolean not null default false,
  scoop_card_id uuid,
  card_title_snapshot text,
  card_category_snapshot text,
  lola_pose_id_snapshot text,
  artwork_media_id_snapshot uuid,
  frame_theme_snapshot text,
  product_id_snapshot uuid,
  product_name_snapshot text,
  product_cost_snapshot_millimes bigint,
  allocation_reason text,
  snapshot_id uuid,
  flipped_at timestamptz,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scoop_card_allocations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  scoop_card_flip_id uuid not null references public.scoop_card_flips(id) on delete cascade,
  finished_stock_id uuid not null references public.finished_stock(id) on delete restrict,
  allocation_type text not null check (allocation_type in ('primary', 'bonus', 'upgrade')),
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.6 Custom & Regular Orders (3 v7)
create table if not exists public.custom_orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  request_number text not null,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null,
  contact_info text,
  source text not null check (source in ('instagram-dm', 'whatsapp', 'website', 'in-person', 'other')),
  requested_product text not null,
  description text not null default '',
  budget_millimes bigint,
  preferred_colors text,
  preferred_style text,
  notes text,
  requested_delivery_date text,
  internal_notes text,
  attachment_asset_ids jsonb not null default '[]'::jsonb,
  review_status text not null check (review_status in ('pending-review', 'approved', 'rejected')),
  rejection_reason text,
  quotation_millimes bigint,
  agreed_total_millimes bigint,
  product_subtotal_millimes bigint,
  delivery_fee_millimes bigint,
  discount_millimes bigint,
  estimated_delivery_date text,
  estimated_delivery_time text,
  production_notes text,
  payment_status text check (payment_status is null or payment_status in ('unpaid', 'partial', 'paid')),
  paid_amount_millimes bigint,
  progress_status text,
  packaging_status text,
  delivery_status text,
  reserved_loyalty_event_id uuid,
  loyalty_discount_percent integer check (loyalty_discount_percent is null or loyalty_discount_percent in (5, 10, 25, 50)),
  loyalty_free_gift boolean not null default false,
  gift_catalogue_id uuid references public.gifts_catalogue(id) on delete set null,
  gift_custom_label text,
  gift_personal_note text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_number text not null,
  original_order_id text,
  customer_id uuid references public.customers(id) on delete set null,
  status text not null check (status in (
    'received', 'confirmed', 'in-production', 'ready',
    'shipped', 'delivered', 'cancelled', 'refunded', 'legacy-imported'
  )),
  -- Nullable so historical undated orders NEVER receive fabricated dates
  order_date text,
  deadline text,
  total_millimes bigint not null default 0,
  product_subtotal_millimes bigint,
  delivery_fee_millimes bigint,
  discount_millimes bigint,
  payment_status text check (payment_status is null or payment_status in ('unpaid', 'partial', 'paid')),
  paid_amount_millimes bigint,
  order_type text check (order_type is null or order_type in ('custom', 'ready-made')),
  packaging_status text,
  delivery_status text,
  notes text,
  reserved_loyalty_event_id uuid,
  loyalty_discount_percent integer check (loyalty_discount_percent is null or loyalty_discount_percent in (5, 10, 25, 50)),
  loyalty_free_gift boolean not null default false,
  gift_catalogue_id uuid references public.gifts_catalogue(id) on delete set null,
  gift_custom_label text,
  gift_personal_note text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  description text not null,
  quantity integer not null check (quantity >= 1),
  unit_price_millimes bigint not null check (unit_price_millimes >= 0),
  -- Item-level statuses preserved independently (NEVER aggregated into order delivery)
  production_status text check (production_status is null or production_status in ('Not started', 'In progress', 'Blocked', 'Completed')),
  posting_status text check (posting_status is null or posting_status in ('yes', 'no')),
  completion_status text check (completion_status is null or completion_status in ('yes', 'no')),
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.7 Finances & Cash Flow (2 v7 + 1 v8)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  category text not null,
  description text not null,
  amount_millimes bigint not null check (amount_millimes >= 0),
  -- Nullable so undated historical entries remain unknown
  date text,
  order_id uuid references public.orders(id) on delete set null,
  scoop_order_id uuid references public.scoop_orders(id) on delete set null,
  custom_order_id uuid references public.custom_orders(id) on delete set null,
  order_type text check (order_type is null or order_type in ('scoop', 'custom', 'ready-made', 'other')),
  payment_method text,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  category text not null,
  period_type text not null check (period_type in ('monthly', 'custom')),
  period_month text,
  start_date text not null,
  end_date text not null,
  limit_millimes bigint not null check (limit_millimes >= 0),
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Strictly separate from cash-basis income transactions
create table if not exists public.monthly_cash_balances (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  month_key text, -- YYYY-MM or NULL if source date unknown
  label text not null,
  opening_balance_millimes bigint not null,
  source_meta jsonb not null default '{}'::jsonb,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.8 Studio Operations (5 v7)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  description text,
  status text not null check (status in ('todo', 'in-progress', 'done')),
  priority text not null check (priority in ('low', 'medium', 'high')),
  due_date text,
  category text,
  project_id uuid references public.projects(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  calendar_event_id uuid,
  sort_order integer,
  completed_at timestamptz,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.brand_designs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  material_type text not null,
  template_id text not null,
  primary_color text not null,
  accent_color text not null,
  background_color text not null,
  text_color text not null,
  heading_font text not null,
  body_font text not null,
  show_lola boolean not null default true,
  show_social_handle boolean not null default true,
  social_handle text not null default '',
  slogan text not null default '',
  front_heading text not null default '',
  front_subheading text not null default '',
  front_body text not null default '',
  back_heading text not null default '',
  back_body text not null default '',
  back_footer text not null default '',
  loyalty_stamps_total integer default 10,
  loyalty_reward_text text,
  loyalty_rule_text text,
  elements_order jsonb not null default '[]'::jsonb,
  is_favorite boolean not null default false,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  date text not null,
  end_date text,
  start_time text,
  end_time text,
  category text not null,
  color text,
  description text,
  notes text,
  linked_task_id uuid,
  linked_order_id uuid,
  linked_project_id uuid,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  content text not null default '',
  category text not null default 'General',
  tags jsonb not null default '[]'::jsonb,
  is_pinned boolean not null default false,
  is_favorite boolean not null default false,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  description text,
  category text not null,
  image_data_url text,
  url text,
  estimated_price_millimes bigint,
  priority text not null check (priority in ('low', 'medium', 'high')),
  status text not null check (status in ('planned', 'researching', 'purchased', 'completed', 'archived')),
  notes text,
  sort_order integer not null default 0,
  linked_project_id uuid references public.projects(id) on delete set null,
  linked_task_id uuid references public.tasks(id) on delete set null,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.9 Hybrid Notification State & Workspace Settings (2 v7)
-- Smart reminders are computed LOCALLY per device; only user read/dismiss/snooze state syncs.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  dedupe_key text not null,
  type text not null,
  title text not null,
  message text not null,
  severity text not null check (severity in ('info', 'warning', 'urgent')),
  entity_type text,
  entity_id text,
  is_read boolean not null default false,
  is_dismissed boolean not null default false,
  is_archived boolean not null default false,
  snoozed_until timestamptz,
  scheduled_for timestamptz,
  triggered_at timestamptz not null default now(),
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, dedupe_key)
);

-- Keyed settings: only shared workspace settings belong here; device prefs stay local
create table if not exists public.settings (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  key text not null,
  value jsonb not null default '{}'::jsonb,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, key)
);

-- 3.10 Audit Logs & Excel Migration Traceability (1 v7 + 2 v8)
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  action text not null,
  entity_type text not null,
  entity_id text,
  description text not null,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_filename text not null,
  source_file_sha256 text not null check (char_length(source_file_sha256) = 64),
  included_sheets jsonb not null default '[]'::jsonb,
  excluded_sheets jsonb not null default '["web"]'::jsonb,
  status text not null check (status in ('preview', 'committing', 'completed', 'rolled-back', 'failed')),
  summary_counts jsonb not null default '{}'::jsonb,
  committed_by uuid references auth.users(id) on delete set null,
  committed_at timestamptz,
  rolled_back_at timestamptz,
  notes text,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One-time migration guarantee: same workbook SHA-256 cannot commit twice in a workspace
create unique index if not exists uq_import_batches_sha256
  on public.import_batches (workspace_id, source_file_sha256)
  where status in ('committing', 'completed');

create table if not exists public.import_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  batch_id uuid not null references public.import_batches(id) on delete restrict,
  sheet_name text not null check (lower(trim(sheet_name)) <> 'web'),
  source_row integer not null check (source_row >= 1),
  target_table text not null,
  target_id text not null,
  original_order_id text,
  match_status text not null check (match_status in ('created', 'linked-existing', 'skipped-review', 'rolled-back')),
  baseline_fingerprint text not null,
  source_meta jsonb not null default '{}'::jsonb,
  row_version integer not null default 1,
  server_seq bigint not null default 0,
  schema_version smallint not null default 8,
  origin_device text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_import_records_batch on public.import_records (workspace_id, batch_id);
create index if not exists idx_import_records_target on public.import_records (workspace_id, target_table, target_id);

-- ----------------------------------------------------------------------------
-- 4. Attach sync metadata trigger to all 42 business tables
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
  tables text[] := array[
    'customers', 'loyalty_cards', 'loyalty_events',
    'suppliers', 'supplier_catalogue_items', 'collections',
    'custom_pricing_catalogue', 'gifts_catalogue',
    'media_assets', 'projects', 'products',
    'finished_stock', 'stock_movements',
    'yarn_lots', 'yarn_stock_batches', 'yarn_skeins', 'yarn_allocations', 'yarn_movements',
    'patterns',
    'scoop_tiers', 'scoop_packs', 'scoop_cards', 'scoop_orders',
    'scoop_selection_snapshots', 'scoop_card_flips', 'scoop_card_allocations',
    'custom_orders', 'orders', 'order_items',
    'transactions', 'budgets', 'monthly_cash_balances',
    'tasks', 'brand_designs', 'calendar_events', 'notes', 'wishlist_items',
    'notifications', 'settings', 'activity_logs',
    'import_batches', 'import_records'
  ];
begin
  foreach t in array tables loop
    execute format('drop trigger if exists trg_%I_sync_meta on public.%I', t, t);
    execute format(
      'create trigger trg_%I_sync_meta before insert or update on public.%I for each row execute function public.assign_sync_metadata()',
      t, t
    );
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Workspace-Scoped Composite Foreign Keys (prevents cross-workspace links)
-- ----------------------------------------------------------------------------
-- Requires PostgreSQL 15+ (standard on Supabase) for `ON DELETE SET NULL (col)`.
do $$
declare
  parent_tbl text;
  parent_tables text[] := array[
    'customers', 'loyalty_cards', 'suppliers', 'collections', 'gifts_catalogue',
    'projects', 'products', 'finished_stock',
    'yarn_lots', 'yarn_stock_batches',
    'scoop_tiers', 'scoop_packs', 'scoop_orders', 'scoop_card_flips',
    'custom_orders', 'orders', 'tasks', 'import_batches'
  ];
begin
  foreach parent_tbl in array parent_tables loop
    execute format(
      'alter table public.%I drop constraint if exists %I',
      parent_tbl, 'uq_' || parent_tbl || '_ws_id'
    );
    execute format(
      'alter table public.%I add constraint %I unique (workspace_id, id)',
      parent_tbl, 'uq_' || parent_tbl || '_ws_id'
    );
  end loop;
end;
$$;

-- Replace single-column FKs with composite (workspace_id, fk_col) FKs
alter table public.loyalty_cards drop constraint if exists loyalty_cards_customer_id_fkey;
alter table public.loyalty_cards add constraint loyalty_cards_ws_customer_fkey
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete restrict;

alter table public.loyalty_events drop constraint if exists loyalty_events_customer_id_fkey;
alter table public.loyalty_events add constraint loyalty_events_ws_customer_fkey
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete restrict;

alter table public.loyalty_events drop constraint if exists loyalty_events_loyalty_card_id_fkey;
alter table public.loyalty_events add constraint loyalty_events_ws_card_fkey
  foreign key (workspace_id, loyalty_card_id) references public.loyalty_cards(workspace_id, id) on delete restrict;

alter table public.supplier_catalogue_items drop constraint if exists supplier_catalogue_items_supplier_id_fkey;
alter table public.supplier_catalogue_items add constraint supplier_cat_ws_supplier_fkey
  foreign key (workspace_id, supplier_id) references public.suppliers(workspace_id, id) on delete restrict;

alter table public.products drop constraint if exists products_collection_id_fkey;
alter table public.products add constraint products_ws_collection_fkey
  foreign key (workspace_id, collection_id) references public.collections(workspace_id, id) on delete set null (collection_id);

alter table public.finished_stock drop constraint if exists finished_stock_product_id_fkey;
alter table public.finished_stock add constraint finished_stock_ws_product_fkey
  foreign key (workspace_id, product_id) references public.products(workspace_id, id) on delete restrict;

alter table public.stock_movements drop constraint if exists stock_movements_finished_stock_id_fkey;
alter table public.stock_movements add constraint stock_movements_ws_fs_fkey
  foreign key (workspace_id, finished_stock_id) references public.finished_stock(workspace_id, id) on delete restrict;

alter table public.yarn_lots drop constraint if exists yarn_lots_supplier_id_fkey;
alter table public.yarn_lots add constraint yarn_lots_ws_supplier_fkey
  foreign key (workspace_id, supplier_id) references public.suppliers(workspace_id, id) on delete set null (supplier_id);

alter table public.yarn_stock_batches drop constraint if exists yarn_stock_batches_yarn_lot_id_fkey;
alter table public.yarn_stock_batches add constraint yarn_batches_ws_lot_fkey
  foreign key (workspace_id, yarn_lot_id) references public.yarn_lots(workspace_id, id) on delete restrict;

alter table public.yarn_stock_batches drop constraint if exists yarn_stock_batches_supplier_id_fkey;
alter table public.yarn_stock_batches add constraint yarn_batches_ws_supplier_fkey
  foreign key (workspace_id, supplier_id) references public.suppliers(workspace_id, id) on delete set null (supplier_id);

alter table public.yarn_skeins drop constraint if exists yarn_skeins_yarn_lot_id_fkey;
alter table public.yarn_skeins add constraint yarn_skeins_ws_lot_fkey
  foreign key (workspace_id, yarn_lot_id) references public.yarn_lots(workspace_id, id) on delete restrict;

alter table public.yarn_skeins drop constraint if exists yarn_skeins_source_batch_id_fkey;
alter table public.yarn_skeins add constraint yarn_skeins_ws_batch_fkey
  foreign key (workspace_id, source_batch_id) references public.yarn_stock_batches(workspace_id, id) on delete set null (source_batch_id);

alter table public.yarn_allocations drop constraint if exists yarn_allocations_yarn_lot_id_fkey;
alter table public.yarn_allocations add constraint yarn_allocations_ws_lot_fkey
  foreign key (workspace_id, yarn_lot_id) references public.yarn_lots(workspace_id, id) on delete restrict;

alter table public.yarn_allocations drop constraint if exists yarn_allocations_project_id_fkey;
alter table public.yarn_allocations add constraint yarn_allocations_ws_project_fkey
  foreign key (workspace_id, project_id) references public.projects(workspace_id, id) on delete restrict;

alter table public.yarn_movements drop constraint if exists yarn_movements_yarn_lot_id_fkey;
alter table public.yarn_movements add constraint yarn_movements_ws_lot_fkey
  foreign key (workspace_id, yarn_lot_id) references public.yarn_lots(workspace_id, id) on delete restrict;

alter table public.scoop_packs drop constraint if exists scoop_packs_tier_id_fkey;
alter table public.scoop_packs add constraint scoop_packs_ws_tier_fkey
  foreign key (workspace_id, tier_id) references public.scoop_tiers(workspace_id, id) on delete set null (tier_id);

alter table public.scoop_cards drop constraint if exists scoop_cards_product_id_fkey;
alter table public.scoop_cards add constraint scoop_cards_ws_product_fkey
  foreign key (workspace_id, product_id) references public.products(workspace_id, id) on delete set null (product_id);

alter table public.scoop_orders drop constraint if exists scoop_orders_customer_id_fkey;
alter table public.scoop_orders add constraint scoop_orders_ws_customer_fkey
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete restrict;

alter table public.scoop_orders drop constraint if exists scoop_orders_tier_id_fkey;
alter table public.scoop_orders add constraint scoop_orders_ws_tier_fkey
  foreign key (workspace_id, tier_id) references public.scoop_tiers(workspace_id, id) on delete restrict;

alter table public.scoop_orders drop constraint if exists scoop_orders_pack_id_fkey;
alter table public.scoop_orders add constraint scoop_orders_ws_pack_fkey
  foreign key (workspace_id, pack_id) references public.scoop_packs(workspace_id, id) on delete set null (pack_id);

alter table public.scoop_orders drop constraint if exists scoop_orders_gift_catalogue_id_fkey;
alter table public.scoop_orders add constraint scoop_orders_ws_gift_fkey
  foreign key (workspace_id, gift_catalogue_id) references public.gifts_catalogue(workspace_id, id) on delete set null (gift_catalogue_id);

alter table public.scoop_selection_snapshots drop constraint if exists scoop_selection_snapshots_scoop_order_id_fkey;
alter table public.scoop_selection_snapshots add constraint scoop_snapshots_ws_order_fkey
  foreign key (workspace_id, scoop_order_id) references public.scoop_orders(workspace_id, id) on delete cascade;

alter table public.scoop_card_flips drop constraint if exists scoop_card_flips_scoop_order_id_fkey;
alter table public.scoop_card_flips add constraint scoop_flips_ws_order_fkey
  foreign key (workspace_id, scoop_order_id) references public.scoop_orders(workspace_id, id) on delete cascade;

alter table public.scoop_card_allocations drop constraint if exists scoop_card_allocations_scoop_card_flip_id_fkey;
alter table public.scoop_card_allocations add constraint scoop_allocs_ws_flip_fkey
  foreign key (workspace_id, scoop_card_flip_id) references public.scoop_card_flips(workspace_id, id) on delete cascade;

alter table public.scoop_card_allocations drop constraint if exists scoop_card_allocations_finished_stock_id_fkey;
alter table public.scoop_card_allocations add constraint scoop_allocs_ws_fs_fkey
  foreign key (workspace_id, finished_stock_id) references public.finished_stock(workspace_id, id) on delete restrict;

alter table public.custom_orders drop constraint if exists custom_orders_customer_id_fkey;
alter table public.custom_orders add constraint custom_orders_ws_customer_fkey
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete set null (customer_id);

alter table public.custom_orders drop constraint if exists custom_orders_gift_catalogue_id_fkey;
alter table public.custom_orders add constraint custom_orders_ws_gift_fkey
  foreign key (workspace_id, gift_catalogue_id) references public.gifts_catalogue(workspace_id, id) on delete set null (gift_catalogue_id);

alter table public.orders drop constraint if exists orders_customer_id_fkey;
alter table public.orders add constraint orders_ws_customer_fkey
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete set null (customer_id);

alter table public.orders drop constraint if exists orders_gift_catalogue_id_fkey;
alter table public.orders add constraint orders_ws_gift_fkey
  foreign key (workspace_id, gift_catalogue_id) references public.gifts_catalogue(workspace_id, id) on delete set null (gift_catalogue_id);

alter table public.order_items drop constraint if exists order_items_order_id_fkey;
alter table public.order_items add constraint order_items_ws_order_fkey
  foreign key (workspace_id, order_id) references public.orders(workspace_id, id) on delete cascade;

alter table public.order_items drop constraint if exists order_items_product_id_fkey;
alter table public.order_items add constraint order_items_ws_product_fkey
  foreign key (workspace_id, product_id) references public.products(workspace_id, id) on delete set null (product_id);

alter table public.transactions drop constraint if exists transactions_order_id_fkey;
alter table public.transactions add constraint transactions_ws_order_fkey
  foreign key (workspace_id, order_id) references public.orders(workspace_id, id) on delete set null (order_id);

alter table public.transactions drop constraint if exists transactions_scoop_order_id_fkey;
alter table public.transactions add constraint transactions_ws_scoop_fkey
  foreign key (workspace_id, scoop_order_id) references public.scoop_orders(workspace_id, id) on delete set null (scoop_order_id);

alter table public.transactions drop constraint if exists transactions_custom_order_id_fkey;
alter table public.transactions add constraint transactions_ws_custom_fkey
  foreign key (workspace_id, custom_order_id) references public.custom_orders(workspace_id, id) on delete set null (custom_order_id);

alter table public.tasks drop constraint if exists tasks_project_id_fkey;
alter table public.tasks add constraint tasks_ws_project_fkey
  foreign key (workspace_id, project_id) references public.projects(workspace_id, id) on delete set null (project_id);

alter table public.tasks drop constraint if exists tasks_order_id_fkey;
alter table public.tasks add constraint tasks_ws_order_fkey
  foreign key (workspace_id, order_id) references public.orders(workspace_id, id) on delete set null (order_id);

alter table public.wishlist_items drop constraint if exists wishlist_items_linked_project_id_fkey;
alter table public.wishlist_items add constraint wishlist_ws_project_fkey
  foreign key (workspace_id, linked_project_id) references public.projects(workspace_id, id) on delete set null (linked_project_id);

alter table public.wishlist_items drop constraint if exists wishlist_items_linked_task_id_fkey;
alter table public.wishlist_items add constraint wishlist_ws_task_fkey
  foreign key (workspace_id, linked_task_id) references public.tasks(workspace_id, id) on delete set null (linked_task_id);

alter table public.import_records drop constraint if exists import_records_batch_id_fkey;
alter table public.import_records add constraint import_records_ws_batch_fkey
  foreign key (workspace_id, batch_id) references public.import_batches(workspace_id, id) on delete restrict;

-- Enforce workspace ownership on loyalty_events.gift_catalogue_id as well
alter table public.loyalty_events add constraint loyalty_events_ws_gift_fkey
  foreign key (workspace_id, gift_catalogue_id) references public.gifts_catalogue(workspace_id, id) on delete set null (gift_catalogue_id);

