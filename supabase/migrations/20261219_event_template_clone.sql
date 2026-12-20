begin;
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
 insert into public.events(id,name,date,start_time,venue,verification_methods,allowed_email_domains,teams,experience)
 values(next_id,btrim(new_name),new_day,source.start_time,source.venue,source.verification_methods,source.allowed_email_domains,source.teams,copy_experience);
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
