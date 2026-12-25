begin;
create or replace function public.enforce_attendee_access() returns trigger language plpgsql set search_path='' as $$
declare access_mode text;
 config public.events%rowtype;
 verified_domain text;
begin
 select * into config from public.events where id=new.event for share;
 select split_part(lower(email),'@',2) into verified_domain from public.profiles where id=new."user";
 if config.id is null or coalesce(verified_domain,'')='' then raise exception 'Registration is not available'; end if;
 -- Fail closed when concurrent or legacy event metadata disagrees.
 access_mode:=config.experience->>'accessMode';
 if access_mode is not null and access_mode not in ('any','domains','invite') then raise exception 'Registration is not available'; end if;
 if access_mode is distinct from 'invite' then
  if access_mode='domains' or coalesce(cardinality(config.allowed_email_domains),0)>0 or not coalesce('any'=any(config.verification_methods),false) then access_mode:='domains'; else access_mode:='any'; end if;
 end if;
 if access_mode='invite' then
  if new.guest_invite is null or not exists(
   select 1 from public.guest_invites i where i.id=new.guest_invite and i.event=new.event and i.revoked_at is null and i.expires_at>clock_timestamp() and i.uses<i.max_uses
  ) then raise exception 'An active guest invite is required'; end if;
 end if;
 if access_mode='domains' or coalesce(cardinality(config.allowed_email_domains),0)>0 then
  if not coalesce(verified_domain=any(config.allowed_email_domains),false) then raise exception 'An approved email domain is required'; end if;
 end if;
 if coalesce(config.experience->'pricing'->>'mode','free')<>'free'
    and not (coalesce(config.experience->'pricing'->>'mode','')='mixed' and coalesce((config.experience->'pricing'->'studentDomains') ? verified_domain,false)) then
  raise exception 'Paid registration is not available';
 end if;
 return new;
end $$;
revoke execute on function public.enforce_attendee_access() from public,anon,authenticated;
commit;
