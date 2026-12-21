begin;
alter table public.tasks add column help_requested_at timestamptz,
 add column helper_id uuid references public.profiles(id);
create index tasks_help_event on public.tasks(event,help_requested_at desc) where status='stuck' and help_requested_at is not null;
alter table public.phone_push_outbox drop constraint phone_push_outbox_kind_check;
alter table public.phone_push_outbox add constraint phone_push_outbox_kind_check check(kind in ('task','announcement','help','help_claimed'));
create index phone_push_help_source_idx on public.phone_push_outbox(source) where kind in ('help','help_claimed');

create function public.in_help_team(e uuid,t text,u uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.memberships m
  where m.event=e and m."user"=u and m.status='approved' and m.role in ('organiser','lead','coordinator','gate')
   and (lower(btrim(m.team))=lower(btrim(t)) or (m.role='coordinator' and exists(
    select 1 from public.coordinator_team_requests c where c.event=e and c."user"=u and c.status='approved' and lower(btrim(c.team))=lower(btrim(t))
   ))));
$$;

create function public.reset_task_help()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='stuck' and new.assignee is not null then
  if tg_op='INSERT' then new.help_requested_at=clock_timestamp();new.helper_id=null;
  elsif old.help_requested_at is null or old.status is distinct from 'stuck' or new.assignee is distinct from old.assignee or new.team is distinct from old.team then
   new.help_requested_at=clock_timestamp();new.helper_id=null;
  end if;
 else
  new.help_requested_at=null;new.helper_id=null;
 end if;
 return new;
end $$;
create trigger task_help_reset before insert or update of status,assignee,team on public.tasks for each row execute function public.reset_task_help();

create or replace function public.phone_push_eligible(p_event uuid,p_source uuid,p_kind text,p_user uuid)
returns boolean language sql stable set search_path='' as $$
 select case when p_kind in ('help','help_claimed') then exists(
  select 1 from public.tasks t where t.id=p_source and t.event=p_event and t.status='stuck' and t.help_requested_at is not null
   and (p_kind='help')=(t.helper_id is null) and t.helper_id is distinct from p_user
   and (public.in_help_team(p_event,t.team,p_user) and t.assignee is distinct from p_user
        or p_kind='help_claimed' and t.assignee=p_user)
 ) else exists (
  select 1 from public.memberships m where m.event=p_event and m."user"=p_user and m.status='approved'
   and (
    (p_kind='task' and m.role<>'attendee' and exists(select 1 from public.tasks t where t.event=p_event and t.id=p_source and t.assignee=p_user))
    or (p_kind='announcement' and exists(
     select 1 from public.event_announcements a where a.event=p_event and a.id=p_source and a.author<>p_user and (
      (m.role='attendee' and exists(select 1 from public.registrations r where r.event=p_event and r."user"=p_user) and
       (a.audience='participants' or (a.audience='session' and exists(
        select 1 from public.workshop_bookings w where w.event=p_event and w.slot::text=a.target and w."user"=p_user and w.status='confirmed'))))
      or (a.audience='team' and m.role<>'attendee' and m.role<>'organiser' and
       (m.team=a.target or (m.role='coordinator' and exists(
        select 1 from public.coordinator_team_requests c where c.event=p_event and c."user"=p_user and c.status='approved' and c.team=a.target))))
     )
    ))
   )
 ) end;
$$;


create function public.queue_task_help()
returns trigger language plpgsql set search_path='' as $$
declare kind text;
begin
 if tg_op='UPDATE' then
  if new.help_requested_at is not distinct from old.help_requested_at and new.helper_id is not distinct from old.helper_id then return new; end if;
 end if;
 delete from public.phone_push_outbox where source=new.id and phone_push_outbox.kind in ('help','help_claimed');
 if new.help_requested_at is null then return new; end if;
 kind:=case when new.helper_id is null then 'help' else 'help_claimed' end;
 insert into public.phone_push_outbox(subscription,event,source,kind)
 select s.id,new.event,new.id,kind from public.memberships m
 join public.phone_push_subscriptions s on s.user_id=m."user"
 where m.event=new.event and m.status='approved' and public.phone_push_eligible(new.event,new.id,kind,s.user_id);
 return new;
end $$;
create trigger task_help_queue after insert or update of status,assignee,team,helper_id on public.tasks for each row execute function public.queue_task_help();

create function public.team_help_items(p_event uuid,p_actor uuid,p_task uuid)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(row.data order by row.time desc),'[]'::jsonb) from (
  select t.help_requested_at as time,
   jsonb_build_object('id',t.id,'title',t.title,'team',t.team,'requestedAt',t.help_requested_at,
    'requester',coalesce(p.full_name,'Teammate'),'helper',case when t.helper_id is null then null else coalesce(h.full_name,'Teammate') end,
    'helperIsMe',coalesce(t.helper_id=p_actor,false),'isMine',coalesce(t.assignee=p_actor,false),
    'canClaim',t.assignee is distinct from p_actor and public.in_help_team(t.event,t.team,p_actor)) as data
  from public.tasks t left join public.profiles p on p.id=t.assignee left join public.profiles h on h.id=t.helper_id
  where t.event=p_event and t.status='stuck' and t.help_requested_at is not null and (p_task is null or t.id=p_task)
   and exists(select 1 from public.memberships m where m.event=t.event and m."user"=p_actor and m.status='approved' and m.role in ('organiser','lead','coordinator','gate')
    and (m.role='organiser' or t.assignee=p_actor or public.in_help_team(t.event,t.team,p_actor)))
  order by t.help_requested_at desc,t.id limit 30
 ) row
$$;

create function public.respond_to_team_help(p_event uuid,p_actor uuid,p_task uuid,p_revision timestamptz,p_op text)
returns text language plpgsql set search_path='' as $$
declare task public.tasks%rowtype;
begin
 select * into task from public.tasks where id=p_task and event=p_event for update;
 if not found or task.status is distinct from 'stuck' or task.help_requested_at is null or task.help_requested_at is distinct from p_revision or
    task.assignee=p_actor or not public.in_help_team(p_event,task.team,p_actor) then return 'unavailable'; end if;
 if p_op='claim' then
  if task.helper_id=p_actor then return 'claimed'; end if;
  if task.helper_id is not null then return 'already_claimed'; end if;
  update public.tasks set helper_id=p_actor where id=task.id;
  return 'claimed';
 elsif p_op='release' then
  if task.helper_id is distinct from p_actor then return 'unavailable'; end if;
  update public.tasks set helper_id=null where id=task.id;
  return 'released';
 end if;
 return 'unavailable';
end $$;

drop function public.claim_phone_push();
create function public.claim_phone_push()
returns table(id uuid,claim uuid,attempts int,event uuid,kind text,source uuid,subscription uuid,endpoint text,p256dh text,auth_secret text,eligible boolean)
language sql set search_path='' as $$
 with purge as (
  delete from public.phone_push_outbox o where o.expires<=now() or (o.attempts>=3 and o.due<=now()) returning o.id
 ), next as (
  select o.id from public.phone_push_outbox o
  where o.expires>now() and o.due<=now() and o.attempts<3
  order by o.due,o.id limit 20 for update skip locked
 ), leased as (
  update public.phone_push_outbox o set claim=gen_random_uuid(),attempts=o.attempts+1,due=now()+interval '2 minutes'
  from next where o.id=next.id returning o.*
 )
 select l.id,l.claim,l.attempts,l.event,l.kind,l.source,l.subscription,s.endpoint,s.p256dh,s.auth_secret,
 public.phone_push_eligible(l.event,l.source,l.kind,s.user_id)
 from leased l join public.phone_push_subscriptions s on s.id=l.subscription
$$;

revoke all on function public.in_help_team(uuid,text,uuid),public.reset_task_help(),public.queue_task_help(),public.team_help_items(uuid,uuid,uuid),public.respond_to_team_help(uuid,uuid,uuid,timestamptz,text),public.claim_phone_push() from public,anon,authenticated;
grant execute on function public.in_help_team(uuid,text,uuid),public.reset_task_help(),public.queue_task_help(),public.team_help_items(uuid,uuid,uuid),public.respond_to_team_help(uuid,uuid,uuid,timestamptz,text),public.claim_phone_push() to service_role;
commit;
