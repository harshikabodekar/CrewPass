\set ON_ERROR_STOP on
-- Connect only to isolated local Postgres. Arm the session explicitly:
-- select set_config('crewpass.disposable_grant_test','yes',false);
begin;
do $$
begin
 if current_setting('crewpass.disposable_grant_test',true) is distinct from 'yes'
 then raise exception 'Refusing to run grants test outside a marked disposable database'; end if;
end $$;
-- Recreate the observed hosted defaults transactionally; local Supabase may auto-grant.
revoke all privileges on table public.events, public.profiles, public.memberships,
 public.tasks, public.registrations, public.messages, public.entry_logs, public.registration_admissions
 from public, anon, authenticated, service_role;
grant select on public.registration_admissions to service_role;
do $$ begin
 assert not has_table_privilege('service_role','public.events','SELECT');
 assert not has_table_privilege('anon','public.events','SELECT');
 assert not has_table_privilege('authenticated','public.events','SELECT');
end $$;
set local plpgsql.check_asserts = on;

create temp table before_permissions as
select c.oid, c.relrowsecurity, c.relforcerowsecurity, r.role_name, p.privilege,
       has_table_privilege(r.role_name,c.oid,p.privilege) as allowed
from pg_class c join pg_namespace n on c.relnamespace=n.oid
cross join (values ('anon'),('authenticated')) r(role_name)
cross join (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) p(privilege)
where n.nspname='public' and c.relkind in ('r','p');

\ir ../supabase/migrations/20261220000018_server_table_privileges.sql

do $$
declare t text;
begin
 foreach t in array array['events','profiles','memberships','tasks','registrations'] loop
  assert has_table_privilege('service_role','public.'||t,'SELECT');
  assert has_table_privilege('service_role','public.'||t,'INSERT');
  assert has_table_privilege('service_role','public.'||t,'UPDATE');
  assert not has_table_privilege('service_role','public.'||t,'DELETE');
  assert not has_table_privilege('service_role','public.'||t,'TRUNCATE');
 end loop;
 assert not exists(
  select 1 from before_permissions b join pg_class c using(oid)
  where b.allowed is distinct from has_table_privilege(b.role_name,c.oid,b.privilege)
     or (b.relrowsecurity,b.relforcerowsecurity) is distinct from (c.relrowsecurity,c.relforcerowsecurity)
 );
 assert has_table_privilege('service_role','public.messages','SELECT');
 assert not has_table_privilege('service_role','public.messages','INSERT');
 assert not has_table_privilege('service_role','public.messages','UPDATE');
 assert has_table_privilege('service_role','public.entry_logs','INSERT');
 assert not has_table_privilege('service_role','public.entry_logs','SELECT');
 assert has_table_privilege('service_role','public.registration_admissions','SELECT');
 assert has_table_privilege('service_role','public.registration_admissions','INSERT');
 assert not has_table_privilege('service_role','public.gate_attempts','INSERT');
 assert not has_function_privilege('anon','public.state_messages_page(uuid,timestamptz,uuid)','EXECUTE');
 assert not has_function_privilege('authenticated','public.state_messages_page(uuid,timestamptz,uuid)','EXECUTE');
end $$;

insert into auth.users(id) values
 ('851dbb26-13b5-47ff-baf7-46610f4b4081'),
 ('851dbb26-13b5-47ff-baf7-46610f4b4082');

set local role service_role;
do $$
declare
 actor uuid:='851dbb26-13b5-47ff-baf7-46610f4b4081';
 guest uuid:='851dbb26-13b5-47ff-baf7-46610f4b4082';
 e uuid:=gen_random_uuid();
 multi uuid:=gen_random_uuid();
 task uuid:=gen_random_uuid();
 pass uuid:=gen_random_uuid();
 pass_multi uuid:=gen_random_uuid();
 attempt uuid:=gen_random_uuid();
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 receipt jsonb;
begin
 insert into public.profiles(id,full_name,email)
 values(actor,'Test gate operator','gate@example.test'),(guest,'Test attendee','guest@example.test');
 update public.profiles set full_name='Test attendee renamed' where id=guest;
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains,experience)
 values(e,'Synthetic event',today,'Test','{any}','{}','{}'),
       (multi,'Synthetic multiday',today,'Test','{any}','{}',jsonb_build_object('endDate',today+1));
 update public.events set name='Synthetic event updated' where id=e;
 assert (select name from public.events where id=e)='Synthetic event updated';
 insert into public.memberships(id,event,"user",role,status)
 values(gen_random_uuid(),e,actor,'gate','pending'),(gen_random_uuid(),multi,actor,'gate','approved');
 update public.memberships set status='approved' where event=e and "user"=actor;
 insert into public.registrations(id,event,"user",method,consent_at)
 values(pass,e,guest,'any',now()),(pass_multi,multi,guest,'any',now());
 assert (select count(*) from public.lookup_gate_attendees(e,actor,'Test'))=1;
 insert into public.tasks(id,event,title,status,assignee) values(task,e,'Fixture task','assigned',actor);
 update public.tasks set status='done' where id=task;
 assert (select count(*) from public.state_tasks_page(e,null))=1;
 assert (public.state_task_counts(e,actor)->>'done')='1';
 receipt:=public.save_task_comment_retryable(e,task,actor,'Fixture comment',attempt);
 assert receipt->>'status'='ok';
 assert receipt=public.save_task_comment_retryable(e,task,actor,'Fixture comment',attempt);
 assert (select count(*) from public.state_messages_page(e,null,null))=1;
 assert (select count(*) from public.state_messages_page(multi,null,null))=0;
 receipt:=public.record_gate_attempt(e,actor,attempt,repeat('a',64),pass,null,null,false);
 assert receipt->>'result'='admitted';
 assert receipt=public.record_gate_attempt(e,actor,attempt,repeat('a',64),pass,null,null,false);
 assert public.admit(e,pass,actor,null)='duplicate';
 assert public.admit_event_day(multi,pass_multi,actor,null)='admitted';
 assert public.admit_event_day(multi,pass_multi,actor,null)='duplicate';
 assert (select count(*) from public.registration_admissions where event=multi)=1;
end $$;
reset role;
select 'PASS: exact server grants; browser permissions and RLS unchanged; real service-role event, comment, and gate flows' as result;
rollback;
