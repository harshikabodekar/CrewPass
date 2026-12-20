-- Disposable PostgreSQL only. Explicitly arm in that connection:
-- select set_config('crewpass.disposable_ai_guard_test','yes',false);
begin;
do $$
begin
 if current_setting('crewpass.disposable_ai_guard_test',true) is distinct from 'yes'
 then raise exception 'Refusing to run AI guard QA outside a marked disposable database';end if;
end $$;

-- Privilege boundaries: only the server can reserve and no app role sees ledger rows.
do $$
begin
 assert has_function_privilege('service_role','public.reserve_ai_request(text,text,text)','EXECUTE');
 assert not has_function_privilege('authenticated','public.reserve_ai_request(text,text,text)','EXECUTE');
 assert not has_function_privilege('anon','public.reserve_ai_request(text,text,text)','EXECUTE');
 assert not has_function_privilege('authenticated','public.prune_ai_guard()','EXECUTE');
 assert not has_table_privilege('service_role','public.ai_guard_reservations','SELECT');
 assert not has_table_privilege('authenticated','public.ai_spending_alerts','SELECT');
 assert has_table_privilege('service_role','public.ai_spending_alerts','SELECT');
 assert not has_table_privilege('service_role','public.ai_spending_alerts','INSERT');
end $$;

set local role service_role;
do $$
declare
 receipt jsonb;
begin
 receipt:=public.reserve_ai_request(repeat('a',64),null,repeat('b',64));
 assert receipt->>'decision'='allow';
 receipt:=public.reserve_ai_request(repeat('a',64),null,repeat('b',64));
 assert receipt->>'decision'='duplicate' and (receipt->>'retry_after_seconds')::int between 1 and 20;
 -- A different actor or authorized event does not observe this actor's dedup.
 assert (public.reserve_ai_request(repeat('c',64),null,repeat('b',64)))->>'decision'='allow';
 assert (public.reserve_ai_request(repeat('a',64),repeat('d',64),repeat('b',64)))->>'decision'='allow';
end $$;
reset role;

do $$
declare
 n integer;
 verdict jsonb;
begin
 -- Cross-event per-user limit, including the eventless draft bucket.
 for n in 1..3 loop
  assert public.reserve_ai_request(repeat('a',64),repeat(n::text,64),repeat(n::text,64))->>'decision'='allow';
 end loop;
 verdict:=public.reserve_ai_request(repeat('a',64),null,repeat('e',64));
 assert verdict->>'decision'='limit' and (verdict->>'retry_after_seconds')::int between 1 and 60;

 -- The shared draft bucket protects all accounts against excessive combined demand.
 delete from public.ai_guard_reservations;
 for n in 1..30 loop
  assert public.reserve_ai_request(md5(n::text)||md5(n::text),null,md5(n::text)||md5(n::text))->>'decision'='allow';
 end loop;
 assert public.reserve_ai_request(repeat('a',64),null,repeat('f',64))->>'decision'='limit';
 assert public.reserve_ai_request(repeat('a',64),repeat('e',64),repeat('f',64))->>'decision'='allow';

 -- Expired records prune; exact input can reserve again after the short retry window.
 delete from public.ai_guard_reservations;
 insert into public.ai_guard_reservations(actor_scope,event_scope,fingerprint,held_at)
 values(repeat('a',64),null,repeat('b',64),clock_timestamp()-interval '2 days'),
       (repeat('a',64),null,repeat('c',64),clock_timestamp()-interval '21 seconds');
 assert public.reserve_ai_request(repeat('a',64),null,repeat('c',64))->>'decision'='allow';
 assert not exists(select 1 from public.ai_guard_reservations where fingerprint=repeat('b',64));
end $$;

do $$
declare
 stamp timestamptz:=clock_timestamp();
 retry_at timestamptz:=(date_trunc('day',stamp at time zone 'UTC') at time zone 'UTC')+interval '24 hours';
 verdict jsonb;
begin
 delete from public.ai_guard_reservations;
 insert into public.ai_guard_reservations(actor_scope,event_scope,fingerprint,held_at)
 select repeat('a',64),md5(n::text)||md5(n::text),md5(n::text)||md5(n::text),stamp from generate_series(1,60) n;
 verdict:=public.reserve_ai_request(repeat('a',64),null,repeat('b',64));
 assert verdict->>'decision'='limit';
 assert abs((verdict->>'retry_after_seconds')::int-ceil(extract(epoch from retry_at-clock_timestamp())))<=2;
 assert public.reserve_ai_request(repeat('c',64),null,repeat('b',64))->>'decision'='allow';

 delete from public.ai_guard_reservations;
 insert into public.ai_guard_reservations(actor_scope,event_scope,fingerprint,held_at)
 select md5(n::text)||md5(n::text),repeat('a',64),md5(n::text)||md5(n::text),stamp from generate_series(1,300) n;
 verdict:=public.reserve_ai_request(repeat('b',64),repeat('a',64),repeat('c',64));
 assert verdict->>'decision'='limit';
 assert abs((verdict->>'retry_after_seconds')::int-ceil(extract(epoch from retry_at-clock_timestamp())))<=2;
 assert public.reserve_ai_request(repeat('b',64),repeat('d',64),repeat('c',64))->>'decision'='allow';
end $$;

do $$
declare
 day date:=(clock_timestamp() at time zone 'UTC')::date;
 stamp timestamptz:=clock_timestamp();
 verdict jsonb;
begin
 delete from public.ai_guard_reservations;
 -- Use distinct dummy actors and non-draft buckets to test the global ceiling
 -- without keeping dispatch loops or real provider requests in the test.
 insert into public.ai_guard_reservations(actor_scope,event_scope,fingerprint,held_at)
 select md5(n::text)||md5(n::text),md5((n+10000)::text)||md5((n+10000)::text),md5(n::text)||md5(n::text),stamp
 from generate_series(1,959) n;
 assert public.reserve_ai_request(repeat('a',64),null,repeat('b',64))->>'decision'='allow';
 assert (select reserved_attempt_credits from public.ai_spending_alerts where usage_day=day and threshold=80)=1920;
 assert public.reserve_ai_request(repeat('a',64),null,repeat('c',64))->>'decision'='allow';
 assert (select count(*) from public.ai_spending_alerts where usage_day=day and threshold=80)=1;
 insert into public.ai_guard_reservations(actor_scope,event_scope,fingerprint,held_at)
 select md5(n::text)||md5(n::text),md5((n+10000)::text)||md5((n+10000)::text),md5(n::text)||md5(n::text),stamp
 from generate_series(962,1199) n;
 assert public.reserve_ai_request(repeat('a',64),null,repeat('d',64))->>'decision'='allow';
 assert (select reserved_attempt_credits from public.ai_spending_alerts where usage_day=day and threshold=100)=2400;
 verdict:=public.reserve_ai_request(repeat('f',64),null,repeat('e',64));
 assert verdict->>'decision'='limit' and (verdict->>'retry_after_seconds')::integer between 1 and 86400;
 assert (select count(*) from public.ai_guard_reservations)=1200;
end $$;

rollback;
