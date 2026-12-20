begin;
alter table public.events add column if not exists experience jsonb not null default '{}'::jsonb;
alter table public.memberships drop constraint if exists memberships_role_check;
update public.memberships set role='coordinator', designation=case when designation='Volunteer' then 'Coordinator' else designation end where role='volunteer';
alter table public.memberships add constraint memberships_role_check check(role in ('organiser','lead','coordinator','gate','attendee'));
commit;
