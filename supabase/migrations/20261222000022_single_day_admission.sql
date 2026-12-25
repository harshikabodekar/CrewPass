begin;
-- Signed pre-registration passes remain downloadable. Admission itself is permitted
-- only on the event's IST calendar date, including manual overrides.
create or replace function public.admit(e uuid,r uuid,actor uuid,note text)
returns text language plpgsql set search_path='' as $$
declare
 outcome text;
 event_day date;
 today date:=(clock_timestamp() at time zone 'Asia/Kolkata')::date;
begin
 if not exists(select 1 from public.memberships m where m.event=e and m."user"=actor and m.status='approved' and m.role=case when note is null then 'gate' else 'lead' end)
  or (note is not null and btrim(note)='') then raise exception 'Forbidden'; end if;
 select ev.date into event_day from public.events ev where ev.id=e;
 if event_day is null then raise exception 'Single-day admission unavailable'; end if;
 if not exists(select 1 from public.registrations g where g.event=e and g.id=r) then outcome:='invalid'; r:=null;
 elsif today>event_day then outcome:='expired';
 elsif today<event_day then outcome:='not today';
 else
  update public.registrations set admitted_at=clock_timestamp() where event=e and id=r and admitted_at is null;
  if found then outcome:=case when note is null then 'admitted' else 'override' end;
  else outcome:='duplicate'; end if;
 end if;
 insert into public.entry_logs(event,registration,scanned_by,result,reason) values(e,r,actor,outcome,note);
 return outcome;
end $$;
revoke execute on function public.admit(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.admit(uuid,uuid,uuid,text) to service_role;
commit;
