-- Run after schema.sql and the 20261219 migrations in a disposable database.
do $$
declare
 event_a uuid:=gen_random_uuid();
 event_b uuid:=gen_random_uuid();
 gate_id uuid:=gen_random_uuid();
 lead_id uuid:=gen_random_uuid();
 outsider uuid:=gen_random_uuid();
 first_guest uuid:=gen_random_uuid();
 second_guest uuid:=gen_random_uuid();
 first_reg uuid:=gen_random_uuid();
 second_reg uuid:=gen_random_uuid();
 late_guest uuid:=gen_random_uuid();
 late_reg uuid:=gen_random_uuid();
 today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 insert into auth.users values(gate_id),(lead_id),(outsider),(first_guest),(second_guest),(late_guest);
 insert into public.profiles(id,full_name,email)
 values (gate_id,'Gate Actor','gate-test@example.test'),(lead_id,'Safety Lead','lead-test@example.test'),
 (outsider,'Unauthorised Actor','outside-test@example.test'),(first_guest,'First Weekend Guest','first-test@example.test'),
 (second_guest,'Day Two Guest','second-test@example.test'),(late_guest,'Zyz Rare Name','late-test@example.test');
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains,teams,experience)
 values (event_a,'Weekend',today-1,'Hall','{any}','{}','{}',jsonb_build_object('endDate',today::text)),
 (event_b,'Other',today,'Other Hall','{any}','{}','{}','{}');
 insert into public.memberships(id,event,"user",role,designation,team,status)
 values (gen_random_uuid(),event_a,gate_id,'gate','Entry','Entry','approved'),
 (gen_random_uuid(),event_a,lead_id,'lead','Lead','Entry','approved'),
 (gen_random_uuid(),event_b,gate_id,'gate','Entry','Entry','approved');
 insert into public.registrations(id,event,"user",method,consent_at,admitted_at,admission_days)
 values (first_reg,event_a,first_guest,'any',now(),now()-interval '1 day',null),
 (second_reg,event_a,second_guest,'any',now(),null,array[today-1]),
 (late_reg,event_a,late_guest,'any',now(),null,null);
 insert into public.registration_admissions(event,registration,admission_day) values(event_a,first_reg,today-1);
 with generated as (
  insert into auth.users(id) select gen_random_uuid() from generate_series(1,1200) returning id
 ), filler as (
  insert into public.profiles(id,full_name,email)
  select id, 'A filler '||row_number() over(),id||'@example.test' from generated returning id
 ) insert into public.registrations(id,event,"user",method,consent_at)
 select gen_random_uuid(),event_a,id,'any',now() from filler;
 assert (select count(*) from public.lookup_gate_attendees(event_a,gate_id,'FILLER'))=10;
 assert (select id from public.lookup_gate_attendees(event_a,gate_id,'rare NAME'))=late_reg;
 assert (select id from public.lookup_gate_attendees(event_a,lead_id,right(late_reg::text,6)))=late_reg;
 assert (select count(*) from public.lookup_gate_attendees(event_b,gate_id,'rare name'))=0;
 assert not (select checked_in from public.lookup_gate_attendees(event_a,gate_id,'First Weekend Guest'));
 assert public.admit_event_day(event_a,first_reg,gate_id,null)='admitted';
 assert public.admit_event_day(event_a,first_reg,gate_id,null)='duplicate';
 assert (select checked_in from public.lookup_gate_attendees(event_a,gate_id,'First Weekend Guest'));
 assert (select count(*) from public.registration_admissions where registration=first_reg)=2;
 assert public.admit_event_day(event_a,second_reg,lead_id,'Verified')='not today';
 assert public.admit_event_day(event_a,gen_random_uuid(),gate_id,null)='invalid';
 assert public.admit_event_day(event_a,late_reg,lead_id,'Verified')='override';
 assert not has_function_privilege('authenticated','public.lookup_gate_attendees(uuid,uuid,text)','EXECUTE');
 assert not has_function_privilege('anon','public.admit_event_day(uuid,uuid,uuid,text)','EXECUTE');
 begin
  perform public.lookup_gate_attendees(event_a,outsider,'First Weekend Guest');
  raise exception 'Unexpected access for an unauthorised attendee';
 exception when raise_exception then
  if sqlerrm <> 'Forbidden' then raise; end if;
 end;
end $$;
