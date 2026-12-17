begin;
create table profiles(id uuid primary key references auth.users, full_name text not null, phone text, email text not null);
create table events(id uuid primary key, name text not null, date date not null, venue text not null, verification_methods text[] not null, allowed_email_domains text[] not null, teams text[] default '{}');
create table memberships(id uuid primary key,event uuid references events not null, "user" uuid references profiles not null, role text check(role in ('organiser','lead','gate','volunteer','attendee')), designation text, team text, status text check(status in ('pending','approved','rejected')),unique(event,"user"));
create table tasks(id uuid primary key,event uuid references events not null,team text,title text not null,description text,assignee uuid references profiles,due_at timestamptz,status text check(status in ('assigned','accepted','stuck','done')));
create table messages(id uuid primary key,event uuid references events,task uuid references tasks,author uuid references profiles,body text,created_at timestamptz default now());
create table registrations(id uuid primary key,event uuid references events not null,"user" uuid references profiles not null,method text,selfie_path text,consent_at timestamptz not null,admitted_at timestamptz,unique(event,"user"));
create table entry_logs(id uuid primary key default gen_random_uuid(), event uuid references events,registration uuid references registrations,scanned_by uuid references profiles,result text,reason text,created_at timestamptz default now());
create index on tasks(event);
create index on messages(event);
create index on memberships("user");
alter table profiles enable row level security;
alter table events enable row level security;
alter table memberships enable row level security;
alter table tasks enable row level security;
alter table messages enable row level security;
alter table registrations enable row level security;
alter table entry_logs enable row level security;
-- Only team data needed for Realtime is directly readable. Routes mediate all writes.
create policy own_membership on memberships for select to authenticated using ("user"=auth.uid());
create policy crew_tasks on tasks for select to authenticated using(exists(select 1 from memberships m where m.event=tasks.event and m."user"=auth.uid() and m.status='approved' and m.role<>'attendee'));
create policy crew_chat on messages for select to authenticated using(exists(select 1 from memberships m where m.event=messages.event and m."user"=auth.uid() and m.status='approved' and m.role<>'attendee'));
alter publication supabase_realtime add table tasks,messages,memberships;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('selfies','selfies',false,1500000,array['image/jpeg']);
create function admit(e uuid,r uuid,actor uuid,note text) returns text language plpgsql set search_path=public as $$
declare outcome text;
begin
 if not exists(select 1 from memberships where event=e and "user"=actor and status='approved' and role=case when note is null then 'gate' else 'lead' end) or (note is not null and trim(note)='') then raise exception 'Forbidden'; end if;
 update registrations set admitted_at=now() where event=e and id=r and admitted_at is null;
 if found then outcome:=case when note is null then 'admitted' else 'override' end;
 elsif exists(select 1 from registrations where event=e and id=r) then outcome:='duplicate';
 else outcome:='invalid'; r:=null; end if;
 insert into entry_logs(event,registration,scanned_by,result,reason) values(e,r,actor,outcome,note);
 return outcome;
end $$;
revoke execute on function admit from public,anon,authenticated;
grant execute on function admit to service_role;
commit;
