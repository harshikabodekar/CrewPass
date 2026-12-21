begin;
create table public.phone_push_subscriptions(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null unique check(length(endpoint) between 16 and 2048),
 p256dh text not null check(length(p256dh)=87),
 auth_secret text not null check(length(auth_secret)=22),
 created_at timestamptz not null default now()
);
create index on public.phone_push_subscriptions(user_id);
create table public.phone_push_outbox(
 id uuid primary key default gen_random_uuid(),
 subscription uuid not null references public.phone_push_subscriptions(id) on delete cascade,
 event uuid not null references public.events(id) on delete cascade,
 source uuid not null,
 kind text not null check(kind in ('task','announcement')),
 due timestamptz not null default now(),
 expires timestamptz not null default now()+interval '1 hour',
 attempts int not null default 0,
 claim uuid
);
create index on public.phone_push_outbox(due,id);
alter table public.phone_push_subscriptions enable row level security;
alter table public.phone_push_outbox enable row level security;
revoke all on public.phone_push_subscriptions,public.phone_push_outbox from public,anon,authenticated;
grant select,insert,update,delete on public.phone_push_subscriptions,public.phone_push_outbox to service_role;

create function public.phone_push_subscribe(p_user uuid,p_endpoint text,p_key text,p_auth text)
returns boolean language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,41253));
 if not exists(select 1 from public.phone_push_subscriptions where user_id=p_user and endpoint=p_endpoint)
  and (select count(*) from public.phone_push_subscriptions where user_id=p_user)>=5 then return false; end if;
 insert into public.phone_push_subscriptions(user_id,endpoint,p256dh,auth_secret) values(p_user,p_endpoint,p_key,p_auth)
  on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_secret=excluded.auth_secret
  where phone_push_subscriptions.user_id=p_user;
 return found;
end $$;

create function public.phone_push_eligible(p_event uuid,p_source uuid,p_kind text,p_user uuid)
returns boolean language sql stable set search_path='' as $$
 select exists (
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
 );
$$;

create function public.enqueue_phone_push()
returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='tasks' then
  if new.assignee is null then return new; end if;
  if tg_op='UPDATE' then if old.assignee is not distinct from new.assignee then return new; end if; end if;
  insert into public.phone_push_outbox(subscription,event,source,kind)
   select s.id,new.event,new.id,'task' from public.phone_push_subscriptions s
   where s.user_id=new.assignee and public.phone_push_eligible(new.event,new.id,'task',s.user_id);
 else
  insert into public.phone_push_outbox(subscription,event,source,kind)
   select s.id,new.event,new.id,'announcement' from public.memberships m
   join public.phone_push_subscriptions s on s.user_id=m."user"
   where m.event=new.event and m.status='approved' and public.phone_push_eligible(new.event,new.id,'announcement',s.user_id);
 end if;
 return new;
end $$;
create trigger phone_push_task after insert or update of assignee on public.tasks for each row execute function public.enqueue_phone_push();
create trigger phone_push_announcement after insert on public.event_announcements for each row execute function public.enqueue_phone_push();

create function public.claim_phone_push()
returns table(id uuid,claim uuid,attempts int,event uuid,kind text,subscription uuid,endpoint text,p256dh text,auth_secret text,eligible boolean)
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
 select l.id,l.claim,l.attempts,l.event,l.kind,l.subscription,s.endpoint,s.p256dh,s.auth_secret,
 public.phone_push_eligible(l.event,l.source,l.kind,s.user_id)
 from leased l join public.phone_push_subscriptions s on s.id=l.subscription
$$;
revoke all on function public.phone_push_subscribe(uuid,text,text,text),public.phone_push_eligible(uuid,uuid,text,uuid),public.enqueue_phone_push(),public.claim_phone_push() from public,anon,authenticated;
grant execute on function public.phone_push_subscribe(uuid,text,text,text),public.phone_push_eligible(uuid,uuid,text,uuid),public.enqueue_phone_push(),public.claim_phone_push() to service_role;
commit;
