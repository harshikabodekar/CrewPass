begin;
create table if not exists public.guest_invites(
 id uuid primary key,
 event uuid not null references public.events(id) on delete cascade,
 created_by uuid not null references public.profiles(id),
 title text not null check(char_length(title) between 1 and 80),
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null,
 max_uses integer not null check(max_uses between 1 and 500),
 uses integer not null default 0 check (uses >= 0 and uses <= max_uses),
 revoked_at timestamptz
);
create index if not exists guest_invites_event_idx on public.guest_invites(event);
alter table public.guest_invites enable row level security;
revoke all on table public.guest_invites from public,anon,authenticated;
grant select,insert,update on table public.guest_invites to service_role;
alter table public.registrations add column if not exists guest_invite uuid references public.guest_invites(id) on delete set null;
create or replace function public.redeem_guest_invite(e uuid,attendee uuid,invite_hash text,verification_method text,photo_path text)
returns void language plpgsql set search_path=public as $$
declare
 selected public.guest_invites%rowtype;
 participant_email text;
 event_row public.events%rowtype;
 pricing jsonb;
 domain text;
begin
 select * into event_row from public.events where id=e for share;
 select lower(email) into participant_email from public.profiles where id=attendee;
 domain := split_part(coalesce(participant_email,''),'@',2);
 pricing := event_row.experience->'pricing';
 if domain='' or not found or event_row.id is null
    or not ('any'=any(event_row.verification_methods) or domain=any(event_row.allowed_email_domains)) then
  raise exception 'Registration is not available';
 end if;
 if coalesce(pricing->>'mode','free')<>'free'
    and not (coalesce(pricing->>'mode','')='mixed' and coalesce((pricing->'studentDomains') ? domain,false)) then
  raise exception 'Paid registration is not available';
 end if;
 select * into selected from public.guest_invites where event=e and token_hash=invite_hash for update;
 if not found or selected.revoked_at is not null or selected.expires_at<=clock_timestamp() or selected.uses>=selected.max_uses then
  raise exception 'Guest invite is unavailable';
 end if;
 insert into public.memberships(id,event,"user",role,status)
 values(gen_random_uuid(),e,attendee,'attendee','approved') on conflict(event,"user") do nothing;
 perform 1 from public.memberships where event=e and "user"=attendee and role='attendee' and status='approved' for update;
 if not found then raise exception 'Guest invite cannot change roles'; end if;
 insert into public.registrations(id,event,"user",method,selfie_path,consent_at,guest_invite)
 values(gen_random_uuid(),e,attendee,verification_method,photo_path,clock_timestamp(),selected.id);
 update public.guest_invites set uses=uses+1 where id=selected.id;
end $$;
revoke all on function public.redeem_guest_invite(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.redeem_guest_invite(uuid,uuid,text,text,text) to service_role;
commit;