-- Run with migration 20 in a rolled-back transaction on disposable local Supabase.
do $$
declare
 e uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
 org uuid:=gen_random_uuid(); lead_user uuid:=gen_random_uuid(); attendee uuid:=gen_random_uuid();
 rejected uuid:=gen_random_uuid(); visitor uuid:=gen_random_uuid();
 task uuid:=gen_random_uuid(); update_id uuid:=gen_random_uuid();
begin
 assert not has_table_privilege('authenticated','public.phone_push_subscriptions','SELECT');
 assert not has_function_privilege('authenticated','public.claim_phone_push()','EXECUTE');
 assert not has_function_privilege('anon','public.phone_push_subscribe(uuid,text,text,text)','EXECUTE');
 insert into auth.users(id) values(org),(lead_user),(attendee),(rejected),(visitor);
 insert into public.profiles(id,full_name,email)
  select id,'Synthetic tester',id||'@example.test' from auth.users where id=any(array[org,lead_user,attendee,rejected,visitor]);
 insert into public.events(id,name,venue,date,verification_methods,allowed_email_domains)
  values(e,'Synthetic event','Test hall','2030-12-21',array['any'],array[]::text[]),
        (other,'Separate event','Test hall','2030-12-22',array['any'],array[]::text[]);
 insert into public.memberships(id,event,"user",role,status,team) values
  (gen_random_uuid(),e,org,'organiser','approved','Core'),
  (gen_random_uuid(),e,lead_user,'lead','approved','Stage'),
  (gen_random_uuid(),e,attendee,'attendee','approved',null),
  (gen_random_uuid(),e,rejected,'attendee','rejected',null),
  (gen_random_uuid(),other,visitor,'attendee','approved',null);
 insert into public.registrations(id,event,"user",method,consent_at) values
  (gen_random_uuid(),e,attendee,'any',now()),(gen_random_uuid(),e,rejected,'any',now()),
  (gen_random_uuid(),other,visitor,'any',now());
 set local role service_role;
 assert public.phone_push_subscribe(lead_user,'https://fcm.googleapis.com/test/lead',repeat('a',87),repeat('a',22));
 assert not public.phone_push_subscribe(attendee,'https://fcm.googleapis.com/test/lead',repeat('a',87),repeat('a',22));
 assert public.phone_push_subscribe(attendee,'https://fcm.googleapis.com/test/attendee',repeat('a',87),repeat('a',22));
 assert public.phone_push_subscribe(rejected,'https://fcm.googleapis.com/test/rejected',repeat('a',87),repeat('a',22));
 assert public.phone_push_subscribe(visitor,'https://fcm.googleapis.com/test/visitor',repeat('a',87),repeat('a',22));

 insert into public.tasks(id,event,title,status,assignee) values(task,e,'Synthetic','assigned',lead_user);
 update public.tasks set assignee=lead_user where id=task;
 update public.tasks set title='Changed' where id=task;
 assert (select count(*) from public.phone_push_outbox where source=task)=1;

 insert into public.event_announcements(id,event,author,audience,title,body)
 values(update_id,e,org,'participants','Synthetic','Test');
 assert (select count(*) from public.phone_push_outbox where source=update_id)=1;
 assert exists(select 1 from public.phone_push_outbox o join public.phone_push_subscriptions s on s.id=o.subscription where o.source=update_id and s.user_id=attendee);
 insert into public.event_announcements(id,event,author,audience,target,title,body)
 values(gen_random_uuid(),e,org,'team','Stage','Synthetic team','Test');
 assert (select count(*) from public.phone_push_outbox where event=e)=3;

 update public.memberships set status='rejected' where event=e and "user"=attendee;
 assert not public.phone_push_eligible(e,update_id,'announcement',attendee);
 assert (select count(*) from public.claim_phone_push() where event=e and eligible)=2;
 assert (select count(*) from public.claim_phone_push() where event=e)=0;
 assert exists(select 1 from public.phone_push_outbox where source=task and claim is not null and attempts=1);
 delete from public.phone_push_subscriptions where user_id=lead_user;
 assert not exists(select 1 from public.phone_push_outbox where source=task);
 reset role;
end $$;
select 'phone push queue and recipient assertions passed' as result;
