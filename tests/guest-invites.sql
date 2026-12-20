-- Run after the fresh schema or after applying 20261219_guest_invites.sql.
do $$
declare
 e uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
 organiser uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 c uuid:=gen_random_uuid(); d uuid:=gen_random_uuid();
 invite uuid:=gen_random_uuid(); limited uuid:=gen_random_uuid();
 revoked uuid:=gen_random_uuid(); expired uuid:=gen_random_uuid();
 procedure text:='public.redeem_guest_invite(uuid,uuid,text,text,text)';
begin
 insert into auth.users(id) values (organiser),(a),(b),(c),(d);
 insert into profiles (id,full_name,email) values
 (organiser,'Test Organizer','org@example.test'),(a,'First Guest','a@student.example.test'),
 (b,'Second Guest','b@example.test'),(c,'Third Guest','c@example.test'),(d,'Fourth Guest','d@example.test');
 insert into events(id,name,date,venue,verification_methods,allowed_email_domains)
 values(e,'Invite Test',current_date,'Hall','{any}','{}'),(other,'Other Event',current_date,'Hall','{any}','{}');
 insert into guest_invites(id,event,created_by,title,token_hash,expires_at,max_uses,revoked_at)
 values
 (invite,e,organiser,'Faculty Group',repeat('0',64),now()+interval '2 hours',2,null),
 (limited,e,organiser,'One Guest',repeat('1',64),now()+interval '2 hours',1,null),
 (revoked,e,organiser,'Revoked',repeat('2',64),now()+interval '2 hours',1,now()),
 (expired,e,organiser,'Expired',repeat('3',64),now()-interval '2 hours',1,null);
 perform redeem_guest_invite(e,a,repeat('0',64),'any','synthetic.jpg');
 assert (select role from memberships where event=e and "user"=a)='attendee';
 assert (select guest_invite from registrations where event=e and "user"=a)=invite;
 assert (select uses from guest_invites where id=invite)=1;
 begin
  perform redeem_guest_invite(e,a,repeat('0',64),'any','duplicate.jpg');
  raise exception 'duplicate registration consumed an invite';
 exception when unique_violation then null;
 end;
 assert (select uses from guest_invites where id=invite)=1;

 insert into memberships (id,event,"user",role,status) values(gen_random_uuid(),e,b,'lead','approved');
 begin
  perform redeem_guest_invite(e,b,repeat('0',64),'any','role.jpg');
  raise exception 'lead was allowed to join as attendee';
 exception when raise_exception then
  if sqlerrm<>'Guest invite cannot change roles' then raise; end if;
 end;
 assert (select role from memberships where event=e and "user"=b)='lead';
 assert (select uses from guest_invites where id=invite)=1;

 begin
  perform redeem_guest_invite(other,c,repeat('0',64),'any','wrong-event.jpg');
  raise exception 'wrong-event invite accepted';
 exception when raise_exception then
  if sqlerrm<>'Guest invite is unavailable' then raise; end if;
 end;

 perform redeem_guest_invite(e,c,repeat('1',64),'any','limit.jpg');
 for idx in 1..3 loop
  begin
   perform redeem_guest_invite(e,d,repeat(idx::text,64),'any','blocked.jpg');
   raise exception 'full, revoked, or expired invite accepted';
  exception when raise_exception then
   if sqlerrm<>'Guest invite is unavailable' then raise; end if;
  end;
 end loop;
 update events set experience='{"pricing":{"mode":"mixed","studentDomains":["student.example.test"]}}'::jsonb where id=e;
 begin
  perform redeem_guest_invite(e,d,repeat('0',64),'any','payment-bypass.jpg');
  raise exception 'mixed pricing bypassed';
 exception when raise_exception then
  if sqlerrm<>'Paid registration is not available' then raise; end if;
 end;
 assert (select uses from guest_invites where id=invite)=1;
 assert not exists(select 1 from memberships where event=e and "user"=d);
 assert not exists(select 1 from registrations where event=e and "user"=d);
 assert not has_function_privilege('authenticated',procedure,'EXECUTE');
 assert has_function_privilege('service_role',procedure,'EXECUTE');
end $$;