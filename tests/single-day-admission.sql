-- Disposable database only. Verify single-day admission and manual override in IST.
do $$
declare
 today date:=(clock_timestamp() at time zone 'Asia/Kolkata')::date;
 actor uuid:=gen_random_uuid(); lead uuid:=gen_random_uuid(); guest uuid:=gen_random_uuid();
 e uuid; r uuid; delta integer; expected text; result text;
begin
 insert into auth.users values(actor),(lead),(guest);
 insert into public.profiles(id,full_name,email) values(actor,'QA Gate','gate@example.test'),(lead,'QA Lead','lead@example.test'),(guest,'QA Guest','guest@example.test');
 foreach delta in array array[-1,0,1] loop
  e:=gen_random_uuid(); r:=gen_random_uuid();
  insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains) values(e,'QA single day',today+delta,'QA Hall','{any}','{}');
  insert into public.memberships(id,event,"user",role,status) values(gen_random_uuid(),e,actor,'gate','approved'),(gen_random_uuid(),e,lead,'lead','approved');
  insert into public.registrations(id,event,"user",method,consent_at) values(r,e,guest,'any',now());
  expected:=case when delta=1 then 'not today' when delta=-1 then 'expired' else 'admitted' end;
  result:=public.admit(e,r,actor,null);
  if result<>expected then raise exception 'Expected % for day offset %, got %',expected,delta,result; end if;
  if delta=0 then
   assert public.admit(e,r,actor,null)='duplicate';
  else
   assert public.admit(e,r,lead,'Manual identity check')=expected;
   assert (select admitted_at is null from public.registrations where id=r);
  end if;
  assert (select count(*) from public.entry_logs where event=e)=2;
 end loop;
end $$;
