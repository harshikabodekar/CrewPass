begin;
create table public.event_announcements(
 id uuid primary key default gen_random_uuid(),
 event uuid not null references public.events(id) on delete cascade,
 author uuid not null references public.profiles(id),
 audience text not null check(audience in ('participants','team','session')),
 target text,
 title text not null,
 body text not null,
 created_at timestamptz not null default now(),
 check((audience='participants')=(target is null))
);
create index event_announcements_recent on public.event_announcements(event,created_at desc);
alter table public.event_announcements enable row level security;
revoke all on public.event_announcements from anon,authenticated;
grant select,insert on public.event_announcements to service_role;
commit;
