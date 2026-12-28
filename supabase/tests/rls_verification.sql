-- ============================================================================
-- Loopi Studio — Phase A.1 Executable RLS, Constraint & Privilege Test Suite
-- ============================================================================
-- STATUS: NOT RUN against a live PostgreSQL/Supabase instance in Phase A.1
--         (no external Supabase credentials or PostgreSQL server available).
--
-- Usage (NON-PRODUCTION / STAGING Supabase SQL Editor or psql):
--   1. Apply 0001_init_schema.sql, 0002_rls_policies.sql, 0003_workspace_bootstrap.sql.
--   2. Run this script as the migration owner (postgres). Everything executes
--      inside a transaction ending with ROLLBACK so zero test records persist.
--   3. All checks raise EXCEPTION immediately on failure.
-- ============================================================================

begin;

-- 1. Verify RLS AND FORCE ROW LEVEL SECURITY on all 42 business tables + infra tables
do $$
declare
  v_missing text[];
  v_expected text[] := array[
    'workspaces', 'workspace_members', 'idempotency_keys',
    'workspace_restore_epochs', 'sync_conflicts',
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
  select array_agg(t) into v_missing
  from unnest(v_expected) as t
  left join pg_class c on c.relname = t and c.relnamespace = 'public'::regnamespace
  where c.oid is null or not c.relrowsecurity or not c.relforcerowsecurity;

  if v_missing is not null then
    raise exception 'FAIL [RLS/FORCE]: missing or unforced tables: %', v_missing;
  end if;
  raise notice 'PASS [RLS/FORCE]: all % tables have ENABLE + FORCE ROW LEVEL SECURITY', array_length(v_expected, 1);
end;
$$;

-- 2. Verify function execution privileges
do $$
begin
  if has_function_privilege('anon', 'public.is_workspace_member(uuid)', 'EXECUTE') then
    raise exception 'FAIL [PRIV]: anon must not execute is_workspace_member';
  end if;
  if has_function_privilege('anon', 'public.ensure_default_workspace(text)', 'EXECUTE') then
    raise exception 'FAIL [PRIV]: anon must not execute ensure_default_workspace';
  end if;
  if has_function_privilege('authenticated', 'public.assign_sync_metadata()', 'EXECUTE') then
    raise exception 'FAIL [PRIV]: authenticated must not execute assign_sync_metadata directly';
  end if;
  if has_function_privilege('anon', 'public.assign_sync_metadata()', 'EXECUTE') then
    raise exception 'FAIL [PRIV]: anon must not execute assign_sync_metadata directly';
  end if;
  if not has_function_privilege('authenticated', 'public.ensure_default_workspace(text)', 'EXECUTE') then
    raise exception 'FAIL [PRIV]: authenticated must execute ensure_default_workspace';
  end if;
  raise notice 'PASS [PRIV]: function execution privileges match security policy';
end;
$$;

-- 3. Create two isolated test users & run end-to-end isolation, constraint, storage & RPC tests
do $$
declare
  v_user_a uuid := gen_random_uuid();
  v_user_b uuid := gen_random_uuid();
  v_ws_a uuid;
  v_ws_b uuid;
  v_ws_a_repeat uuid;
  v_cust_a uuid;
  v_prod_a uuid;
  v_fs_a uuid;
  v_order_a uuid;
  v_scoop_a uuid;
  v_snap_a uuid;
  v_flip_a uuid;
  v_batch_a uuid;
  v_count bigint;
  v_blocked boolean;
begin
  -- Seed minimal auth.users rows inside rolled-back transaction
  insert into auth.users (id, email) values
    (v_user_a, 'test-a-' || v_user_a::text || '@loopi.invalid'),
    (v_user_b, 'test-b-' || v_user_b::text || '@loopi.invalid');

  -- Bootstrap Workspace A (verify idempotency across two device calls)
  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select workspace_id into v_ws_a from public.ensure_default_workspace('Loopi Test A');
  select workspace_id into v_ws_a_repeat from public.ensure_default_workspace('Loopi Test A');
  if v_ws_a is null or v_ws_a <> v_ws_a_repeat then
    raise exception 'FAIL [BOOTSTRAP]: ensure_default_workspace not idempotent';
  end if;
  raise notice 'PASS [BOOTSTRAP]: ensure_default_workspace returns single idempotent workspace';

  -- Seed sample Workspace A records
  insert into public.customers (workspace_id, name, relationship)
  values (v_ws_a, 'Test Customer A', 'Fave') returning id into v_cust_a;

  insert into public.products (workspace_id, name)
  values (v_ws_a, 'Test Plushie A') returning id into v_prod_a;

  insert into public.finished_stock (workspace_id, product_id, quantity_on_hand, quantity_reserved, quantity_sold)
  values (v_ws_a, v_prod_a, 2, 1, 0) returning id into v_fs_a;

  insert into public.orders (workspace_id, order_number, customer_id, status)
  values (v_ws_a, 'ORD-TEST-A', v_cust_a, 'legacy-imported') returning id into v_order_a;

  -- Test non-negative & reserved finished_stock constraints
  v_blocked := false;
  begin
    update public.finished_stock set quantity_on_hand = 0 where id = v_fs_a;
  exception when check_violation then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [CHECK]: quantity_on_hand < quantity_reserved allowed'; end if;
  raise notice 'PASS [CHECK]: finished_stock rejects quantity_on_hand < quantity_reserved';

  -- Test custom_pricing_catalogue min > max check
  v_blocked := false;
  begin
    insert into public.custom_pricing_catalogue (workspace_id, name, min_price_millimes, max_price_millimes)
    values (v_ws_a, 'Bad Range', 50000, 20000);
  exception when check_violation then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [CHECK]: custom_pricing min > max allowed'; end if;
  raise notice 'PASS [CHECK]: custom_pricing_catalogue rejects min > max';

  -- Test sticker-awarded requires order_type and order_id
  v_blocked := false;
  begin
    insert into public.loyalty_events (workspace_id, customer_id, event_type, sticker_number)
    values (v_ws_a, v_cust_a, 'sticker-awarded', 1);
  exception when check_violation then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [CHECK]: sticker-awarded without order_type/order_id allowed'; end if;
  raise notice 'PASS [CHECK]: loyalty_events enforces order linkage for sticker-awarded';

  -- Test duplicate sticker-awarded rejected
  insert into public.loyalty_events (workspace_id, customer_id, order_type, order_id, event_type, sticker_number)
  values (v_ws_a, v_cust_a, 'order', v_order_a, 'sticker-awarded', 5);
  v_blocked := false;
  begin
    insert into public.loyalty_events (workspace_id, customer_id, order_type, order_id, event_type, sticker_number)
    values (v_ws_a, v_cust_a, 'order', v_order_a, 'sticker-awarded', 6);
  exception when unique_violation then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [UNIQUE]: duplicate sticker-awarded allowed'; end if;
  raise notice 'PASS [UNIQUE]: duplicate sticker-awarded blocked';

  -- Test RPC-only direct client writes blocked (loyalty_cards, import_batches, import_records)
  v_blocked := false;
  begin
    insert into public.loyalty_cards (workspace_id, customer_id, card_number)
    values (v_ws_a, v_cust_a, 1);
  exception when insufficient_privilege then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [RPC-ONLY]: direct INSERT to loyalty_cards allowed'; end if;

  v_blocked := false;
  begin
    insert into public.import_batches (workspace_id, source_filename, source_file_sha256, status)
    values (v_ws_a, 'test.xlsx', repeat('a', 64), 'preview');
  exception when insufficient_privilege then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [RPC-ONLY]: direct INSERT to import_batches allowed'; end if;
  raise notice 'PASS [RPC-ONLY]: direct writes to loyalty_cards and import_batches blocked';

  -- Test append-only protection on scoop_selection_snapshots & scoop_card_flips
  insert into public.scoop_orders (workspace_id, order_number, customer_id, status)
  values (v_ws_a, 'SCP-TEST-A', v_cust_a, 'pending') returning id into v_scoop_a;

  insert into public.scoop_selection_snapshots (
    workspace_id, scoop_order_id, version, tier_name, requested_card_count, actual_card_count
  ) values (v_ws_a, v_scoop_a, 1, 'Mini', 3, 3) returning id into v_snap_a;

  insert into public.scoop_card_flips (workspace_id, scoop_order_id, card_index, card_type)
  values (v_ws_a, v_scoop_a, 0, 'standard') returning id into v_flip_a;

  update public.scoop_selection_snapshots set tier_name = 'Tampered' where id = v_snap_a;
  get diagnostics v_count = row_count;
  if v_count <> 0 then raise exception 'FAIL [APPEND]: scoop_selection_snapshots updated'; end if;

  update public.scoop_card_flips set card_type = 'gold' where id = v_flip_a;
  get diagnostics v_count = row_count;
  if v_count <> 0 then raise exception 'FAIL [APPEND]: scoop_card_flips updated'; end if;
  raise notice 'PASS [APPEND]: scoop_selection_snapshots and scoop_card_flips updates blocked';

  -- Test idempotency_keys & sync_conflicts DELETE protection
  insert into public.idempotency_keys (workspace_id, client_op_id, operation_kind)
  values (v_ws_a, gen_random_uuid(), 'test-op');
  delete from public.idempotency_keys where workspace_id = v_ws_a;
  get diagnostics v_count = row_count;
  if v_count <> 0 then raise exception 'FAIL [DELETE]: client deleted idempotency_keys'; end if;

  insert into public.sync_conflicts (workspace_id, entity_type, entity_id, conflict_kind, client_op_id, local_payload)
  values (v_ws_a, 'orders', v_order_a::text, 'version-mismatch', gen_random_uuid(), '{}'::jsonb);
  delete from public.sync_conflicts where workspace_id = v_ws_a;
  get diagnostics v_count = row_count;
  if v_count <> 0 then raise exception 'FAIL [DELETE]: client deleted sync_conflicts'; end if;
  raise notice 'PASS [DELETE]: idempotency_keys and sync_conflicts deletions blocked';

  -- Test storage UUID validation & path depth
  v_blocked := false;
  begin
    insert into storage.objects (bucket_id, name) values ('media-assets', '------------------------------------/bad.png');
  exception when insufficient_privilege then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [STORAGE]: malformed 36-hyphen UUID accepted'; end if;

  v_blocked := false;
  begin
    insert into storage.objects (bucket_id, name) values ('media-assets', v_ws_a::text || '/sub/nested.png');
  exception when insufficient_privilege then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [STORAGE]: nested path accepted'; end if;
  raise notice 'PASS [STORAGE]: malformed UUID and nested storage paths blocked';

  -- Switch to User B and verify isolation
  perform set_config('request.jwt.claim.sub', v_user_b::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'role', 'authenticated')::text, true);
  select workspace_id into v_ws_b from public.ensure_default_workspace('Loopi Test B');

  select count(*) into v_count from public.customers where workspace_id = v_ws_a;
  if v_count <> 0 then raise exception 'FAIL [ISOLATION]: User B read % rows from Workspace A', v_count; end if;

  v_blocked := false;
  begin
    insert into public.customers (workspace_id, name) values (v_ws_a, 'Intruder');
  exception when insufficient_privilege then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [ISOLATION]: User B inserted into Workspace A'; end if;

  -- Cross-workspace FK test: User B cannot link Workspace B order to Workspace A customer
  v_blocked := false;
  begin
    insert into public.orders (workspace_id, order_number, customer_id, status)
    values (v_ws_b, 'ORD-XWS', v_cust_a, 'received');
  exception when foreign_key_violation then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [FK]: cross-workspace customer FK allowed'; end if;
  raise notice 'PASS [ISOLATION/FK]: User B isolated and cross-workspace FK rejected';

  -- Switch back to migration owner to test 'web' CHECK constraint & cross-workspace reassignment
  reset role;
  insert into public.import_batches (workspace_id, source_filename, source_file_sha256, status)
  values (v_ws_a, 'test.xlsx', repeat('b', 64), 'preview') returning id into v_batch_a;

  v_blocked := false;
  begin
    insert into public.import_records (
      workspace_id, batch_id, sheet_name, source_row, target_table, target_id, match_status, baseline_fingerprint
    ) values (v_ws_a, v_batch_a, 'web', 1, 'notes', gen_random_uuid()::text, 'skipped-review', 'fp');
  exception when check_violation then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [CHECK]: web sheet accepted into import_records'; end if;

  -- Cross-workspace row reassignment test
  v_blocked := false;
  begin
    update public.customers set workspace_id = v_ws_b where id = v_cust_a;
  exception when raise_exception then v_blocked := true;
  end;
  if not v_blocked then raise exception 'FAIL [TRIGGER]: workspace_id reassignment allowed'; end if;
  raise notice 'PASS [CHECK/TRIGGER]: web sheet rejected and workspace_id reassignment blocked';

  -- Anonymous role access check
  set local role anon;
  v_blocked := false;
  begin
    select count(*) into v_count from public.customers;
    if v_count > 0 then raise exception 'FAIL [ANON]: anon read rows'; end if;
  exception when insufficient_privilege then v_blocked := true;
  end;
  raise notice 'PASS [ANON]: anonymous role denied access to customers (blocked=%)', v_blocked;

  reset role;
end;
$$;

rollback;
