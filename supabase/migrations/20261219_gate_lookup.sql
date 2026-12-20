begin;
-- Service-side lookup over the full set for the event, with a bounded projection.
create or replace function public.lookup_gate_attendees(event_id uuid, actor_id uuid, search text)
returns table(id uuid, name text, checked_in boolean)
language plpgsql stable set search_path = ''
as $$
declare
 needle text := pg_catalog.lower(pg_catalog.left(pg_catalog.btrim(coalesce(search,'')),120));
begin
 if not exists (
  select 1 from public.memberships m
  where m.event = event_id and m."user" = actor_id and m.status = 'approved' and m.role in ('lead','gate')
 ) then
  raise exception 'Forbidden';
 end if;
 if char_length(needle) < 2 then
  raise exception 'Search needs at least two characters';
 end if;
 return query
 select r.id,p.full_name,r.admitted_at is not null
 from public.registrations r join public.profiles p on p.id = r."user"
 where r.event = event_id
 and (position(needle in lower(p.full_name)) > 0
  or (char_length(needle) >= 6 and right(r.id::text,char_length(needle)) = needle))
 order by lower(p.full_name),r.id
 limit 10;
end $$;
revoke execute on function public.lookup_gate_attendees(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.lookup_gate_attendees(uuid,uuid,text) to service_role;
commit;
