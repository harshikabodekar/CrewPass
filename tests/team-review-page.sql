begin;
do $$
declare org uuid:=gen_random_uuid(); lead uuid:=gen_random_uuid(); coord uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); e2 uuid:=gen_random_uuid(); x jsonb; before_at timestamptz; before_id uuid; seen uuid[]:='{}'; blocked boolean:=false;
begin
 insert into auth.users(id) values(org),(lead),(coord),(other);
 insert into public.profiles(id,full_name,email) select id,'QA',id||'@example.test' from auth.users where id in(org,lead,coord,other);
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains) values(e,'QA',current_date,'Hall','{any}','{}'),(e2,'Other',current_date,'Hall','{any}','{}');
 insert into public.memberships(id,event,"user",role,status,team) values(gen_random_uuid(),e,org,'organiser','approved','Core'),(gen_random_uuid(),e,lead,'lead','approved','Stage'),(gen_random_uuid(),e,coord,'coordinator','approved','Design'),(gen_random_uuid(),e2,other,'organiser','approved','Core');
 insert into public.coordinator_team_requests(event,"user",team,reason,status) values(e,coord,'Stage','QA','approved');
 insert into public.team_reviews(event,team,author,author_name,body,created_at) select e,case when i<=1001 then 'Stage' else 'Design' end,org,'QA Organizer','Fixture','2030-01-01T00:00:00Z'::timestamptz from generate_series(1,1205) i;
 insert into public.team_reviews(event,team,author,author_name,body) values(e2,'Stage',other,'Other','Other event');
 set local role service_role;
 x:=public.team_review_page(e,lead,'Design',null,null);assert jsonb_array_length(x)=0;
 x:=public.team_review_page(e,coord,'Stage',null,null);assert jsonb_array_length(x)=51;
 x:=public.team_review_page(e,coord,'Design',null,null);assert jsonb_array_length(x)=51;
 begin perform public.team_review_page(e,other,null,null,null);exception when raise_exception then blocked:=true;end;assert blocked;
 assert not has_function_privilege('authenticated','public.team_review_page(uuid,uuid,text,timestamptz,uuid)','EXECUTE');
 loop
  x:=public.team_review_page(e,org,null,before_at,before_id);exit when jsonb_array_length(x)=0;
  for i in 0..least(49,jsonb_array_length(x)-1) loop
   before_id:=(x->i->>'id')::uuid;before_at:=(x->i->>'created_at')::timestamptz;
   assert not before_id=any(seen);seen:=array_append(seen,before_id);
  end loop;exit when jsonb_array_length(x)<=50;
 end loop;
 assert cardinality(seen)=1205;
 reset role;
end $$;
rollback;

