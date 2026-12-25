do $$
declare e uuid:=gen_random_uuid(); e2 uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); lead uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); path text; id uuid; failure boolean:=false;
begin
 insert into auth.users(id) values(u),(lead),(other);
 insert into public.profiles(id,full_name,email) select a.id,'QA',a.id||'@example.test' from auth.users a where a.id=any(array[u,lead,other]);
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains,experience) values(e,'QA',current_date,'Hall','{any}','{}','{}'),(e2,'Restricted',current_date,'Hall','{college}','{blocked.example.test}','{"accessMode":"domains"}');
 insert into public.memberships(id,event,"user",role,status,team) values(gen_random_uuid(),e,lead,'lead','approved','Stage');
 path:=e::text||'/'||gen_random_uuid()||'.jpg';
 set local role service_role;
 id:=public.register_attendee(e,u,path,null);
 assert id is not null;
 assert public.register_attendee(e,u,path,null)=id;
 assert (select count(*) from public.registrations r where r.event=e and r."user"=u)=1;
 assert (select count(*) from public.memberships m where m.event=e and m."user"=u)=1;
 begin perform public.register_attendee(e,u,e::text||'/'||gen_random_uuid()||'.jpg',null);raise exception 'expected duplicate';exception when unique_violation then null;end;
 begin perform public.register_attendee(e2,other,e2::text||'/'||gen_random_uuid()||'.jpg',null);exception when raise_exception then failure:=true;end;
 assert failure;
 assert not exists(select 1 from public.memberships m where m.event=e2 and m."user"=other);
 assert not exists(select 1 from public.registrations r where r.event=e2 and r."user"=other);
 failure:=false;
 begin perform public.register_attendee(e,lead,e::text||'/'||gen_random_uuid()||'.jpg',null);exception when raise_exception then failure:=true;end;
 assert failure;assert not exists(select 1 from public.registrations r where r.event=e and r."user"=lead);
 assert not has_function_privilege('authenticated','public.register_attendee(uuid,uuid,text,date[])','EXECUTE');
 reset role;
end $$;

