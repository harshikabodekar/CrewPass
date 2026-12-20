-- Disposable PostgreSQL only. Explicitly arm this connection:
-- select set_config('crewpass.disposable_state_test','yes',false);
begin;
do $$
begin
 if current_setting('crewpass.disposable_state_test',true) is distinct from 'yes'
 then raise exception 'Refusing to run state tests outside a marked disposable database';end if;
end $$;
do $$
declare
 e uuid:=gen_random_uuid();
 other uuid:=gen_random_uuid();
 actor uuid:=gen_random_uuid();
 j integer;
 page_t uuid[];
 page_m uuid[];
 all_t uuid[]:='{}';
 all_m uuid[]:='{}';
 after_t uuid;
 before_m uuid;
 at_m timestamptz;
 newest_micro timestamptz:='2030-02-01 00:00:00.123457+00';
 old_micro timestamptz:='2030-02-01 00:00:00.123456+00';
 counts jsonb;
begin
 assert has_function_privilege('service_role','public.state_tasks_page(uuid,uuid)','EXECUTE');
 assert not has_function_privilege('authenticated','public.state_tasks_page(uuid,uuid)','EXECUTE');
 assert not has_function_privilege('anon','public.state_messages_page(uuid,timestamptz,uuid)','EXECUTE');
 assert not has_function_privilege('authenticated','public.state_task_counts(uuid,uuid)','EXECUTE');

 insert into auth.users(id) values(actor);
 insert into public.profiles(id,full_name,email) values(actor,'Fixture worker','fixture@example.test');
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains)
 values(e,'Fixture page event',current_date,'Room','{any}','{}'),(other,'Another demo event',current_date,'Room','{any}','{}');
 insert into public.tasks(id,event,team,title,assignee,status)
 select ('80000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,e,'Entry','Fixture task',
 case when i%2=0 then actor else null end,case when i%3=0 then 'done' else 'assigned' end
 from generate_series(1,1205) i;
 insert into public.tasks(id,event,team,title,status)
 values(gen_random_uuid(),other,'Entry','Different event','stuck');
 insert into public.messages(id,event,task,author,body,created_at,request_id)
 select ('90000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,e,'80000000-0000-0000-0000-000000000001',actor,
 'Fixture note',case when i<=107 then newest_micro when i=108 then old_micro else null end,gen_random_uuid()
 from generate_series(1,110) i;
 insert into public.messages(id,event,task,author,body,created_at)
 values(gen_random_uuid(),other,null,actor,'Other event note',newest_micro);

 -- SQL returns 101 max (the backend returns 100 and reserves one lookahead).
 for j in 1..13 loop
  assert (select count(*) from public.state_tasks_page(e,after_t))<=101;
  select array_agg(id order by id) into page_t from (select * from public.state_tasks_page(e,after_t) limit 100) t;
  assert page_t is not null;
  after_t:=page_t[cardinality(page_t)];
  all_t:=all_t||page_t;
 end loop;
 assert cardinality(all_t)=1205 and (select count(distinct x) from unnest(all_t) x)=1205;
 assert (select count(*) from public.state_tasks_page(e,after_t))=0;
 counts:=public.state_task_counts(e,actor);
 assert counts=jsonb_build_object('total',1205,'done',401,'mine',602);
 assert public.state_task_counts(other,actor)=jsonb_build_object('total',1,'done',0,'mine',0);

 assert (select count(*) from public.state_messages_page(e,null,null))=101;
 select array_agg(id order by coalesce(created_at,'-infinity') desc,id desc) into page_m
 from (select * from public.state_messages_page(e,null,null) limit 100) m;
 assert page_m[1]='90000000-0000-0000-0000-000000000107'::uuid;
 assert page_m[100]='90000000-0000-0000-0000-000000000008'::uuid;
 before_m:=page_m[100];at_m:=newest_micro;all_m:=all_m||page_m;
 select array_agg(id order by coalesce(created_at,'-infinity') desc,id desc) into page_m
 from public.state_messages_page(e,at_m,before_m);
 assert page_m[1]='90000000-0000-0000-0000-000000000007'::uuid;
 assert page_m[8]='90000000-0000-0000-0000-000000000108'::uuid;
 assert page_m[9]='90000000-0000-0000-0000-000000000110'::uuid;
 assert page_m[10]='90000000-0000-0000-0000-000000000109'::uuid;
 all_m:=all_m||page_m;
 assert cardinality(all_m)=110 and (select count(distinct x) from unnest(all_m) x)=110;
 assert (select count(*) from public.state_messages_page(e,null,page_m[10]))=0;
 assert (select count(*) from public.state_messages_page(other,null,null))=1;
 assert not exists(select 1 from public.state_messages_page(e,null,null) m where to_jsonb(m)?'request_id');
end $$;
rollback;
