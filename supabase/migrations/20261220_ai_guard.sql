begin;

-- This is an attempt-credit ceiling, not billing. One accepted call reserves two
-- attempts whether or not the provider is retried (or the call later fails).
create table if not exists public.ai_guard_mutex(
 singleton boolean primary key default true check(singleton),
 touched_at timestamptz not null default now()
);
insert into public.ai_guard_mutex(singleton) values(true) on conflict do nothing;

create table if not exists public.ai_guard_reservations(
 receipt_id bigint generated always as identity primary key,
 actor_scope text not null check (actor_scope ~ '^[a-f0-9]{64}$'),
 event_scope text check(event_scope is null or event_scope ~ '^[a-f0-9]{64}$'),
 fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
 held_at timestamptz not null
);
create index if not exists ai_guard_recent on public.ai_guard_reservations(held_at);
create index if not exists ai_guard_user_recent on public.ai_guard_reservations(actor_scope,held_at);
create index if not exists ai_guard_event_recent on public.ai_guard_reservations(event_scope,held_at);
create index if not exists ai_guard_dedup on public.ai_guard_reservations(fingerprint,held_at);

-- Safe for an internal alert worker: no prompt, output, event or user identifiers.
-- De-duplicate alerts by (usage_day, threshold). Consuming this outbox (e.g. a
-- scheduled worker posting a project health alert) is a separate deployment step.
create table if not exists public.ai_spending_alerts(
 usage_day date not null,
 threshold integer not null check(threshold in (80,100)),
 reserved_attempt_credits integer not null,
 daily_attempt_ceiling integer not null,
 created_at timestamptz not null default now(),
 primary key(usage_day,threshold)
);

alter table public.ai_guard_mutex enable row level security;
alter table public.ai_guard_reservations enable row level security;
alter table public.ai_spending_alerts enable row level security;
revoke all on public.ai_guard_mutex,public.ai_guard_reservations,public.ai_spending_alerts from public,anon,authenticated,service_role;
revoke all on sequence public.ai_guard_reservations_receipt_id_seq from public,anon,authenticated,service_role;
grant select on public.ai_spending_alerts to service_role;

-- Schedule this service-role-only RPC daily so expired rows age out even if AI is idle.
-- Pruning also runs during reservation; the project cap bounds table size even
-- without a scheduler. Retain the cross-midnight rolling-minute window.
create or replace function public.prune_ai_guard() returns void
language plpgsql security definer set search_path='' set lock_timeout='800ms'
as $$
declare
 moment timestamptz;
 day_start timestamptz;
begin
 update public.ai_guard_mutex set touched_at=clock_timestamp() where singleton;
 if not found then raise exception 'AI guard unavailable';end if;
 moment:=clock_timestamp();
 day_start:=date_trunc('day',moment at time zone 'UTC') at time zone 'UTC';
 delete from public.ai_guard_reservations where held_at<least(day_start,moment-interval '1 minute');
 delete from public.ai_spending_alerts where usage_day<(moment at time zone 'UTC')::date-29;
end $$;

-- Per actor: 5 requests / rolling minute, 60 / UTC day.
-- Per event (or shared eventless draft bucket): 30 / minute, 300 / UTC day.
-- Project-wide: 1200 / UTC day. Each request accounts for 2 attempt credits.
create or replace function public.reserve_ai_request(p_actor text,p_event text,p_fingerprint text) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='800ms'
as $$
declare
 moment timestamptz;
 day_start timestamptz;
 prev timestamptz;
 cutoff timestamptz;
 projects integer;
 actors_today integer;
 events_today integer;
 actors_minute integer;
 events_minute integer;
 oldest_actor timestamptz;
 oldest_event timestamptz;
 wait_seconds integer:=0;
begin
 if p_actor is null or p_actor !~ '^[a-f0-9]{64}$' or
    (p_event is not null and p_event !~ '^[a-f0-9]{64}$') or
    p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$'
 then raise exception 'Invalid AI reservation';end if;

 -- A transaction-scoped row lock serializes only the short budget decision,
 -- not provider work. READ COMMITTED gets a fresh snapshot after this UPDATE;
 -- snapshot serialization failures at stricter isolation fail closed.
 perform public.prune_ai_guard();
 moment:=clock_timestamp();
 day_start:=date_trunc('day',moment at time zone 'UTC') at time zone 'UTC';
 cutoff:=moment-interval '1 minute';

 select max(held_at) into prev from public.ai_guard_reservations
 where fingerprint=p_fingerprint and actor_scope=p_actor and event_scope is not distinct from p_event
 and held_at>moment-interval '20 seconds';
 if prev is not null then
  return jsonb_build_object('decision','duplicate','retry_after_seconds',greatest(1,ceil(extract(epoch from (prev+interval '20 seconds'-moment)))::integer));
 end if;

 select count(*) into projects from public.ai_guard_reservations where held_at>=day_start;
 select count(*) filter(where held_at>=day_start), count(*) filter(where held_at>cutoff), min(held_at) filter(where held_at>cutoff)
 into actors_today,actors_minute,oldest_actor from public.ai_guard_reservations
 where actor_scope=p_actor and held_at>=least(day_start,cutoff);
 select count(*) filter(where held_at>=day_start), count(*) filter(where held_at>cutoff), min(held_at) filter(where held_at>cutoff)
 into events_today,events_minute,oldest_event from public.ai_guard_reservations
 where event_scope is not distinct from p_event and held_at>=least(day_start,cutoff);

 if projects>=1200 or actors_today>=60 or events_today>=300 then
  -- Add 24 hours (not a local calendar day) because the accounting boundary is UTC.
  return jsonb_build_object('decision','limit','retry_after_seconds',greatest(1,ceil(extract(epoch from (day_start+interval '24 hours'-moment)))::integer));
 end if;
 if actors_minute>=5 then
  wait_seconds:=greatest(wait_seconds,ceil(extract(epoch from (oldest_actor+interval '1 minute'-moment)))::integer);
 end if;
 if events_minute>=30 then
  wait_seconds:=greatest(wait_seconds,ceil(extract(epoch from (oldest_event+interval '1 minute'-moment)))::integer);
 end if;
 if actors_minute>=5 or events_minute>=30 then
  return jsonb_build_object('decision','limit','retry_after_seconds',greatest(1,wait_seconds));
 end if;

 insert into public.ai_guard_reservations(actor_scope,event_scope,fingerprint,held_at) values(p_actor,p_event,p_fingerprint,moment);
 if projects+1>=960 then
  insert into public.ai_spending_alerts(usage_day,threshold,reserved_attempt_credits,daily_attempt_ceiling)
  values((moment at time zone 'UTC')::date,80,2*(projects+1),2400) on conflict do nothing;
 end if;
 if projects+1>=1200 then
  insert into public.ai_spending_alerts(usage_day,threshold,reserved_attempt_credits,daily_attempt_ceiling)
  values((moment at time zone 'UTC')::date,100,2*(projects+1),2400) on conflict do nothing;
 end if;
 return jsonb_build_object('decision','allow','retry_after_seconds',0);
end $$;

revoke execute on function public.prune_ai_guard() from public,anon,authenticated;
revoke execute on function public.reserve_ai_request(text,text,text) from public,anon,authenticated;
grant execute on function public.prune_ai_guard() to service_role;
grant execute on function public.reserve_ai_request(text,text,text) to service_role;

commit;
