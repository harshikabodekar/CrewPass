begin;
do $$
declare org uuid:=gen_random_uuid(); lead uuid:=gen_random_uuid(); coord uuid:=gen_random_uuid(); outside uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); e2 uuid:=gen_random_uuid(); x jsonb; first jsonb; after_time timestamptz; after_id uuid; safe boolean:=false; seen uuid[]:='{}';
begin
 insert into auth.users(id) values(org),(lead),(coord),(outside);
 insert into public.profiles(id,full_name,email) select id,'QA',id||'@example.test' from auth.users where id in (org,lead,coord,outside);
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains) values(e,'QA',current_date,'Hall','{any}','{}'),(e2,'Other',current_date,'Hall','{any}','{}');
 insert into public.memberships(id,event,"user",role,status) values(gen_random_uuid(),e,org,'organiser','approved'),(gen_random_uuid(),e,lead,'lead','approved'),(gen_random_uuid(),e,coord,'coordinator','approved'),(gen_random_uuid(),e2,outside,'organiser','approved');
 insert into public.expense_entries(event,submitted_by,title,team,store_name,amount_paise,receipt_path,created_at)
 select e,case when i<=1001 then lead else coord end,'Fixture',case when i<=1001 then 'Stage' else 'Design' end,'Shop',125,'fixture-private-path','2030-01-01T00:00:00Z'::timestamptz from generate_series(1,1205) i;
 insert into public.expense_entries(event,submitted_by,title,team,store_name,amount_paise) values(e2,outside,'Other','Stage','Shop',999);
 set local role service_role;
 first:=public.expense_history_page(e,org,null,null,null);
 assert first->>'totalCount'='1205' and first->>'totalPaise'='150625';
 assert jsonb_array_length(first->'entries')=51;
 assert not exists(select 1 from jsonb_array_elements(first->'entries') r where r ? 'receipt_path' or r ? 'payment_path');
 x:=public.expense_history_page(e,org,'Stage',null,null);
 assert x->>'totalCount'='1001' and x->>'totalPaise'='125125';
 x:=public.expense_history_page(e,lead,null,null,null);
 assert x->>'totalCount'='1001' and x->>'totalPaise'='125125' and x->'teams'='["Stage"]'::jsonb;
 x:=public.expense_history_page(e,coord,'Stage',null,null);
 assert x->>'totalCount'='0';
 begin perform public.expense_history_page(e,outside,null,null,null);exception when raise_exception then safe:=true;end;assert safe;
 assert not has_function_privilege('authenticated','public.expense_history_page(uuid,uuid,text,timestamptz,uuid)','EXECUTE');
 -- Walk all pages with tied timestamps, consume 50 rows each time, no skips or repeats.
 loop
  x:=public.expense_history_page(e,org,null,after_time,after_id);
  exit when jsonb_array_length(x->'entries')=0;
  for i in 0..least(49,jsonb_array_length(x->'entries')-1) loop
   after_id:=(x->'entries'->i->>'id')::uuid;after_time:=(x->'entries'->i->>'created_at')::timestamptz;
   assert not after_id=any(seen);seen:=array_append(seen,after_id);
  end loop;
  exit when jsonb_array_length(x->'entries')<=50;
 end loop;
 assert cardinality(seen)=1205;
 reset role;
end $$;
rollback;

