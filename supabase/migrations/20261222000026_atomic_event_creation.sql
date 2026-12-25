begin;
create table public.event_creation_attempts(
 actor uuid not null references auth.users(id),
 request_id uuid not null,
 fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 event uuid references public.events(id),
 created_at timestamptz not null default now(),
 primary key(actor,request_id)
);
alter table public.event_creation_attempts enable row level security;
revoke all on public.event_creation_attempts from public,anon,authenticated;
grant select,insert,update on public.event_creation_attempts to service_role;

-- The service has already authenticated the actor and validated event/phone input.
-- Create the profile, event and owner membership in one transaction. A retry
-- can only read the original result if it matches the original fingerprint.
create function public.create_event_with_owner(p_actor uuid,p_request uuid,p_fingerprint text,p_profile jsonb,p_event jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare existing public.event_creation_attempts%rowtype; event_id uuid;
begin
 if p_actor is null or p_request is null or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then raise exception 'Invalid event creation request'; end if;
 insert into public.event_creation_attempts(actor,request_id,fingerprint) values(p_actor,p_request,p_fingerprint)
 on conflict(actor,request_id) do nothing;
 if not found then
  select * into existing from public.event_creation_attempts where actor=p_actor and request_id=p_request for update;
  if existing.fingerprint<>p_fingerprint then return jsonb_build_object('status','conflict'); end if;
  if existing.event is null or not exists(select 1 from public.memberships m where m.event=existing.event and m."user"=p_actor and m.role='organiser' and m.status='approved') then raise exception 'Event creation unavailable'; end if;
  return jsonb_build_object('status','ok','id',existing.event);
 end if;
 if coalesce(btrim(p_profile->>'full_name'),'')='' or char_length(p_profile->>'full_name')>120 or coalesce(p_profile->>'email','')='' or coalesce(p_profile->>'phone','') !~ '^\+?[0-9]{7,15}$' then raise exception 'Invalid event contact';end if;
 if coalesce(btrim(p_event->>'name'),'')='' or char_length(p_event->>'name')>120 or coalesce(btrim(p_event->>'venue'),'')='' or char_length(p_event->>'venue')>120 or coalesce(p_event->>'date','')='' or coalesce(p_event->>'start_time','')='' or coalesce(btrim(p_event->'experience'->>'description'),'')='' or coalesce(p_event->'experience'->>'logo','')='' then raise exception 'Invalid event details';end if;
 insert into public.profiles(id,full_name,email,phone) values(p_actor,p_profile->>'full_name',p_profile->>'email',p_profile->>'phone')
 on conflict(id) do update set full_name=excluded.full_name,email=excluded.email,phone=excluded.phone;
 event_id:=gen_random_uuid();
 insert into public.events(id,owner_id,name,venue,date,start_time,experience,verification_methods,allowed_email_domains,teams)
 values(event_id,p_actor,p_event->>'name',p_event->>'venue',(p_event->>'date')::date,(p_event->>'start_time')::time,
  p_event->'experience',array(select jsonb_array_elements_text(p_event->'verification_methods')),array(select jsonb_array_elements_text(p_event->'allowed_email_domains')),array(select jsonb_array_elements_text(p_event->'teams')));
 insert into public.memberships(id,event,"user",role,designation,team,status)
 values(gen_random_uuid(),event_id,p_actor,'organiser','Organiser','Core','approved');
 update public.event_creation_attempts set event=event_id where actor=p_actor and request_id=p_request;
 return jsonb_build_object('status','ok','id',event_id);
end $$;
revoke execute on function public.create_event_with_owner(uuid,uuid,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.create_event_with_owner(uuid,uuid,text,jsonb,jsonb) to service_role;
commit;

