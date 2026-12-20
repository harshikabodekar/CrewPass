begin;
create table profiles(id uuid primary key references auth.users, full_name text not null, phone text, email text not null);
create table events(id uuid primary key, name text not null, date date not null, start_time time(0), venue text not null, verification_methods text[] not null, allowed_email_domains text[] not null, teams text[] default '{}', experience jsonb not null default '{}'::jsonb);
create table memberships(id uuid primary key,event uuid references events not null, "user" uuid references profiles not null, role text check(role in ('organiser','lead','coordinator','gate','attendee')), designation text, team text, status text check(status in ('pending','approved','rejected')),unique(event,"user"));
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
create table if not exists public.schedule_items(id uuid primary key,event uuid not null references public.events(id),title text not null,team text not null,venue text not null,starts_at timestamptz not null,ends_at timestamptz not null check(ends_at>starts_at));
create index if not exists schedule_items_event_idx on public.schedule_items(event,starts_at);
alter table public.schedule_items enable row level security;
revoke all on table public.schedule_items from anon,authenticated;
grant select,insert,update,delete on table public.schedule_items to service_role;
commit;
begin;
create table if not exists public.guest_invites(
 id uuid primary key,
 event uuid not null references public.events(id) on delete cascade,
 created_by uuid not null references public.profiles(id),
 title text not null check(char_length(title) between 1 and 80),
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null,
 max_uses integer not null check(max_uses between 1 and 500),
 uses integer not null default 0 check (uses >= 0 and uses <= max_uses),
 revoked_at timestamptz
);
create index if not exists guest_invites_event_idx on public.guest_invites(event);
alter table public.guest_invites enable row level security;
revoke all on table public.guest_invites from public,anon,authenticated;
grant select,insert,update on table public.guest_invites to service_role;
alter table public.registrations add column if not exists guest_invite uuid references public.guest_invites(id) on delete set null;
create or replace function public.redeem_guest_invite(e uuid,attendee uuid,invite_hash text,verification_method text,photo_path text)
returns void language plpgsql set search_path=public as $$
declare
 selected public.guest_invites%rowtype;
 participant_email text;
 event_row public.events%rowtype;
 pricing jsonb;
 domain text;
begin
 select * into event_row from public.events where id=e for share;
 select lower(email) into participant_email from public.profiles where id=attendee;
 domain := split_part(coalesce(participant_email,''),'@',2);
 pricing := event_row.experience->'pricing';
 if domain='' or not found or event_row.id is null
    or not ('any'=any(event_row.verification_methods) or domain=any(event_row.allowed_email_domains)) then
  raise exception 'Registration is not available';
 end if;
 if coalesce(pricing->>'mode','free')<>'free'
    and not (coalesce(pricing->>'mode','')='mixed' and coalesce((pricing->'studentDomains') ? domain,false)) then
  raise exception 'Paid registration is not available';
 end if;
 select * into selected from public.guest_invites where event=e and token_hash=invite_hash for update;
 if not found or selected.revoked_at is not null or selected.expires_at<=clock_timestamp() or selected.uses>=selected.max_uses then
  raise exception 'Guest invite is unavailable';
 end if;
 insert into public.memberships(id,event,"user",role,status)
 values(gen_random_uuid(),e,attendee,'attendee','approved') on conflict(event,"user") do nothing;
 perform 1 from public.memberships where event=e and "user"=attendee and role='attendee' and status='approved' for update;
 if not found then raise exception 'Guest invite cannot change roles'; end if;
 insert into public.registrations(id,event,"user",method,selfie_path,consent_at,guest_invite)
 values(gen_random_uuid(),e,attendee,verification_method,photo_path,clock_timestamp(),selected.id);
 update public.guest_invites set uses=uses+1 where id=selected.id;
end $$;
revoke all on function public.redeem_guest_invite(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.redeem_guest_invite(uuid,uuid,text,text,text) to service_role;
commit;