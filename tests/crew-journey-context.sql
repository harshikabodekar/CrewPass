begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); e2 uuid:=gen_random_uuid(); response jsonb; i integer;
begin
 insert into auth.users(id) values(a),(b);
 insert into public.profiles(id,full_name,email) values(a,'QA A','a@example.test'),(b,'QA B','b@example.test');
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains) values(e,'Event',current_date,'Hall','{any}','{}'),(e2,'Other',current_date,'Hall','{any}','{}');
 insert into public.memberships(id,event,"user",role,status,team) values(gen_random_uuid(),e,a,'attendee','approved','Audience'),(gen_random_uuid(),e,b,'attendee','approved','Audience'),(gen_random_uuid(),e2,a,'attendee','approved','Audience');
 insert into public.registrations(id,event,"user",selfie_path,method,consent_at) values(gen_random_uuid(),e,a,'a.jpg','any',now()),(gen_random_uuid(),e,b,'b.jpg','any',now()),(gen_random_uuid(),e2,a,'private.jpg','any',now());
 set local role service_role;
 response:=public.reserve_crew_journey_request(a,e,'pass');
 assert (response->>'allowed')::boolean;
 assert jsonb_array_length(response#>'{context,memberships}')=1;
 assert response#>>'{context,memberships,0,user}'=a::text;
 assert response#>>'{context,memberships,0,event}'=e::text;
 assert response#>>'{context,registrations,0,selfie_path}'='a.jpg';
 assert response#>>'{context,profiles,0,id}'=a::text;
 assert not response::text like '%private.jpg%' and not response::text like '%b.jpg%';
 response:=public.reserve_crew_journey_request(a,e,'scan');
 assert jsonb_array_length(response#>'{context,profiles}')=0 and jsonb_array_length(response#>'{context,registrations}')=0;
 for i in 1..20 loop assert (public.reserve_crew_journey_request(a,e,'register')->>'allowed')::boolean;end loop;
 response:=public.reserve_crew_journey_request(a,e,'register');
 assert not (response->>'allowed')::boolean and not response?'context';
 assert not has_function_privilege('authenticated','public.reserve_crew_journey_request(uuid,uuid,text)','execute');
 reset role;
end $$;
rollback;
