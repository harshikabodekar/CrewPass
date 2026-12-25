begin;
-- Compute exact team and coordinator counts without transmitting individual tasks.
create function public.team_progress_totals(p_event uuid,p_actor uuid,p_teams text[])
returns jsonb language plpgsql stable set search_path='' as $$
declare actor_role text; actor_team text; result jsonb;
begin
 select m.role,m.team into actor_role,actor_team from public.memberships m
  where m.event=p_event and m."user"=p_actor and m.status='approved';
 if actor_role is null or actor_role not in ('organiser','lead') then raise exception 'Forbidden'; end if;
 if p_teams is null or cardinality(p_teams)>26 or exists(select 1 from unnest(p_teams) t where t is null or char_length(t)>60 or btrim(t)='') then raise exception 'Invalid report teams'; end if;
 if actor_role='lead' and coalesce(btrim(actor_team),'')='' then return '[]'::jsonb; end if;
 with primary_members as (
  select m."user" uid,m.role,m.team,lower(btrim(m.team)) k
  from public.memberships m where m.event=p_event and m.status='approved' and m.role<>'attendee'
 ), roster as (
  select uid,role,team,k from primary_members where coalesce(k,'')<>''
  union all
  select m.uid,m.role,x.team,lower(btrim(x.team))
  from primary_members m join public.coordinator_team_requests x on x.event=p_event and x."user"=m.uid and x.status='approved'
  where m.role in ('coordinator','volunteer') and lower(btrim(x.team)) is distinct from m.k
 ), candidates as (
  select team,ord from unnest(p_teams) with ordinality t(team,ord) where actor_role='organiser'
  union all select actor_team,0::bigint where actor_role='lead'
  union all select team,100::bigint from roster where actor_role='organiser'
  union all select t.team,101::bigint from public.tasks t where t.event=p_event and actor_role='organiser'
 ), wanted as (
  select distinct on (lower(btrim(team))) btrim(team) team,lower(btrim(team)) k,ord
  from candidates where coalesce(btrim(team),'')<>'' and char_length(btrim(team))<=60 order by lower(btrim(team)),ord,team
 ), task_counts as (
  select lower(btrim(t.team)) k,t.assignee uid,grouping(t.assignee) team_total,
   jsonb_build_object('total',count(*),'assigned',count(*) filter(where status='assigned'),'accepted',count(*) filter(where status='accepted'),'stuck',count(*) filter(where status='stuck'),'done',count(*) filter(where status='done')) counts
  from public.tasks t where t.event=p_event and (actor_role='organiser' or lower(btrim(t.team))=lower(btrim(actor_team)))
  group by grouping sets ((lower(btrim(t.team))),(lower(btrim(t.team)),t.assignee))
 ), crew_counts as (
  select r.k,count(*) crew,jsonb_agg(jsonb_build_object('id',r.uid,'name',coalesce(p.full_name,'Coordinator'),'counts',coalesce(c.counts,'{"total":0,"assigned":0,"accepted":0,"stuck":0,"done":0}'::jsonb)) order by r.uid)
   filter(where r.role in ('coordinator','volunteer')) coordinators
  from roster r left join public.profiles p on p.id=r.uid
  left join task_counts c on c.k=r.k and c.uid=r.uid and c.team_total=0
  where actor_role='organiser' or r.k=lower(btrim(actor_team)) group by r.k
 )
 select coalesce(jsonb_agg(jsonb_build_object('team',w.team,'crew',coalesce(r.crew,0),'counts',coalesce(c.counts,'{"total":0,"assigned":0,"accepted":0,"stuck":0,"done":0}'::jsonb),'coordinators',coalesce(r.coordinators,'[]'::jsonb)) order by w.ord,w.k),'[]'::jsonb)
 into result from wanted w left join crew_counts r on r.k=w.k left join task_counts c on c.k=w.k and c.team_total=1;
 return result;
end $$;
revoke execute on function public.team_progress_totals(uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function public.team_progress_totals(uuid,uuid,text[]) to service_role;
commit;

