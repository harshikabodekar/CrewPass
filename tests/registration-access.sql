do $$
declare
  e uuid:=gen_random_uuid();
  owner_id uuid:=gen_random_uuid();
  a uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid();
  inviter public.guest_invites%rowtype;
begin
 insert into auth.users values(owner_id),(a),(b);
 insert into public.profiles(id,full_name,email) values(owner_id,'Test Owner','o@college.test'),(a,'Test Guest A','a@outside.test'),(b,'Test Guest B','b@college.test');
 insert into public.events(id,name,venue,date,verification_methods,allowed_email_domains,experience) values(e,'Test access','Hall',current_date+1,'{any}','{}','{"accessMode":"invite","published":true}');
 begin
  insert into public.registrations(id,event,"user",consent_at) values(gen_random_uuid(),e,a,now());
  raise exception 'Missing invite accepted' using errcode='XX000';
 exception when raise_exception then null;
 end;
 insert into public.guest_invites(id,event,created_by,title,token_hash,expires_at,max_uses) values(gen_random_uuid(),e,owner_id,'Faculty test',repeat('a',64),now()+interval '1 hour',1) returning * into inviter;
 perform public.redeem_guest_invite(e,a,inviter.token_hash,'any','test-photo');
 assert (select guest_invite from public.registrations where event=e and "user"=a)=inviter.id;
 update public.events set experience='{"accessMode":"domains"}',verification_methods='{college}',allowed_email_domains='{other.test}' where id=e;
 begin
  insert into public.registrations(id,event,"user",consent_at) values(gen_random_uuid(),e,b,now());
  raise exception 'Nonmatching domain accepted' using errcode='XX000';
 exception when raise_exception then null;
 end;
 update public.events set allowed_email_domains='{college.test}' where id=e;
 insert into public.registrations(id,event,"user",consent_at) values(gen_random_uuid(),e,b,now());
 assert (select count(*) from public.registrations where event=e)=2;
end $$;

-- Stale appearance metadata cannot override a configured domain restriction.
do $$
declare e uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
begin
 insert into auth.users(id) values(a),(b);
 insert into public.profiles(id,full_name,email) values(a,'Unapproved','a@outside.test'),(b,'Approved','b@college.test');
 insert into public.events(id,name,venue,date,verification_methods,allowed_email_domains,experience)
 values(e,'Policy conflict','Hall',current_date+1,'{college}','{college.test}','{"accessMode":"any"}');
 begin
  insert into public.registrations(id,event,"user",consent_at) values(gen_random_uuid(),e,a,now());
  raise exception 'Stale any mode bypassed domain' using errcode='XX000';
 exception when raise_exception then null;
 end;
 insert into public.registrations(id,event,"user",consent_at) values(gen_random_uuid(),e,b,now());
 assert (select count(*) from public.registrations where event=e)=1;
end $$;
