begin;
create index expense_entries_event_page on public.expense_entries(event,created_at desc,id desc);
create index expense_entries_submitter_page on public.expense_entries(event,submitted_by,created_at desc,id desc);
create index expense_entries_team_page on public.expense_entries(event,team,created_at desc,id desc);
create function public.expense_history_page(p_event uuid,p_actor uuid,p_team text,p_before timestamptz,p_before_id uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare role_name text; payload jsonb;
begin
 select m.role into role_name from public.memberships m where m.event=p_event and m."user"=p_actor and m.status='approved';
 if role_name is null or role_name not in ('organiser','lead','coordinator') then raise exception 'Forbidden'; end if;
 if (p_before is null)<>(p_before_id is null) or char_length(p_team)>120 then raise exception 'Invalid expense page';end if;
 with scope as not materialized (
  select * from public.expense_entries e where e.event=p_event and (role_name='organiser' or e.submitted_by=p_actor)
 ), filtered as not materialized (
  select * from scope s where p_team is null or s.team=p_team
 ), page as (
  select id,title,team,store_name,amount_paise,created_at,receipt_path is not null "hasReceipt",payment_path is not null "hasPayment"
  from filtered where p_before is null or (created_at,id)<(p_before,p_before_id)
  order by created_at desc,id desc limit 51
 ), totals as (select count(*) n,coalesce(sum(amount_paise),0) paise from filtered),
 labels as (select distinct team from scope order by team limit 100)
 select jsonb_build_object('entries',(select coalesce(jsonb_agg(to_jsonb(page) order by created_at desc,id desc),'[]'::jsonb) from page),
  'totalCount',totals.n,'totalPaise',totals.paise,'teams',(select coalesce(jsonb_agg(team order by team),'[]'::jsonb) from labels))
 into payload from totals;
 return payload;
end $$;
revoke execute on function public.expense_history_page(uuid,uuid,text,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.expense_history_page(uuid,uuid,text,timestamptz,uuid) to service_role;
commit;

