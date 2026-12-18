-- Push bonus (PDF): overdue detection + sending runs inside Supabase.
-- pg_cron calls notify_overdue() every 5 minutes; pg_net posts to the Expo push API.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function public.notify_overdue(p_tz text default 'Africa/Cairo')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone p_tz)::date;
  v_now time := (now() at time zone p_tz)::time;
  v_dow int := extract(dow from (now() at time zone p_tz)::date)::int; -- 0 = Sunday
  v_sent int := 0;
  v_messages jsonb;
begin
  -- Claim today's overdue schedules that have a push token and were not notified yet.
  with overdue as (
    select s.id as schedule_id, r.name as room_name, p.expo_push_token as token, s.window_end
    from public.cleaning_schedules s
    join public.rooms r on r.id = s.room_id and r.is_active
    join public.profiles p on p.id = s.assigned_to
    where s.is_active
      and p.expo_push_token is not null
      and v_now > s.window_end
      and (
        s.frequency = 'daily'
        or (s.frequency = 'weekdays' and v_dow between 0 and 4)
        or (s.frequency = 'weekends' and v_dow in (5, 6))
      )
      and not exists (
        select 1 from public.scans sc
        where sc.room_id = s.room_id
          and (sc.scanned_at at time zone p_tz) >= (v_today + s.window_start)
          and (sc.scanned_at at time zone p_tz) <= (v_today + s.window_end)
      )
      and not exists (
        select 1 from public.overdue_notifications n
        where n.schedule_id = s.id and n.date = v_today
      )
  ), claimed as (
    insert into public.overdue_notifications (schedule_id, date)
    select o.schedule_id, v_today from overdue o
    on conflict do nothing
    returning schedule_id
  )
  select
    jsonb_agg(jsonb_build_object(
      'to', o.token,
      'title', 'Cleaning overdue',
      'body', o.room_name || ' was due by ' || to_char(o.window_end, 'HH24:MI'),
      'data', jsonb_build_object('schedule_id', o.schedule_id)
    )),
    count(*)
  into v_messages, v_sent
  from overdue o
  join claimed c on c.schedule_id = o.schedule_id;

  if v_messages is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_messages,
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
    );
  end if;

  return coalesce(v_sent, 0);
end;
$$;

revoke execute on function public.notify_overdue(text) from public, anon, authenticated;

-- Re-runnable: cron.schedule with an existing job name updates that job.
select cron.schedule('notify-overdue', '*/5 * * * *', $job$select public.notify_overdue()$job$);
