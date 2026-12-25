begin;
create index team_reviews_event_page on public.team_reviews(event,created_at desc,id desc);
create index team_reviews_event_team_page on public.team_reviews(event,lower(btrim(team)),created_at desc,id desc);
create function public.team_review_page(p_event uuid,p_actor uuid,p_team text,p_before timestamptz,p_before_id uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare role_name text; actor_team text; payload jsonb;
begin
 select m.role,m.team into role_name,actor_team from public.memberships m where m.event=p_event and m."user"=p_actor and m.status='approved';
 if role_name is null or role_name not in ('organiser','lead','coordinator','volunteer') then raise exception 'Forbidden'; end if;
 if (p_before is null)<>(p_before_id is null) or char_length(p_team)>60 then raise exception 'Invalid review page';end if;
 with page as (
  select r.id,r.team,r.body,r.author_name,r.created_at
  from public.team_reviews r where r.event=p_event
   and (p_team is null or lower(btrim(r.team))=lower(btrim(p_team)))
   and (role_name='organiser' or lower(btrim(r.team))=lower(btrim(actor_team)) or
    (role_name in ('coordinator','volunteer') and exists(select 1 from public.coordinator_team_requests x where x.event=p_event and x."user"=p_actor and x.status='approved' and lower(btrim(x.team))=lower(btrim(r.team)))))
   and (p_before is null or (r.created_at,r.id)<(p_before,p_before_id))
  order by r.created_at desc,r.id desc limit 51
 )
 select coalesce(jsonb_agg(to_jsonb(page) order by created_at desc,id desc),'[]'::jsonb) into payload from page;
 return payload;
end $$;
revoke execute on function public.team_review_page(uuid,uuid,text,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.team_review_page(uuid,uuid,text,timestamptz,uuid) to service_role;
commit;

