do $$
declare e uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid(); s uuid:=gen_random_uuid();
begin
 insert into auth.users values(a),(b),(owner_id);
 insert into public.profiles(id,full_name,email) values(a,'Test Person A','a@example.test'),(b,'Test Person B','b@example.test'),(owner_id,'Test Organizer','owner@example.test');
 insert into public.events(id,name,venue,date,verification_methods,allowed_email_domains) values(e,'Workshop fixture','Test venue',current_date+1,'{any}','{}');
 insert into public.memberships(id,event,"user",role,status) values(gen_random_uuid(),e,a,'attendee','approved'),(gen_random_uuid(),e,b,'attendee','approved'),(gen_random_uuid(),e,owner_id,'organiser','approved');
 insert into public.registrations(id,event,"user",method,consent_at) values(gen_random_uuid(),e,a,'any',now()),(gen_random_uuid(),e,b,'any',now());
 insert into public.schedule_items(id,event,title,team,venue,starts_at,ends_at) values(s,e,'Fixture session','Entry','Lab',now()+interval '1 day',now()+interval '25 hours');
 assert not has_function_privilege('authenticated','public.update_workshop(uuid,uuid,uuid,text,integer)','execute');
 assert public.update_workshop(e,s,owner_id,'capacity',1)='saved';
 assert public.update_workshop(e,s,a,'book')='confirmed';
 assert public.update_workshop(e,s,a,'book')='confirmed';
 assert public.update_workshop(e,s,b,'book')='waitlist';
 assert public.update_workshop(e,s,a,'cancel')='cancelled';
 assert (select status from public.workshop_bookings where slot=s and "user"=b)='confirmed';
 begin
  perform public.update_workshop(e,s,a,'capacity',5);
  raise exception 'attendee capacity update was allowed' using errcode='XX000';
 exception when raise_exception then null;
 end;
end $$;
