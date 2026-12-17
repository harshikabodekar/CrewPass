begin;
create table if not exists public.expense_entries (
 id uuid primary key default gen_random_uuid(),
 event uuid not null references public.events(id) on delete cascade,
 submitted_by uuid not null references auth.users(id),
 title text not null check (char_length(title) between 1 and 120),
 team text not null check (char_length(team) between 1 and 120),
 store_name text not null check (char_length(store_name) between 1 and 120),
 amount_paise integer not null check (amount_paise between 1 and 999999999),
 receipt_path text,
 payment_path text,
 created_at timestamptz not null default now(),
 check (payment_path is null or receipt_path is not null)
);
create index if not exists expense_entries_event_created on public.expense_entries (event,created_at desc);
alter table public.expense_entries enable row level security;
revoke all on public.expense_entries from anon, authenticated;
grant select,insert on public.expense_entries to service_role;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('expense-receipts','expense-receipts',false,850000,array['image/jpeg'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
commit;
