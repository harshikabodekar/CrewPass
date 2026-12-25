begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); res jsonb; n integer;
begin
 insert into auth.users(id) values(a),(b);
 set local role service_role;
 for i in 1..12 loop res:=public.reserve_crew_api_request(a,'create');assert (res->>'allowed')::boolean;end loop;
 res:=public.reserve_crew_api_request(a,'create');assert not (res->>'allowed')::boolean;assert (res->>'retry_after_seconds')::int between 1 and 60;
 assert (public.reserve_crew_api_request(a,'gate')->>'allowed')::boolean;
 assert (public.reserve_crew_api_request(b,'create')->>'allowed')::boolean;
 assert not has_function_privilege('authenticated','public.reserve_crew_api_request(uuid,text)','execute');
 assert not has_table_privilege('authenticated','public.crew_api_rate_limits','select');
 assert not has_table_privilege('service_role','public.crew_api_rate_limits','update');
 reset role;
 update public.crew_api_rate_limits set window_start=date_trunc('minute',clock_timestamp())-interval '1 minute' where actor=a and category='create';
 set local role service_role;
 assert (public.reserve_crew_api_request(a,'create')->>'allowed')::boolean;
 reset role;
 assert (select used from public.crew_api_rate_limits where actor=a and category='create')=1;
 update public.crew_api_rate_limits set window_start=clock_timestamp()-interval '2 days' where actor=b;
 set local role service_role;
 n:=public.prune_crew_api_rate_limits();assert n=1;
 reset role;
 assert not exists(select 1 from public.crew_api_rate_limits where actor=b);
 assert exists(select 1 from public.crew_api_rate_limits where actor=a);
end $$;
rollback;
