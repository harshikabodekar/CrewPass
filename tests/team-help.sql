-- Apply migrations 20 and 21 inside the same disposable local transaction before this test.
do $$
declare
 e uuid:=gen_random_uuid(); t uuid:=gen_random_uuid();
 requester uuid:=gen_random_uuid(); teammate1 uuid:=gen_random_uuid(); teammate2 uuid:=gen_random_uuid();
 outsider uuid:=gen_random_uuid(); pending uuid:=gen_random_uuid(); guest uuid:=gen_random_uuid(); revision timestamptz;
begin
 assert not has_function_privilege('authenticated','public.respond_to_team_help(uuid,uuid,uuid,timestamptz,text)','EXECUTE');
 insert into auth.users(id) values(requester),(teammate1),(teammate2),(outsider),(pending),(guest);
 insert into public.profiles(id,full_name,email)
  select id,'Synthetic tester',id||'@example.test' from auth.users
  where id=any(array[requester,teammate1,teammate2,outsider,pending,guest]);
 insert into public.events(id,name,venue,date,verification_methods,allowed_email_domains)
  values(e,'Synthetic event','Test hall','2030-12-21',array['any'],array[]::text[]);
 insert into public.memberships(id,event,"user",role,status,team) values
  (gen_random_uuid(),e,requester,'coordinator','approved','Stage'),
  (gen_random_uuid(),e,teammate1,'lead','approved','stage'),
  (gen_random_uuid(),e,teammate2,'coordinator','approved','Other'),
  (gen_random_uuid(),e,outsider,'coordinator','approved','Other'),
  (gen_random_uuid(),e,pending,'coordinator','pending','Stage'),
  (gen_random_uuid(),e,guest,'attendee','approved','Stage');
 insert into public.coordinator_team_requests(id,event,"user",team,reason,status)
  values(gen_random_uuid(),e,teammate2,'Stage','Synthetic helper','approved');
 set local role service_role;
 assert public.phone_push_subscribe(requester,'https://fcm.googleapis.com/test/help-requester',repeat('a',87),repeat('a',22));
 assert public.phone_push_subscribe(teammate1,'https://fcm.googleapis.com/test/help-stage-lead',repeat('a',87),repeat('a',22));
 assert public.phone_push_subscribe(teammate2,'https://fcm.googleapis.com/test/help-extra',repeat('a',87),repeat('a',22));
 assert public.phone_push_subscribe(outsider,'https://fcm.googleapis.com/test/help-other',repeat('a',87),repeat('a',22));
 assert public.phone_push_subscribe(pending,'https://fcm.googleapis.com/test/help-pending',repeat('a',87),repeat('a',22));
 assert public.phone_push_subscribe(guest,'https://fcm.googleapis.com/test/help-guest',repeat('a',87),repeat('a',22));
 insert into public.tasks(id,event,title,status,team,assignee) values(t,e,'Synthetic task','assigned','Stage',requester);
 update public.tasks set status='stuck' where id=t;
 select help_requested_at into revision from public.tasks where id=t;
 assert revision is not null;
 assert (select count(*) from public.phone_push_outbox where source=t and kind='help')=2;
 assert jsonb_array_length(public.team_help_items(e,outsider,t))=0;
 assert jsonb_array_length(public.team_help_items(e,pending,t))=0;
 assert jsonb_array_length(public.team_help_items(e,guest,t))=0;
 assert jsonb_array_length(public.team_help_items(e,teammate2,t))=1;
 assert public.respond_to_team_help(e,requester,t,revision,'claim')='unavailable';
 assert public.respond_to_team_help(e,outsider,t,revision,'claim')='unavailable';
 assert public.respond_to_team_help(e,teammate1,t,revision-interval '1 second','claim')='unavailable';
 assert public.respond_to_team_help(e,teammate1,t,revision,'claim')='claimed';
 assert public.respond_to_team_help(e,teammate1,t,revision,'claim')='claimed';
 assert public.respond_to_team_help(e,teammate2,t,revision,'claim')='already_claimed';
 assert (select helper_id=teammate1 and assignee=requester from public.tasks where id=t);
 assert (select count(*) from public.phone_push_outbox where source=t and kind='help')=0;
 assert (select count(*) from public.phone_push_outbox where source=t and kind='help_claimed')=2;
 assert public.team_help_items(e,teammate2,t)->0->>'helper'='Synthetic tester';
 assert public.respond_to_team_help(e,teammate2,t,revision,'release')='unavailable';
 assert public.respond_to_team_help(e,teammate1,t,revision,'release')='released';
 assert public.respond_to_team_help(e,teammate2,t,revision,'claim')='claimed';
 update public.tasks set status='done' where id=t;
 assert jsonb_array_length(public.team_help_items(e,teammate1,t))=0;
 assert not exists(select 1 from public.phone_push_outbox where source=t and kind like 'help%');
 assert public.respond_to_team_help(e,teammate1,t,revision,'claim')='unavailable';
 reset role;
end $$;
select 'team help audience, claim, replay and release assertions passed' as result;
