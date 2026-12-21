begin;
alter table public.events add column owner_id uuid references public.profiles(id);

-- Never guess which account owns a legacy event with multiple organizers.
with candidates as (
 select event, (array_agg("user"))[1] as owner_id
 from public.memberships where role='organiser' and status='approved'
 group by event having count(*)=1
)
update public.events e set owner_id=c.owner_id from candidates c where e.id=c.event;

create table public.organizer_invites (
 id uuid primary key default gen_random_uuid(),
 event uuid not null references public.events(id) on delete cascade,
 email text not null check (length(email) between 3 and 254 and email=lower(btrim(email))),
 token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '7 days'),
 accepted_by uuid references public.profiles(id),
 accepted_at timestamptz,
 revoked_by uuid references public.profiles(id),
 revoked_at timestamptz
);
create index organizer_invites_event_idx on public.organizer_invites(event,created_at desc);
alter table public.organizer_invites enable row level security;
revoke all on table public.organizer_invites from public,anon,authenticated;
grant select,insert,update on table public.organizer_invites to service_role;

create function public.organizer_invite_action(p_event uuid,p_actor uuid,p_action text,
 p_verified_email text,p_name text,p_email text,p_hash text,p_invite uuid)
returns jsonb language plpgsql set search_path='' as $$
declare
 ev public.events%rowtype;
 inv public.organizer_invites%rowtype;
 member public.memberships%rowtype;
 unavailable constant jsonb := '{"error":"unavailable"}';
begin
 -- Serialize access changes (including accept versus revoke) for an event.
 select * into ev from public.events where id=p_event for update;
 if not found then return unavailable; end if;
 if p_action in ('check','accept') then
  select * into inv from public.organizer_invites where event=p_event and token_hash=p_hash;
  if not found or inv.revoked_at is not null or ev.owner_id is distinct from inv.created_by then return unavailable; end if;
  if inv.email is distinct from lower(btrim(p_verified_email)) then return '{"error":"wrong_email"}'; end if;
  if p_actor=ev.owner_id then return unavailable; end if;
  select * into member from public.memberships where event=p_event and "user"=p_actor for update;
  if inv.accepted_by is not null then
   if inv.accepted_by=p_actor and member.role='organiser' and member.status='approved' then
    return jsonb_build_object('name',ev.name,'accepted',true);
   end if;
   return unavailable;
  end if;
  if inv.expires_at<=clock_timestamp() then return unavailable; end if;
  if member.id is not null and not (member.role='organiser' and member.status='rejected'
    and exists(select 1 from public.organizer_invites where event=p_event and accepted_by=p_actor and revoked_at is not null))
   then return '{"error":"existing_role"}'; end if;
  if p_action='check' then return jsonb_build_object('name',ev.name,'accepted',false); end if;
  if p_name is null or length(btrim(p_name)) not between 1 and 120 then return '{"error":"invalid_name"}'; end if;
  insert into public.profiles (id,full_name,email) values(p_actor,btrim(p_name),inv.email)
   on conflict (id) do nothing;
  if member.id is null then
   insert into public.memberships(id,event,"user",role,designation,team,status)
    values(gen_random_uuid(),p_event,p_actor,'organiser','Co-organizer','Core','approved')
    on conflict(event,"user") do nothing;
   if not found then return '{"error":"existing_role"}'; end if;
  else
   update public.memberships set status='approved' where id=member.id;
  end if;
  update public.organizer_invites set accepted_at=clock_timestamp(),accepted_by=p_actor where id=inv.id;
  return jsonb_build_object('name',ev.name,'accepted',true);
 end if;

 if ev.owner_id is distinct from p_actor or not exists (
  select 1 from public.memberships where event=p_event and "user"=p_actor and role='organiser' and status='approved'
 ) then return '{"error":"owner_only"}'; end if;
 if p_action='list' then
  return jsonb_build_object('items',coalesce((
   select jsonb_agg(jsonb_build_object('id',id,'email',email,'expiresAt',expires_at,'active',accepted_at is not null)
    order by created_at desc) from public.organizer_invites
    where event=p_event and revoked_at is null and (accepted_at is not null or expires_at>clock_timestamp())
  ),'[]'::jsonb));
 end if;
 if p_action='create' then
  if p_email=lower(btrim(p_verified_email)) then return '{"error":"existing_role"}'; end if;
  if exists(select 1 from public.organizer_invites where event=p_event and email=p_email and revoked_at is null
   and (accepted_at is not null or expires_at>clock_timestamp())) then return '{"error":"already_invited"}'; end if;
  if (select count(*) from public.organizer_invites where event=p_event and revoked_at is null
   and (accepted_at is not null or expires_at>clock_timestamp()))>=30 then return '{"error":"invite_limit"}'; end if;
  insert into public.organizer_invites(event,email,token_hash,created_by)
   values(p_event,p_email,p_hash,p_actor) returning * into inv;
  return jsonb_build_object('id',inv.id);
 end if;
 if p_action='revoke' then
  select * into inv from public.organizer_invites where event=p_event and id=p_invite;
  if not found then return unavailable; end if;
  if inv.revoked_at is not null then return '{"ok":true}'; end if;
  if inv.accepted_by=ev.owner_id then return unavailable; end if;
  if inv.accepted_by is not null then
   update public.memberships set status='rejected' where event=p_event and "user"=inv.accepted_by
    and role='organiser' and status='approved';
  end if;
  update public.organizer_invites set revoked_at=clock_timestamp(),revoked_by=p_actor where id=inv.id;
  return '{"ok":true}';
 end if;
 return unavailable;
end
$$;
revoke all on function public.organizer_invite_action(uuid,uuid,text,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.organizer_invite_action(uuid,uuid,text,text,text,text,text,uuid) to service_role;

create or replace function public.clone_event_template(source_event uuid, actor uuid, new_name text, new_day date)
returns uuid language plpgsql set search_path = '' as $$
declare
 source public.events%rowtype;
 next_id uuid := gen_random_uuid();
 copy_end date;
 shift_seconds interval;
 copy_experience jsonb;
begin
 if new_day is null or new_name is null or char_length(btrim(new_name)) not between 1 and 120 then
  raise exception 'Enter a valid title and start date';
 end if;
 select * into source from public.events where id=source_event for share;
 if not found then raise exception 'Only the event organizer can clone this template'; end if;
 perform 1 from public.memberships
  where event=source_event and "user"=actor and role='organiser' and status='approved'
  for share;
 if not found then raise exception 'Only the event organizer can clone this template'; end if;
 shift_seconds := (new_day-source.date) * interval '24 hours';
 copy_end := coalesce(nullif(source.experience->>'endDate','')::date,source.date);
 if copy_end-source.date not between 0 and 13 then raise exception 'The source has an invalid event date range'; end if;
 copy_experience := jsonb_build_object(
  'published',false,'publicSchedule',false,'accessMode',source.experience->'accessMode','pricing',jsonb_build_object('mode','free'),
  'description',coalesce(source.experience->>'description',''),
  'logo',coalesce(source.experience->>'logo',''),
  'gateLabel',coalesce(source.experience->>'gateLabel',''),
  'theme',jsonb_strip_nulls(jsonb_build_object(
   'preset',source.experience#>>'{theme,preset}','name',source.experience#>>'{theme,name}',
   'primary',source.experience#>>'{theme,primary}','accent',source.experience#>>'{theme,accent}',
   'background',source.experience#>>'{theme,background}','foreground',source.experience#>>'{theme,foreground}'))
 );
 if copy_end>source.date then
  copy_experience := copy_experience || jsonb_build_object('endDate',new_day+(copy_end-source.date));
 end if;
 insert into public.events(id,name,date,start_time,venue,verification_methods,allowed_email_domains,teams,experience,owner_id)
 values(next_id,btrim(new_name),new_day,source.start_time,source.venue,source.verification_methods,source.allowed_email_domains,source.teams,copy_experience,actor);
 insert into public.memberships(id,event,"user",role,designation,team,status)
 values(gen_random_uuid(),next_id,actor,'organiser','Organiser','Core','approved');
 insert into public.schedule_items(id,event,title,team,venue,starts_at,ends_at)
 select gen_random_uuid(),next_id,title,team,venue,starts_at+shift_seconds,ends_at+shift_seconds
 from public.schedule_items where event=source_event;
 return next_id;
end
$$;
revoke execute on function public.clone_event_template(uuid,uuid,text,date) from public,anon,authenticated;
grant execute on function public.clone_event_template(uuid,uuid,text,date) to service_role;
commit;
