begin;
alter table public.registrations add column if not exists admission_days date[];
alter table public.registrations add constraint registrations_admission_one_day
 check (admission_days is null or (cardinality(admission_days)=1 and admission_days[1] is not null));
create table public.registration_admissions(
 id uuid primary key default gen_random_uuid(),
 event uuid not null references public.events(id),
 registration uuid not null references public.registrations(id),
 admission_day date not null,
 admitted_at timestamptz not null default now(),
 unique(registration,admission_day)
);
create index registration_admissions_event_day on public.registration_admissions(event,admission_day);
alter table public.registration_admissions enable row level security;
revoke all on public.registration_admissions from anon,authenticated;
grant select on public.registration_admissions to service_role;

create function public.admit_event_day(e uuid,r uuid,actor uuid,note text)
returns text language plpgsql set search_path='' as $$
declare
 first_day date;
 last_day date;
 today date := (now() at time zone 'Asia/Kolkata')::date;
 allowed_days date[];
 outcome text;
begin
 if not exists(
  select 1 from public.memberships m
  where m.event=e and m."user"=actor and m.status='approved'
  and m.role=case when note is null then 'gate' else 'lead' end
 ) or (note is not null and btrim(note)='') then raise exception 'Forbidden'; end if;
 select ev.date,(ev.experience->>'endDate')::date into first_day,last_day from public.events ev where ev.id=e;
 if first_day is null or last_day is null or last_day<=first_day or last_day-first_day>=14 then raise exception 'Multi-day admission unavailable'; end if;
 select g.admission_days into allowed_days from public.registrations g where g.id=r and g.event=e;
 if not found then
  outcome:='invalid'; r:=null;
 elsif today>last_day then
  outcome:='expired';
 elsif today<first_day or (allowed_days is not null and not today=any(allowed_days)) then
  outcome:='not today';
 else
  insert into public.registration_admissions(event,registration,admission_day)
   values(e,r,today) on conflict(registration,admission_day) do nothing;
  if found then
   outcome:=case when note is null then 'admitted' else 'override' end;
   -- Preserve the existing unique-attendees metric without gating subsequent days.
   update public.registrations set admitted_at=now() where event=e and id=r and admitted_at is null;
  else outcome:='duplicate'; end if;
 end if;
 insert into public.entry_logs(event,registration,scanned_by,result,reason) values(e,r,actor,outcome,note);
 return outcome;
end $$;
revoke execute on function public.admit_event_day(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.admit_event_day(uuid,uuid,uuid,text) to service_role;

-- Keep gate lookup's status specific to the current day for multi-day events.
create or replace function public.lookup_gate_attendees(event_id uuid, actor_id uuid, search text)
returns table(id uuid, name text, checked_in boolean)
language plpgsql stable set search_path='' as $$
declare
 needle text := lower(left(btrim(coalesce(search,'')),120));
begin
 if not exists (
  select 1 from public.memberships m
  where m.event=event_id and m."user"=actor_id and m.status='approved' and m.role in ('lead','gate')
 ) then raise exception 'Forbidden'; end if;
 if char_length(needle)<2 then raise exception 'Search needs at least two characters'; end if;
 return query
 select r.id,p.full_name,
  case when (ev.experience->>'endDate')::date>ev.date then
   exists(select 1 from public.registration_admissions a where a.registration=r.id and a.admission_day=(now() at time zone 'Asia/Kolkata')::date)
  else r.admitted_at is not null end
 from public.registrations r
 join public.profiles p on p.id=r."user"
 join public.events ev on ev.id=r.event
 where r.event=event_id and (position(needle in lower(p.full_name))>0
  or (char_length(needle)>=6 and right(r.id::text,char_length(needle))=needle))
 order by lower(p.full_name),r.id limit 10;
end $$;
commit;
