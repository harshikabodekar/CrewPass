begin;
-- Test RLS with a session-bound actor in isolated PostgreSQL; no live grants.
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant select on public.tasks,public.messages to authenticated;
do $$
declare e uuid:=gen_random_uuid(); e2 uuid:=gen_random_uuid(); org uuid:=gen_random_uuid(); lead uuid:=gen_random_uuid(); coord uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); pending uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); stage_task uuid:=gen_random_uuid(); design_task uuid:=gen_random_uuid(); core_task uuid:=gen_random_uuid(); assigned_task uuid:=gen_random_uuid(); res jsonb; blocked boolean:=false;
begin
 insert into auth.users(id) values(org),(lead),(coord),(other),(pending),(outsider);
 insert into public.profiles(id,full_name,email) select id,'QA',id||'@example.test' from auth.users where id in(org,lead,coord,other,pending,outsider);
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains) values(e,'QA',current_date,'Hall','{any}','{}'),(e2,'Other',current_date,'Hall','{any}','{}');
 insert into public.memberships(id,event,"user",role,status,team) values
 (gen_random_uuid(),e,org,'organiser','approved','Core'),(gen_random_uuid(),e,lead,'lead','approved','Stage'),
 (gen_random_uuid(),e,coord,'coordinator','approved','Design'),(gen_random_uuid(),e,other,'coordinator','approved','Core'),
 (gen_random_uuid(),e,pending,'coordinator','pending','Stage'),(gen_random_uuid(),e2,outsider,'organiser','approved','Stage');
 insert into public.coordinator_team_requests(event,"user",team,reason,status) values(e,coord,'Stage','QA','approved');
 insert into public.tasks(id,event,team,title,assignee,status) values(stage_task,e,'Stage','Stage secret',lead,'done'),(design_task,e,'Design','Design secret',coord,'assigned'),(core_task,e,'Core','Core secret',other,'stuck'),(assigned_task,e,'Core','Assigned to lead',lead,'assigned');
 insert into public.messages(id,event,task,author,body) values(gen_random_uuid(),e,stage_task,lead,'Stage note'),(gen_random_uuid(),e,design_task,coord,'Design note'),(gen_random_uuid(),e,core_task,other,'Core note');
 set local role service_role;
 assert (select count(*) from public.scoped_state_tasks_page(e,org,null))=4;
 assert (select count(*) from public.scoped_state_tasks_page(e,lead,null))=2;
 assert (select count(*) from public.scoped_state_tasks_page(e,coord,null))=2;
 assert (select count(*) from public.scoped_state_tasks_page(e,pending,null))=0;
 assert (select count(*) from public.scoped_state_tasks_page(e,outsider,null))=0;
 assert (select count(*) from public.scoped_state_messages_page(e,lead,null,null))=1;
 assert (select count(*) from public.scoped_state_messages_page(e,coord,null,null))=2;
 assert (select count(*) from public.scoped_crew_memberships(e,lead))=2;
 assert (select count(*) from public.scoped_crew_memberships(e,org))=5;
 res:=public.crew_event_summary(e,lead);assert res->>'visible'='2';assert jsonb_array_length(res->'teams')=3;
 assert not (res::text like '%secret%');assert not (res::text like '%note%');
 begin perform public.save_task_comment_retryable(e,core_task,lead,'Not allowed',gen_random_uuid());exception when raise_exception then blocked:=true;end;assert blocked;
 assert public.save_task_comment_retryable(e,stage_task,lead,'Allowed',gen_random_uuid())->>'status'='ok';
 assert not has_function_privilege('authenticated','public.scoped_state_tasks_page(uuid,uuid,uuid)','execute');
 reset role;
 perform set_config('request.jwt.claim.sub',lead::text,true);
 set local role authenticated;
 assert (select count(*) from public.tasks where event=e)=2;
 assert not exists(select 1 from public.tasks where id=core_task);
 assert not exists(select 1 from public.messages where task=core_task or task=design_task);
 reset role;
end $$;
rollback;

