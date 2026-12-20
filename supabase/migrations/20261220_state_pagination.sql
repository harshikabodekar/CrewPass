begin;
-- Bounded state reads ordered by immutable keys. NULL message timestamps
-- (allowed by the original schema) sort last and still have a stable tie-breaker.
create index if not exists tasks_state_event_keyset on public.tasks(event,id) include(status,assignee);
create index if not exists messages_state_event_keyset on public.messages(event,(coalesce(created_at,'-infinity'::timestamptz)) desc,id desc);
create or replace function public.state_tasks_page(p_event uuid,p_after uuid)
returns table(id uuid,event uuid,team text,title text,description text,assignee uuid,due_at timestamptz,status text)
language sql stable set search_path='' as $$
 select t.id,t.event,t.team,t.title,t.description,t.assignee,t.due_at,t.status
 from public.tasks t
 where t.event=p_event and (p_after is null or t.id>p_after)
 order by t.id limit 101
$$;
create or replace function public.state_messages_page(p_event uuid,p_before_created timestamptz,p_before_id uuid)
returns table(id uuid,event uuid,task uuid,author uuid,body text,created_at timestamptz)
language sql stable set search_path='' as $$
 select m.id,m.event,m.task,m.author,m.body,m.created_at from public.messages m
 where m.event=p_event and
  (p_before_id is null or (coalesce(m.created_at,'-infinity'::timestamptz),m.id)<(coalesce(p_before_created,'-infinity'::timestamptz),p_before_id))
 order by coalesce(m.created_at,'-infinity'::timestamptz) desc,m.id desc limit 101
$$;
create or replace function public.state_task_counts(p_event uuid,p_actor uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('total',count(*),'done',count(*) filter(where t.status='done'),
 'mine',count(*) filter(where t.assignee=p_actor))
 from public.tasks t where t.event=p_event
$$;
revoke execute on function public.state_tasks_page(uuid,uuid),public.state_messages_page(uuid,timestamptz,uuid),public.state_task_counts(uuid,uuid) from public,anon,authenticated;
grant execute on function public.state_tasks_page(uuid,uuid),public.state_messages_page(uuid,timestamptz,uuid),public.state_task_counts(uuid,uuid) to service_role;
commit;
