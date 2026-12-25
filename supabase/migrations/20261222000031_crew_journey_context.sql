begin;
-- Reserve the same shared quota, then collect only the existing reads needed for one
-- authenticated event journey in one PostgREST call. No direct browser execution.
create function public.reserve_crew_journey_request(p_actor uuid,p_event uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare quota jsonb; category text;
begin
 category:=case p_action when 'register' then 'upload' when 'pass' then 'read' when 'scan' then 'gate' when 'override' then 'gate' else null end;
 if p_actor is null or p_event is null or category is null then raise exception 'Invalid journey scope';end if;
 quota:=public.reserve_crew_api_request(p_actor,category);
 if not (quota->>'allowed')::boolean then return quota;end if;
 return quota||jsonb_build_object('context',jsonb_build_object(
  'profiles',case when p_action in ('scan','override') then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(p)) from public.profiles p where p.id=p_actor),'[]'::jsonb) end,
  'memberships',coalesce((select jsonb_agg(to_jsonb(m)) from public.memberships m where m."user"=p_actor and m.event=p_event),'[]'::jsonb),
  'events',coalesce((select jsonb_agg(to_jsonb(e)) from public.events e where e.id=p_event),'[]'::jsonb),
  'registrations',case when p_action in ('register','pass') then coalesce((select jsonb_agg(to_jsonb(r)) from public.registrations r where r.event=p_event and r."user"=p_actor),'[]'::jsonb) else '[]'::jsonb end));
end $$;
revoke all on function public.reserve_crew_journey_request(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.reserve_crew_journey_request(uuid,uuid,text) to service_role;
commit;
