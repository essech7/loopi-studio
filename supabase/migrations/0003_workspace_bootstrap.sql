-- ============================================================================
-- Loopi Studio — Phase A Workspace Bootstrap RPC
-- Migration: 0003_workspace_bootstrap.sql
--
-- Safely provisions or returns the authenticated user's Loopi workspace.
-- Idempotent across laptop, phone, and tablet sign-ins for the same account.
-- ============================================================================

create or replace function public.ensure_default_workspace(p_name text default 'Loopi Studio')
returns table (
  workspace_id uuid,
  workspace_name text,
  role text,
  current_server_seq bigint,
  restore_epoch integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ws_id uuid;
  v_safe_name text := left(coalesce(nullif(trim(p_name), ''), 'Loopi Studio'), 120);
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- Serialize per-user workspace creation so simultaneous first sign-ins on 2 devices return 1 workspace
  perform pg_advisory_xact_lock(hashtextextended('bootstrap:' || v_uid::text, 0));

  select m.workspace_id
  into v_ws_id
  from public.workspace_members m
  where m.user_id = v_uid
  order by m.created_at asc
  limit 1;

  if v_ws_id is null then
    insert into public.workspaces (name, owner_user_id)
    values (v_safe_name, v_uid)
    returning id into v_ws_id;

    insert into public.workspace_members (workspace_id, user_id, role)
    values (v_ws_id, v_uid, 'owner');

    insert into public.workspace_restore_epochs (workspace_id, epoch, reason, restored_by)
    values (v_ws_id, 1, 'initial-bootstrap', v_uid);
  end if;

  return query
  select w.id, w.name, m.role, w.current_server_seq, w.restore_epoch
  from public.workspaces w
  join public.workspace_members m on m.workspace_id = w.id and m.user_id = v_uid
  where w.id = v_ws_id;
end;
$$;

revoke all on function public.ensure_default_workspace(text) from public, anon;
grant execute on function public.ensure_default_workspace(text) to authenticated;
