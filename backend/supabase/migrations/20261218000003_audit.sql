-- Tamper-evident, append-only audit chain written only by triggers on scans.

-- Append-only guard: blocks UPDATE / DELETE / TRUNCATE.
create or replace function public.audit_log_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;

create trigger audit_log_no_update_delete
  before update or delete on public.audit_log
  for each row execute function public.audit_log_guard();

create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.audit_log_guard();

-- Nobody but the table owner (via security definer trigger) may write.
revoke insert, update, delete, truncate on public.audit_log from anon, authenticated;

-- hash = sha256(prev_hash|scan_id|actor_id|action|created_at(UTC, microseconds))
create or replace function public.audit_scan_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text;
  v_prev text;
  v_ts timestamptz := clock_timestamp();
begin
  if tg_op = 'INSERT' then
    v_action := 'scan_confirmed';
  else
    v_action := 'photo_attached';
  end if;

  -- Serialize chain writers so prev_hash always points at the true last row.
  perform pg_advisory_xact_lock(hashtextextended('public.audit_log', 0));

  select a.hash into v_prev from public.audit_log a order by a.id desc limit 1;
  v_prev := coalesce(v_prev, 'GENESIS');

  insert into public.audit_log (scan_id, actor_id, action, created_at, prev_hash, hash)
  values (
    new.id,
    new.user_id,
    v_action,
    v_ts,
    v_prev,
    encode(
      extensions.digest(
        v_prev || '|' || new.id::text || '|' || new.user_id::text || '|' || v_action || '|' ||
        to_char(v_ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'sha256'
      ),
      'hex'
    )
  );
  return null;
end;
$$;

revoke execute on function public.audit_scan_change() from public, anon, authenticated;

create trigger scans_audit_insert
  after insert on public.scans
  for each row execute function public.audit_scan_change();

create trigger scans_audit_photo
  after update of photo_url on public.scans
  for each row
  when (old.photo_url is distinct from new.photo_url)
  execute function public.audit_scan_change();

-- Recompute the whole chain in id order.
create or replace function public.verify_audit_chain()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_checked bigint;
  v_first bigint;
begin
  if (select public.jwt_role()) <> 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with ordered as (
    select
      a.id, a.scan_id, a.actor_id, a.action, a.created_at, a.prev_hash, a.hash,
      lag(a.hash) over (order by a.id) as expected_prev
    from public.audit_log a
  ), checked as (
    select
      o.id,
      (
        o.prev_hash = coalesce(o.expected_prev, 'GENESIS')
        and o.hash = encode(
          extensions.digest(
            o.prev_hash || '|' || o.scan_id::text || '|' || o.actor_id::text || '|' || o.action || '|' ||
            to_char(o.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
            'sha256'
          ),
          'hex'
        )
      ) as ok
    from ordered o
  )
  select count(*), min(c.id) filter (where not c.ok)
    into v_checked, v_first
  from checked c;

  return jsonb_build_object(
    'valid', v_first is null,
    'checked', v_checked,
    'first_broken_id', v_first
  );
end;
$$;

revoke execute on function public.verify_audit_chain() from public, anon;
grant execute on function public.verify_audit_chain() to authenticated;
