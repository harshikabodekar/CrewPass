begin;
-- Return bounded totals, not individual task or expense rows. Keep the
-- organiser permission check at both HTTP and database boundaries.
create function public.event_report_team_totals(p_event uuid,p_actor uuid,p_teams text[])
returns jsonb language plpgsql stable set search_path='' as $$
declare result jsonb;
begin
 if not exists(select 1 from public.memberships m where m.event=p_event and m."user"=p_actor and m.role='organiser' and m.status='approved') then
  raise exception 'Forbidden';
 end if;
 if p_teams is null or cardinality(p_teams)>26 or exists(select 1 from unnest(p_teams) t where t is null or char_length(t)>60 or btrim(t)='') then
  raise exception 'Invalid report teams';
 end if;
 with wanted as (select t.team,t.ord,lower(btrim(t.team)) k from unnest(p_teams) with ordinality t(team,ord)),
 task_totals as (
  select lower(btrim(t.team)) k,count(*) tasks,count(*) filter(where t.status='done') done
  from public.tasks t where t.event=p_event group by 1
 ), expense_totals as (
  select lower(btrim(e.team)) k,count(*) n,sum(e.amount_paise) paise
  from public.expense_entries e where e.event=p_event group by 1
 )
 select coalesce(jsonb_agg(jsonb_build_object('team',w.team,'tasks',coalesce(a.tasks,0),'done',coalesce(a.done,0),'expenseCount',coalesce(b.n,0),'expensePaise',coalesce(b.paise,0)) order by w.ord),'[]'::jsonb)
 into result from wanted w left join task_totals a on a.k=w.k left join expense_totals b on b.k=w.k;
 return result;
end $$;
revoke execute on function public.event_report_team_totals(uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function public.event_report_team_totals(uuid,uuid,text[]) to service_role;
commit;
