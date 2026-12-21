-- Run in a transaction containing migration 19 on disposable local Supabase only.
do $$
declare
 oe constant uuid := 'e19ac000-0000-4000-8000-000000000001';
 other constant uuid := 'e19ac000-0000-4000-8000-000000000002';
 a constant uuid := 'e19ac000-0000-4000-8000-000000000010';
 b constant uuid := 'e19ac000-0000-4000-8000-000000000011';
 c constant uuid := 'e19ac000-0000-4000-8000-000000000012';
 token constant text := repeat('a',64);
 second constant text := repeat('b',64);
 expired constant text := repeat('c',64);
 invitation uuid;
 next_event uuid;
 role_result jsonb;
begin
 assert not has_table_privilege('authenticated','public.organizer_invites','SELECT');
 assert not has_function_privilege('anon','public.organizer_invite_action(uuid,uuid,text,text,text,text,text,uuid)','EXECUTE');
 assert not has_function_privilege('authenticated','public.organizer_invite_action(uuid,uuid,text,text,text,text,text,uuid)','EXECUTE');
 assert has_function_privilege('service_role','public.organizer_invite_action(uuid,uuid,text,text,text,text,text,uuid)','EXECUTE');

 insert into auth.users(id) values(a),(b),(c);
 insert into public.profiles(id,full_name,email) values(a,'Synthetic owner','owner@example.test'),(c,'Synthetic lead','lead@example.test');
 insert into public.events(id,name,venue,date,verification_methods,allowed_email_domains,owner_id)
  values (oe,'Volunteer Festival','Hall','2030-10-21',array['any'],array[]::text[],a),
         (other,'Other Festival','Other Hall','2030-10-22',array['any'],array[]::text[],c);
 insert into public.memberships(id,event,"user",role,status) values
  (gen_random_uuid(),oe,a,'organiser','approved'),
  (gen_random_uuid(),other,c,'organiser','approved'),
  (gen_random_uuid(),oe,c,'lead','approved');
 set local role service_role;
 invitation := (public.organizer_invite_action(oe,a,'create','owner@example.test',null,'new@example.test',token,null)->>'id')::uuid;
 assert invitation is not null;
 assert public.organizer_invite_action(oe,a,'create','owner@example.test',null,'new@example.test',second,null)->>'error'='already_invited';
 assert public.organizer_invite_action(oe,c,'list','lead@example.test',null,null,null,null)->>'error'='owner_only';
 assert public.organizer_invite_action(oe,c,'accept','lead@example.test','Synthetic Lead',null,token,null)->>'error'='wrong_email';
 assert public.organizer_invite_action(other,b,'accept','new@example.test','New Organizer',null,token,null)->>'error'='unavailable';
 assert public.organizer_invite_action(oe,b,'check','NEW@example.test',null,null,token,null)->>'name'='Volunteer Festival';
 assert public.organizer_invite_action(oe,b,'accept','new@example.test','New Organizer',null,token,null)->>'accepted'='true';
 assert public.organizer_invite_action(oe,b,'accept','new@example.test','New Organizer',null,token,null)->>'accepted'='true';
 assert (select count(*) from public.memberships where event=oe and role='organiser' and status='approved')=2;
 assert public.organizer_invite_action(oe,b,'revoke','new@example.test',null,null,null,invitation)->>'error'='owner_only';
 role_result:=public.organizer_invite_action(oe,a,'list','owner@example.test',null,null,null,null);
 assert role_result->'items'->0->>'active'='true' and not ((role_result->'items'->0) ? 'token_hash');
 assert public.organizer_invite_action(oe,a,'revoke','owner@example.test',null,null,null,invitation)->>'ok'='true';
 assert (select status from public.memberships where event=oe and "user"=b)='rejected';
 assert public.organizer_invite_action(oe,b,'accept','new@example.test','New Organizer',null,token,null)->>'error'='unavailable';
 assert exists(select 1 from public.organizer_invites where id=invitation and created_by=a and accepted_by=b and revoked_by=a);
 perform public.organizer_invite_action(oe,a,'create','owner@example.test',null,'lead@example.test',second,null);
 assert public.organizer_invite_action(oe,c,'accept','lead@example.test','Synthetic Lead',null,second,null)->>'error'='existing_role';
 assert (select role from public.memberships where event=oe and "user"=c)='lead';
 perform public.organizer_invite_action(oe,a,'create','owner@example.test',null,'new@example.test',expired,null);
 update public.organizer_invites set expires_at=clock_timestamp()-interval '1 second' where token_hash=expired;
 assert public.organizer_invite_action(oe,b,'accept','new@example.test','New Organizer',null,expired,null)->>'error'='unavailable';
 perform public.organizer_invite_action(oe,a,'create','owner@example.test',null,'new@example.test',repeat('d',64),null);
 assert public.organizer_invite_action(oe,b,'accept','new@example.test','New Organizer',null,repeat('d',64),null)->>'accepted'='true';
 next_event:=public.clone_event_template(oe,b,'Synthetic clone','2030-11-21');
 assert (select owner_id from public.events where id=next_event)=b;
 assert not exists(select 1 from public.organizer_invites where event=next_event);
 reset role;
end $$;
select 'co-organizer access assertions passed' as result;
