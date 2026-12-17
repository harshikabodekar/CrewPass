begin;
create table if not exists public.coordinator_team_requests (
 id uuid primary key default gen_random_uuid(),
 event uuid not null references public.events(id) on delete cascade,
 "user" uuid not null references auth.users(id),
 team text not null check (char_length(team) between 1 and 60),
 reason text not null check (char_length(reason) between 1 and 400),
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(),
 decided_by uuid references auth.users(id),
 decided_at timestamptz
);
create unique index if not exists coordinator_one_extra_team on public.coordinator_team_requests(event,"user") where status in ('pending','approved');
create index if not exists coordinator_team_requests_event on public.coordinator_team_requests(event,status);
alter table public.coordinator_team_requests enable row level security;
revoke all on public.coordinator_team_requests from anon,authenticated;
grant select,insert,update on public.coordinator_team_requests to service_role;
commit;
