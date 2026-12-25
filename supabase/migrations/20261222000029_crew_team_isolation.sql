begin;
-- Authenticated role must be rechecked in database for every detailed read.
create function public.crew_task_visible(p_event uuid,p_actor uuid,p_team text,p_assignee uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.memberships m
  where m.event=p_event and m."user"=p_actor and m.status='approved'
  and (m.role='organiser' or (m.role in ('lead','coordinator','volunteer','gate') and
   (p_assignee=p_actor or (coalesce(btrim(m.team),'')<>'' and lower(btrim(m.team))=lower(btrim(p_team)))
    or (m.role in ('coordinator','volunteer') and exists(select 1 from public.coordinator_team_requests x
     where x.event=p_event and x."user"=p_actor and x.status='approved' and lower(btrim(x.team))=lower(btrim(p_team))))))))
$$;
revoke all on function public.crew_task_visible(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.crew_task_visible(uuid,uuid,text,uuid) to service_role;

-- The session-bound helpers expose only a boolean, cannot be used with a
-- client-supplied actor, and allow RLS to check private secondary-team rows.
create function public.crew_task_session_visible(p_event uuid,p_team text,p_assignee uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.crew_task_visible(p_event,auth.uid(),p_team,p_assignee)
$$;
create function public.crew_message_session_visible(p_event uuid,p_task uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.tasks t where t.event=p_event and t.id=p_task and public.crew_task_visible(t.event,auth.uid(),t.team,t.assignee))
$$;
revoke all on function public.crew_task_session_visible(uuid,text,uuid), public.crew_message_session_visible(uuid,uuid) from public,anon;
grant execute on function public.crew_task_session_visible(uuid,text,uuid), public.crew_message_session_visible(uuid,uuid) to authenticated;
drop policy crew_tasks on public.tasks;
create policy crew_tasks on public.tasks for select to authenticated using(public.crew_task_session_visible(event,team,assignee));
drop policy crew_chat on public.messages;
create policy crew_chat on public.messages for select to authenticated using(public.crew_message_session_visible(event,task));

create function public.scoped_state_tasks_page(p_event uuid,p_actor uuid,p_after uuid)
returns table(id uuid,event uuid,team text,title text,description text,assignee uuid,due_at timestamptz,status text)
language sql stable set search_path='' as $$
 select t.id,t.event,t.team,t.title,t.description,t.assignee,t.due_at,t.status
 from public.tasks t where t.event=p_event and (p_after is null or t.id>p_after)
  and public.crew_task_visible(t.event,p_actor,t.team,t.assignee)
 order by t.id limit 101
$$;
create function public.scoped_state_messages_page(p_event uuid,p_actor uuid,p_before_created timestamptz,p_before_id uuid)
returns table(id uuid,event uuid,task uuid,author uuid,body text,created_at timestamptz)
language sql stable set search_path='' as $$
 select m.id,m.event,m.task,m.author,m.body,m.created_at from public.messages m
 join public.tasks t on t.id=m.task and t.event=m.event
 where m.event=p_event and public.crew_task_visible(t.event,p_actor,t.team,t.assignee)
 and (p_before_id is null or (coalesce(m.created_at,'-infinity'::timestamptz),m.id)<(coalesce(p_before_created,'-infinity'::timestamptz),p_before_id))
 order by coalesce(m.created_at,'-infinity'::timestamptz) desc,m.id desc limit 101
$$;
create function public.scoped_crew_memberships(p_event uuid,p_actor uuid)
returns setof public.memberships language sql stable set search_path='' as $$
 with actor as (select role,team from public.memberships where event=p_event and "user"=p_actor and status='approved' and role in ('organiser','lead','coordinator','volunteer','gate')),
 actor_teams as (
  select lower(btrim(team)) k from actor where coalesce(btrim(team),'')<>''
  union select lower(btrim(x.team)) from public.coordinator_team_requests x cross join actor a where x.event=p_event and x."user"=p_actor and x.status='approved' and a.role in ('coordinator','volunteer')
 )
 select m.* from public.memberships m cross join actor a where m.event=p_event and m.role<>'attendee'
 and ((a.role='organiser' and m.status in ('approved','pending')) or
  (m.status='approved' and (m."user"=p_actor or lower(btrim(m.team)) in (select k from actor_teams) or
  (m.role in ('coordinator','volunteer') and exists(select 1 from public.coordinator_team_requests x where x.event=p_event and x."user"=m."user" and x.status='approved' and lower(btrim(x.team)) in (select k from actor_teams))))))
 order by m.id
$$;
create function public.crew_event_summary(p_event uuid,p_actor uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare result jsonb;
begin
 if not exists(select 1 from public.memberships m where m.event=p_event and m."user"=p_actor and m.status='approved' and m.role in ('organiser','lead','coordinator','volunteer','gate')) then raise exception 'Forbidden';end if;
 with totals as (select min(btrim(t.team)) team,count(*) total,count(*) filter(where status='done') done,count(*) filter(where status='stuck') stuck from public.tasks t where event=p_event and coalesce(btrim(t.team),'')<>'' group by lower(btrim(t.team)))
 select coalesce(jsonb_agg(to_jsonb(totals) order by team),'[]'::jsonb) into result from totals;
 return jsonb_build_object('teams',result,'visible', (select count(*) from public.tasks t where t.event=p_event and public.crew_task_visible(t.event,p_actor,t.team,t.assignee)));
end $$;
revoke execute on function public.scoped_state_tasks_page(uuid,uuid,uuid),public.scoped_state_messages_page(uuid,uuid,timestamptz,uuid),public.scoped_crew_memberships(uuid,uuid),public.crew_event_summary(uuid,uuid) from public,anon,authenticated;
grant execute on function public.scoped_state_tasks_page(uuid,uuid,uuid),public.scoped_state_messages_page(uuid,uuid,timestamptz,uuid),public.scoped_crew_memberships(uuid,uuid),public.crew_event_summary(uuid,uuid) to service_role;
-- Enforce the same object permission on comments, not just the route.
create or replace function public.save_task_comment_retryable(p_event uuid,p_task uuid,p_author uuid,p_body text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing public.messages%rowtype; saved_id uuid;
begin
 if not exists(select 1 from public.tasks t where t.event=p_event and t.id=p_task and public.crew_task_visible(t.event,p_author,t.team,t.assignee)) then raise exception 'Forbidden';end if;
 if p_request_id is null or p_body is null or btrim(p_body)='' or char_length(p_body)>800 then raise exception 'Invalid comment';end if;
 insert into public.messages(id,event,task,author,body,request_id) values(gen_random_uuid(),p_event,p_task,p_author,p_body,p_request_id)
 on conflict(event,author,request_id) do nothing returning id into saved_id;
 if saved_id is not null then return jsonb_build_object('status','ok','id',saved_id);end if;
 select * into existing from public.messages m where m.event=p_event and m.author=p_author and m.request_id=p_request_id;
 if not found then raise exception 'Comment receipt unavailable';end if;
 if existing.task is distinct from p_task or existing.body is distinct from p_body then return jsonb_build_object('status','conflict');end if;
 return jsonb_build_object('status','ok','id',existing.id);
end $$;
revoke execute on function public.save_task_comment_retryable(uuid,uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.save_task_comment_retryable(uuid,uuid,uuid,text,uuid) to service_role;
commit;

