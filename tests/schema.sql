create schema auth;
create schema storage;
create role anon;
create role authenticated;
create role service_role bypassrls;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create publication supabase_realtime;
\i supabase/schema.sql
do $$
declare
 e uuid:=gen_random_uuid();
 actor uuid:=gen_random_uuid();
 guest uuid:=gen_random_uuid();
 r uuid:=gen_random_uuid();
begin
 insert into auth.users values(actor),(guest);
 insert into profiles values(actor,'Test Gate',null,'gate@example.test'),(guest,'Test Guest',null,'guest@example.test');
 insert into events (id,name,date,start_time,venue,verification_methods,allowed_email_domains,teams)
 values(e,'Demo',current_date,time '09:30','Hall','{any}','{}','{}');
 assert (select start_time from events where id=e)=time '09:30';
 insert into memberships values(gen_random_uuid(),e,actor,'gate','Gate','Entry','approved');
 insert into registrations(id,event,"user",method,consent_at) values(r,e,guest,'any',now());
 assert admit(e,r,actor,null)='admitted';
 assert admit(e,r,actor,null)='duplicate';
 assert (select count(*) from entry_logs where event=e)=2;
 assert not has_function_privilege('authenticated','admit(uuid,uuid,uuid,text)','EXECUTE');
end $$;
