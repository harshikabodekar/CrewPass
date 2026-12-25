do $$
declare e uuid:=gen_random_uuid(); e2 uuid:=gen_random_uuid(); org uuid:=gen_random_uuid(); lead uuid:=gen_random_uuid(); coord uuid:=gen_random_uuid(); extra uuid:=gen_random_uuid(); pending uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid(); result jsonb; stage jsonb;
begin
 insert into auth.users(id) values(org),(lead),(coord),(extra),(pending),(stranger);
 insert into public.profiles(id,full_name,email) select id,'QA '||id,id||'@example.test' from auth.users where id=any(array[org,lead,coord,extra,pending,stranger]);
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains) values(e,'QA',current_date,'Hall','{any}','{}'),(e2,'Other',current_date,'Hall','{any}','{}');
 insert into public.memberships(id,event,"user",role,status,team) values
 (gen_random_uuid(),e,org,'organiser','approved','Core'),(gen_random_uuid(),e,lead,'lead','approved','Stage'),
 (gen_random_uuid(),e,coord,'coordinator','approved',' stage '),(gen_random_uuid(),e,extra,'coordinator','approved','Design'),
 (gen_random_uuid(),e,pending,'coordinator','pending','Stage'),(gen_random_uuid(),e2,stranger,'organiser','approved','Stage');
 insert into public.coordinator_team_requests(event,"user",team,reason,status) values(e,extra,'Stage','QA delegation','approved');
 insert into public.tasks(id,event,title,team,status,assignee) select gen_random_uuid(),e,'QA Task','STAGE',case when i<=1001 then 'done' else 'assigned' end,coord from generate_series(1,1205) i;
 insert into public.tasks(id,event,title,team,status,assignee) values(gen_random_uuid(),e,'Delegated','Stage','stuck',extra),(gen_random_uuid(),e,'Design task','Design','accepted',extra),(gen_random_uuid(),e2,'Other','Stage','done',stranger);
 set local role service_role;
 result:=public.team_progress_totals(e,org,array['Core','Stage','Design']);
 assert jsonb_array_length(result)=3;
 select x into stage from jsonb_array_elements(result) x where x->>'team'='Stage';
 assert stage->'counts'=jsonb_build_object('total',1206,'assigned',204,'accepted',0,'stuck',1,'done',1001),stage::text;
 assert stage->>'crew'='3';
 assert jsonb_array_length(stage->'coordinators')=2;
 assert exists(select 1 from jsonb_array_elements(stage->'coordinators') x where x->>'id'=coord::text and x->'counts'->>'total'='1205');
 result:=public.team_progress_totals(e,lead,array['Core','Stage','Design']);
 assert jsonb_array_length(result)=1 and result->0=stage;
 assert not has_function_privilege('authenticated','public.team_progress_totals(uuid,uuid,text[])','EXECUTE');
 begin perform public.team_progress_totals(e,stranger,array['Stage']);raise exception 'unexpected access';exception when raise_exception then if sqlerrm<>'Forbidden' then raise;end if;end;
 begin perform public.team_progress_totals(e,coord,array['Stage']);raise exception 'unexpected access';exception when raise_exception then if sqlerrm<>'Forbidden' then raise;end if;end;
 reset role;
end $$;

