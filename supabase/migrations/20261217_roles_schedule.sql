begin;
alter table public.memberships drop constraint if exists memberships_role_check;
alter table public.memberships add constraint memberships_role_check check(role in ('organiser','lead','coordinator','gate','volunteer','attendee'));
create table if not exists public.schedule_items(id uuid primary key,event uuid not null references public.events(id),title text not null,team text not null,venue text not null,starts_at timestamptz not null,ends_at timestamptz not null check(ends_at>starts_at));
create index if not exists schedule_items_event_idx on public.schedule_items(event,starts_at);
alter table public.schedule_items enable row level security;
revoke all on table public.schedule_items from anon,authenticated;
grant select,insert,update,delete on table public.schedule_items to service_role;
commit;
