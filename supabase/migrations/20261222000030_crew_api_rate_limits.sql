begin;
-- One bounded counter per verified account and operation category. No request data,
-- event IDs, IP addresses, tokens or provider keys are stored here.
create table public.crew_api_rate_limits(
 actor uuid not null references auth.users(id) on delete cascade,
 category text not null check(category in ('read','gate','upload','create','write')),
 window_start timestamptz not null,
 used integer not null check(used between 1 and 600),
 primary key(actor,category)
);
create index crew_api_rate_limits_expiry on public.crew_api_rate_limits(window_start);
alter table public.crew_api_rate_limits enable row level security;
revoke all on public.crew_api_rate_limits from public,anon,authenticated,service_role;
create function public.reserve_crew_api_request(p_actor uuid,p_category text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare observed timestamptz:=clock_timestamp(); bucket timestamptz; cap integer; n integer; retry integer;
begin
 cap:=case p_category when 'read' then 240 when 'gate' then 600 when 'upload' then 20 when 'create' then 12 when 'write' then 120 else null end;
 if p_actor is null or cap is null then raise exception 'Invalid quota scope';end if;
 bucket:=date_trunc('minute',observed);
 insert into public.crew_api_rate_limits as r(actor,category,window_start,used) values(p_actor,p_category,bucket,1)
 on conflict(actor,category) do update set
  used=case when r.window_start<excluded.window_start then 1 else r.used+1 end,
  window_start=greatest(r.window_start,excluded.window_start)
 where r.window_start<excluded.window_start or r.used<cap
 returning used into n;
 if n is not null then return jsonb_build_object('allowed',true,'retry_after_seconds',0);end if;
 -- Compute the delay against database time, not a client clock.
 select greatest(1,ceil(extract(epoch from(window_start+interval '1 minute'-clock_timestamp())))::integer)
 into retry from public.crew_api_rate_limits where actor=p_actor and category=p_category;
 return jsonb_build_object('allowed',false,'retry_after_seconds',greatest(1,least(60,coalesce(retry,60))));
end $$;
revoke all on function public.reserve_crew_api_request(uuid,text) from public,anon,authenticated;
grant execute on function public.reserve_crew_api_request(uuid,text) to service_role;
-- Counter rows age out via a service-only maintenance job; bounded batch avoids long locks.
create function public.prune_crew_api_rate_limits()
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 delete from public.crew_api_rate_limits r using
 (select actor,category from public.crew_api_rate_limits where window_start<clock_timestamp()-interval '1 day' order by window_start limit 5000 for update skip locked) old
 where r.actor=old.actor and r.category=old.category;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.prune_crew_api_rate_limits() from public,anon,authenticated;
grant execute on function public.prune_crew_api_rate_limits() to service_role;
commit;
