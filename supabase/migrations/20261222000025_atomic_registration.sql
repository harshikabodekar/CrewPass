begin;
-- Membership + consent-bearing registration commit together. The existing
-- enforce_attendee_access trigger still checks current email/pricing/invite policy.
create function public.register_attendee(p_event uuid,p_user uuid,p_photo text,p_days date[])
returns uuid language plpgsql set search_path='' as $$
declare cfg public.events%rowtype; existing public.registrations%rowtype; rid uuid; last_day date;
begin
 select * into cfg from public.events where id=p_event for share;
 if not found then raise exception 'Registration is not available'; end if;
 if p_photo is null or p_photo !~ ('^'||p_event::text||'/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$') then raise exception 'Invalid photo path'; end if;
 if p_days is not null then
  last_day:=nullif(cfg.experience->>'endDate','')::date;
  if cardinality(p_days)<>1 or p_days[1] is null or last_day is null or last_day<=cfg.date or p_days[1] not between cfg.date and last_day then
   raise exception 'Choose an eligible event day';
  end if;
 end if;
 insert into public.memberships(id,event,"user",role,status)
  values(gen_random_uuid(),p_event,p_user,'attendee','approved') on conflict(event,"user") do nothing;
 perform 1 from public.memberships where event=p_event and "user"=p_user and role='attendee' and status='approved' for update;
 if not found then raise exception 'Registration cannot change roles'; end if;
 select * into existing from public.registrations where event=p_event and "user"=p_user;
 if found then
  if existing.selfie_path=p_photo and existing.admission_days is not distinct from p_days then return existing.id; end if;
  raise exception 'Already registered' using errcode='23505';
 end if;
 rid:=gen_random_uuid();
 insert into public.registrations(id,event,"user",method,selfie_path,consent_at,admission_days)
  values(rid,p_event,p_user,case when 'any'=any(cfg.verification_methods) then 'any' else cfg.verification_methods[1] end,p_photo,clock_timestamp(),p_days);
 return rid;
end $$;
revoke execute on function public.register_attendee(uuid,uuid,text,date[]) from public,anon,authenticated;
grant execute on function public.register_attendee(uuid,uuid,text,date[]) to service_role;
commit;

