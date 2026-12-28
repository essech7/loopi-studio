-- ============================================================================
-- Loopi Studio — Phase A Row Level Security & Storage Isolation Policies
-- Migration: 0002_rls_policies.sql
--
-- Security model:
--   - RLS enabled AND forced on every workspace table.
--   - Only authenticated users who belong to `workspace_members` for a row's
--     `workspace_id` can read or write that row.
--   - Anonymous (`anon`) role has zero access to business data.
--   - `app_meta` is read-only for authenticated clients.
--   - Private Storage bucket `media-assets` enforces `<workspace_id>/<asset_id>`
--     path isolation.
-- ============================================================================

create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.user_id = auth.uid()
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public, anon;
grant execute on function public.is_workspace_member(uuid) to authenticated;

-- App compatibility metadata: read-only for signed-in clients
alter table public.app_meta enable row level security;
drop policy if exists app_meta_select_authenticated on public.app_meta;
create policy app_meta_select_authenticated
  on public.app_meta
  for select
  to authenticated
  using (true);

-- Workspaces: visible only to members; only owner can update/delete
alter table public.workspaces enable row level security;
alter table public.workspaces force row level security;

drop policy if exists workspaces_select_member on public.workspaces;
create policy workspaces_select_member
  on public.workspaces for select to authenticated
  using (public.is_workspace_member(id));

drop policy if exists workspaces_update_owner on public.workspaces;
create policy workspaces_update_owner
  on public.workspaces for update to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid());

-- Workspace members: users can view memberships in their own workspaces;
-- direct client inserts/deletes disabled (handled by bootstrap RPC)
alter table public.workspace_members enable row level security;
alter table public.workspace_members force row level security;

drop policy if exists workspace_members_select_self_or_ws on public.workspace_members;
create policy workspace_members_select_self_or_ws
  on public.workspace_members for select to authenticated
  using (user_id = auth.uid() or public.is_workspace_member(workspace_id));

-- Sync infrastructure tables scoped strictly to workspace members.
-- Clients may NEVER delete idempotency_keys (replay protection) or sync_conflicts (audit history).
alter table public.idempotency_keys enable row level security;
alter table public.idempotency_keys force row level security;
drop policy if exists idempotency_keys_member_all on public.idempotency_keys;
drop policy if exists idempotency_keys_member_select on public.idempotency_keys;
drop policy if exists idempotency_keys_member_insert on public.idempotency_keys;
drop policy if exists idempotency_keys_no_update on public.idempotency_keys;
drop policy if exists idempotency_keys_no_delete on public.idempotency_keys;
create policy idempotency_keys_member_select
  on public.idempotency_keys for select to authenticated
  using (public.is_workspace_member(workspace_id));
create policy idempotency_keys_member_insert
  on public.idempotency_keys for insert to authenticated
  with check (public.is_workspace_member(workspace_id));
create policy idempotency_keys_no_update
  on public.idempotency_keys for update to authenticated using (false);
create policy idempotency_keys_no_delete
  on public.idempotency_keys for delete to authenticated using (false);

alter table public.workspace_restore_epochs enable row level security;
alter table public.workspace_restore_epochs force row level security;
drop policy if exists restore_epochs_member_select on public.workspace_restore_epochs;
create policy restore_epochs_member_select
  on public.workspace_restore_epochs for select to authenticated
  using (public.is_workspace_member(workspace_id));

alter table public.sync_conflicts enable row level security;
alter table public.sync_conflicts force row level security;
drop policy if exists sync_conflicts_member_all on public.sync_conflicts;
drop policy if exists sync_conflicts_member_select on public.sync_conflicts;
drop policy if exists sync_conflicts_member_insert on public.sync_conflicts;
drop policy if exists sync_conflicts_member_update on public.sync_conflicts;
drop policy if exists sync_conflicts_no_delete on public.sync_conflicts;
create policy sync_conflicts_member_select
  on public.sync_conflicts for select to authenticated
  using (public.is_workspace_member(workspace_id));
create policy sync_conflicts_member_insert
  on public.sync_conflicts for insert to authenticated
  with check (public.is_workspace_member(workspace_id));
create policy sync_conflicts_member_update
  on public.sync_conflicts for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy sync_conflicts_no_delete
  on public.sync_conflicts for delete to authenticated using (false);

-- Enable & force RLS on all 42 business tables with strict workspace isolation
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
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('drop policy if exists %I_ws_select on public.%I', t, t);
    execute format('drop policy if exists %I_ws_insert on public.%I', t, t);
    execute format('drop policy if exists %I_ws_update on public.%I', t, t);
    execute format('drop policy if exists %I_ws_delete on public.%I', t, t);

    execute format(
      'create policy %I_ws_select on public.%I for select to authenticated using (public.is_workspace_member(workspace_id))',
      t, t
    );
    execute format(
      'create policy %I_ws_insert on public.%I for insert to authenticated with check (public.is_workspace_member(workspace_id))',
      t, t
    );
    execute format(
      'create policy %I_ws_update on public.%I for update to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id))',
      t, t
    );
    -- Hard deletes disabled for clients on synced tables (use deleted_at tombstone updates)
    execute format(
      'create policy %I_ws_delete on public.%I for delete to authenticated using (false)',
      t, t
    );
  end loop;
end;
$$;

-- Append-only enforcement: block client UPDATE on immutable audit/ledger/snapshot tables
drop policy if exists loyalty_events_ws_update on public.loyalty_events;
create policy loyalty_events_ws_update
  on public.loyalty_events for update to authenticated using (false);

drop policy if exists activity_logs_ws_update on public.activity_logs;
create policy activity_logs_ws_update
  on public.activity_logs for update to authenticated using (false);

drop policy if exists stock_movements_ws_update on public.stock_movements;
create policy stock_movements_ws_update
  on public.stock_movements for update to authenticated using (false);

drop policy if exists yarn_movements_ws_update on public.yarn_movements;
create policy yarn_movements_ws_update
  on public.yarn_movements for update to authenticated using (false);

drop policy if exists scoop_selection_snapshots_ws_update on public.scoop_selection_snapshots;
create policy scoop_selection_snapshots_ws_update
  on public.scoop_selection_snapshots for update to authenticated using (false);

drop policy if exists scoop_card_flips_ws_update on public.scoop_card_flips;
create policy scoop_card_flips_ws_update
  on public.scoop_card_flips for update to authenticated using (false);

-- RPC-only enforcement: direct client INSERT/UPDATE blocked on server-managed tables.
-- Authorized mutations run solely through SECURITY DEFINER RPCs (Phase B / Phase D).
drop policy if exists loyalty_cards_ws_insert on public.loyalty_cards;
create policy loyalty_cards_ws_insert
  on public.loyalty_cards for insert to authenticated with check (false);
drop policy if exists loyalty_cards_ws_update on public.loyalty_cards;
create policy loyalty_cards_ws_update
  on public.loyalty_cards for update to authenticated using (false);

drop policy if exists import_batches_ws_insert on public.import_batches;
create policy import_batches_ws_insert
  on public.import_batches for insert to authenticated with check (false);
drop policy if exists import_batches_ws_update on public.import_batches;
create policy import_batches_ws_update
  on public.import_batches for update to authenticated using (false);

drop policy if exists import_records_ws_insert on public.import_records;
create policy import_records_ws_insert
  on public.import_records for insert to authenticated with check (false);
drop policy if exists import_records_ws_update on public.import_records;
create policy import_records_ws_update
  on public.import_records for update to authenticated using (false);

-- Privacy note: `customers.notes` and `customers.special_notes` are visible to every member
-- inside the same workspace. Acceptable for the solo owner workspace; split into an owner-only
-- table before ever inviting non-owner/assistant roles.

-- Private Supabase Storage bucket for mediaAssets blobs.
-- Object paths are strictly immutable two-segment `<workspace_uuid>/<asset_filename>` keys.
-- Overwrites/upserts (UPDATE) are disabled: replace media by uploading a new asset ID and
-- deleting the superseded object after metadata points to the new ID.
insert into storage.buckets (id, name, public)
values ('media-assets', 'media-assets', false)
on conflict (id) do nothing;

drop policy if exists loopi_media_select on storage.objects;
create policy loopi_media_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'media-assets'
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9][A-Za-z0-9._-]{0,180}$'
    and name not like '%..%'
    and public.is_workspace_member(split_part(name, '/', 1)::uuid)
  );

drop policy if exists loopi_media_insert on storage.objects;
create policy loopi_media_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'media-assets'
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9][A-Za-z0-9._-]{0,180}$'
    and name not like '%..%'
    and public.is_workspace_member(split_part(name, '/', 1)::uuid)
  );

drop policy if exists loopi_media_update on storage.objects;
create policy loopi_media_update
  on storage.objects for update to authenticated
  using (false);

drop policy if exists loopi_media_delete on storage.objects;
create policy loopi_media_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'media-assets'
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9][A-Za-z0-9._-]{0,180}$'
    and name not like '%..%'
    and public.is_workspace_member(split_part(name, '/', 1)::uuid)
  );
