begin;
create table if not exists public.team_reviews (
 id uuid primary key default gen_random_uuid(),
 event uuid not null references public.events(id) on delete cascade,
 team text not null check (char_length(team) between 1 and 60),
 author uuid not null references auth.users(id),
 author_name text not null,
 body text not null check (char_length(body) between 1 and 800),
 created_at timestamptz not null default now()
);
create index if not exists team_reviews_event_team_created on public.team_reviews(event,team,created_at desc);
alter table public.team_reviews enable row level security;
revoke all on public.team_reviews from anon,authenticated;
grant select,insert on public.team_reviews to service_role;
commit;
