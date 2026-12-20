-- For a disposable database only; arm the connection first:
-- select set_config('crewpass.disposable_retry_test','yes',false);
begin;
do $$
begin
 if current_setting('crewpass.disposable_retry_test',true) is distinct from 'yes'
 then raise exception 'Refusing to run retry tests outside a marked disposable database';end if;
end $$;

do $$
declare
 event_a uuid:=gen_random_uuid();
 event_b uuid:=gen_random_uuid();
 event_c uuid:=gen_random_uuid();
 scanner uuid:=gen_random_uuid();
 scanner_2 uuid:=gen_random_uuid();
 lead uuid:=gen_random_uuid();
 guest uuid:=gen_random_uuid();
 guest_2 uuid:=gen_random_uuid();
 single_pass uuid:=gen_random_uuid();
 second_pass uuid:=gen_random_uuid();
 multi_pass uuid:=gen_random_uuid();
 task_a uuid:=gen_random_uuid();
 task_b uuid:=gen_random_uuid();
 a uuid:=gen_random_uuid();
 b uuid:=gen_random_uuid();
 c uuid:=gen_random_uuid();
 m uuid:=gen_random_uuid();
 n uuid:=gen_random_uuid();
 d uuid:=gen_random_uuid();
 ist date:=(now() at time zone 'Asia/Kolkata')::date;
 receipt jsonb;
 other jsonb;
begin
 assert has_function_privilege('service_role','public.record_gate_attempt(uuid,uuid,uuid,text,uuid,text,text,boolean)','EXECUTE');
 assert not has_function_privilege('authenticated','public.record_gate_attempt(uuid,uuid,uuid,text,uuid,text,text,boolean)','EXECUTE');
 assert not has_function_privilege('anon','public.record_gate_attempt(uuid,uuid,uuid,text,uuid,text,text,boolean)','EXECUTE');
 assert not has_table_privilege('authenticated','public.gate_attempts','SELECT');
 assert not has_table_privilege('service_role','public.gate_attempts','INSERT');
 assert has_function_privilege('service_role','public.save_task_comment_retryable(uuid,uuid,uuid,text,uuid)','EXECUTE');
 assert not has_function_privilege('authenticated','public.save_task_comment_retryable(uuid,uuid,uuid,text,uuid)','EXECUTE');

 insert into auth.users(id) values (scanner),(scanner_2),(lead),(guest),(guest_2);
 insert into public.profiles(id,full_name,email) select id,'Synthetic person','fixture@example.test'
 from auth.users where id in (scanner,scanner_2,lead,guest,guest_2);
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains,experience)
 values(event_a,'Retry single',ist,'Hall','{any}','{}','{}'),
       (event_b,'Retry multi',ist,'Hall','{any}','{}',jsonb_build_object('endDate',ist+1)),
       (event_c,'Retry isolated',ist,'Hall','{any}','{}','{}');
 insert into public.memberships(id,event,"user",role,team,status)
 values(gen_random_uuid(),event_a,scanner,'gate','Entry','approved'),
       (gen_random_uuid(),event_a,scanner_2,'gate','Entry','approved'),
       (gen_random_uuid(),event_a,lead,'lead','Entry','approved'),
       (gen_random_uuid(),event_b,scanner,'gate','Entry','approved'),
       (gen_random_uuid(),event_c,scanner,'gate','Entry','approved');
 insert into public.registrations(id,event,"user",method,consent_at)
 values(single_pass,event_a,guest,'any',now()),(second_pass,event_a,guest_2,'any',now()),(multi_pass,event_b,guest,'any',now());
 insert into public.tasks(id,event,team,title,status)
 values(task_a,event_a,'Entry','First task','assigned'),(task_b,event_a,'Entry','Second task','assigned');
 insert into public.messages(id,event,task,author,body) values(gen_random_uuid(),event_a,task_a,scanner,'History before migration');

 -- SQL wrapper calls the unchanged single-day scan function once. A successful
 -- request lost in transit replays even if the caller now considers the QR expired.
 receipt:=public.record_gate_attempt(event_a,scanner,a,repeat('a',64),single_pass,null,null,false);
 assert receipt->>'result'='admitted' and receipt->>'registration'=single_pass::text;
 other:=public.record_gate_attempt(event_a,scanner,a,repeat('a',64),null,'expired',null,true);
 assert receipt=other;
 assert (select count(*) from public.entry_logs where event=event_a)=1;
 assert public.record_gate_attempt(event_a,scanner,a,repeat('e',64),single_pass,null,null,false)->>'status'='conflict';
 assert (select count(*) from public.entry_logs where event=event_a)=1;

 -- A fresh tap/device/actor has its own attempt, so normal duplicate semantics remain.
 assert public.record_gate_attempt(event_a,scanner,b,repeat('a',64),single_pass,null,null,false)->>'result'='duplicate';
 assert public.record_gate_attempt(event_a,scanner_2,a,repeat('a',64),single_pass,null,null,false)->>'result'='duplicate';
 assert public.record_gate_attempt(event_c,scanner,a,repeat('a',64),null,'wrong event',null,false)->>'result'='wrong event';
 assert (select count(*) from public.entry_logs where event=event_a)=3;
 assert (select count(*) from public.entry_logs where event=event_c)=1;

 -- Invalid scans record only a decision and no registration, reason, or supplied scan.
 receipt:=public.record_gate_attempt(event_a,scanner,c,repeat('b',64),null,'invalid',null,false);
 assert receipt->>'result'='invalid' and receipt->>'registration' is null;
 assert receipt=public.record_gate_attempt(event_a,scanner,c,repeat('b',64),null,'wrong event',null,false);
 assert (select count(*) from public.entry_logs where event=event_a and result='invalid' and registration is null and reason is null)=1;

 -- Override keeps the operator's reason in the existing audit row; retries do not add a second row.
 receipt:=public.record_gate_attempt(event_a,lead,d,repeat('c',64),second_pass,null,'Confirmed by team lead',false);
 assert receipt->>'result'='override';
 assert receipt=public.record_gate_attempt(event_a,lead,d,repeat('c',64),second_pass,null,'Confirmed by team lead',false);
 assert public.record_gate_attempt(event_a,lead,d,repeat('d',64),second_pass,null,'Changed reason',false)->>'status'='conflict';
 assert (select count(*) from public.entry_logs where event=event_a and result='override' and reason='Confirmed by team lead')=1;

 -- Verify original multi-day admission constraints and confirm an old receipt
 -- stays stable after event-day rules change.
 receipt:=public.record_gate_attempt(event_b,scanner,m,repeat('f',64),multi_pass,null,null,true);
 assert receipt->>'result'='admitted';
 assert public.record_gate_attempt(event_b,scanner,n,repeat('f',64),multi_pass,null,null,true)->>'result'='duplicate';
 update public.events set date=ist-2,experience=jsonb_build_object('endDate',ist-1) where id=event_b;
 assert receipt=public.record_gate_attempt(event_b,scanner,m,repeat('f',64),null,'expired',null,true);
 assert (select count(*) from public.registration_admissions where event=event_b)=1;
 assert (select count(*) from public.entry_logs where event=event_b)=2;

 receipt:=public.save_task_comment_retryable(event_a,task_a,scanner,'Fictional update',a);
 assert receipt->>'status'='ok';
 assert receipt=public.save_task_comment_retryable(event_a,task_a,scanner,'Fictional update',a);
 assert public.save_task_comment_retryable(event_a,task_a,scanner,'Different content',a)->>'status'='conflict';
 assert public.save_task_comment_retryable(event_a,task_b,scanner,'Fictional update',a)->>'status'='conflict';
 other:=public.save_task_comment_retryable(event_a,task_a,scanner,'Fictional update',b);
 assert receipt->>'id'<>other->>'id';
 assert (select count(*) from public.messages where event=event_a and author=scanner)=3;
 assert (select count(*) from public.messages where event=event_a and request_id is null)=1;
 assert (public.save_task_comment_retryable(event_a,task_a,scanner_2,'Fictional update',a)->>'status')='ok';

 -- Membership is still checked on a replay, not merely at first success.
 update public.memberships set status='rejected' where event=event_a and "user"=scanner;
 begin
  perform public.record_gate_attempt(event_a,scanner,a,repeat('a',64),single_pass,null,null,false);
  raise exception 'unexpected replay after membership revoked';
 exception when raise_exception then
  assert sqlerrm='Forbidden';
 end;
 begin
  perform public.save_task_comment_retryable(event_a,task_a,scanner,'Fictional update',a);
  raise exception 'unexpected replay after membership revoked';
 exception when raise_exception then
  assert sqlerrm='Forbidden';
 end;
end $$;
rollback;
