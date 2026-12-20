begin;
alter table public.schedule_items add column if not exists capacity integer check(capacity between 1 and 7000);
create table public.workshop_bookings(
 id uuid primary key default gen_random_uuid(),
 event uuid not null references public.events,
 slot uuid not null references public.schedule_items on delete cascade,
 "user" uuid not null references public.profiles,
 status text not null check(status in ('confirmed','waitlist')),
 created_at timestamptz not null default now(),
 unique(slot,"user")
);
create index workshop_bookings_event_user on public.workshop_bookings(event,"user");
alter table public.workshop_bookings enable row level security;
revoke all on public.workshop_bookings from public,anon,authenticated;
grant select,insert,update,delete on public.workshop_bookings to service_role;
create function public.update_workshop(e uuid,s uuid,actor uuid,op text,seats integer default null)
returns text language plpgsql set search_path='' as $$
declare
 event_slot public.schedule_items%rowtype;
 member_role text;
 previous text;
 outcome text;
begin
 select role into member_role from public.memberships where event=e and "user"=actor and status='approved';
 select * into event_slot from public.schedule_items where id=s and event=e for update;
 if not found then raise exception 'Unknown workshop'; end if;
 if op='capacity' then
  if member_role is distinct from 'organiser' or seats is null or seats not between 1 and 7000 then raise exception 'Invalid capacity'; end if;
  if seats < (select count(*) from public.workshop_bookings where slot=s and status='confirmed') then raise exception 'Capacity is below the confirmed count'; end if;
  update public.schedule_items set capacity=seats where id=s and event=e;
  update public.workshop_bookings set status='confirmed' where id in (
   select id from public.workshop_bookings where slot=s and status='waitlist' order by created_at,id
   limit greatest(0,seats-(select count(*) from public.workshop_bookings where slot=s and status='confirmed'))
  );
  return 'saved';
 end if;
 if member_role is distinct from 'attendee' or not exists(select 1 from public.registrations where event=e and "user"=actor) or event_slot.capacity is null or event_slot.starts_at<=now() then raise exception 'Booking not available'; end if;
 select status into previous from public.workshop_bookings where slot=s and "user"=actor;
 if op='book' then
  if previous is not null then return previous; end if;
  outcome:=case when (select count(*) from public.workshop_bookings where slot=s and status='confirmed')<event_slot.capacity then 'confirmed' else 'waitlist' end;
  insert into public.workshop_bookings(event,slot,"user",status) values(e,s,actor,outcome);
  return outcome;
 elsif op='cancel' then
  delete from public.workshop_bookings where slot=s and "user"=actor;
  if previous='confirmed' then
   update public.workshop_bookings set status='confirmed' where id=(select id from public.workshop_bookings where slot=s and status='waitlist' order by created_at,id limit 1);
  end if;
  return 'cancelled';
 end if;
 raise exception 'Invalid booking action';
end $$;
revoke execute on function public.update_workshop(uuid,uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.update_workshop(uuid,uuid,uuid,text,integer) to service_role;
commit;
