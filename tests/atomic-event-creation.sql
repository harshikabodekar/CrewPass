-- Disposable QA only: inject a failure AFTER the event insert.
begin;
create function public.qa_fail_owner_membership() returns trigger language plpgsql as $$
begin
 if exists(select 1 from public.events where id=new.event and name='QA force membership failure') then raise exception 'QA owner insert failure';end if;
 return new;
end $$;
create trigger qa_fail_owner_membership before insert on public.memberships for each row execute function public.qa_fail_owner_membership();
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); bad_req uuid:=gen_random_uuid(); event_id uuid; result jsonb;
 p jsonb:=jsonb_build_object('full_name','QA Organizer','email','qa@example.test','phone','+919876543210');
 e jsonb:=jsonb_build_object('name','QA event','venue','Hall','date',current_date,'start_time','10:00','experience',jsonb_build_object('description','QA test','logo','synthetic'),'verification_methods',jsonb_build_array('any'),'allowed_email_domains','[]'::jsonb,'teams',jsonb_build_array('Core'));
begin
 insert into auth.users(id) values(a),(b);
 set local role service_role;
 result:=public.create_event_with_owner(a,req,repeat('a',64),p,e);
 assert result->>'status'='ok';
 event_id:=(result->>'id')::uuid;
 assert public.create_event_with_owner(a,req,repeat('a',64),p,e)=result;
 assert public.create_event_with_owner(a,req,repeat('b',64),p,e)->>'status'='conflict';
 assert (select count(*) from public.events where owner_id=a)=1;
 assert exists(select 1 from public.memberships where event=event_id and "user"=a and role='organiser' and status='approved');
 begin
  perform public.create_event_with_owner(b,bad_req,repeat('a',64),p,jsonb_set(e,'{name}','"QA force membership failure"'));
  raise exception 'expected failure';
 exception when raise_exception then if sqlerrm<>'QA owner insert failure' then raise; end if;end;
 assert not exists(select 1 from public.events where owner_id=b);
 assert not exists(select 1 from public.profiles where id=b);
 assert not exists(select 1 from public.event_creation_attempts where actor=b);
 assert not has_function_privilege('authenticated','public.create_event_with_owner(uuid,uuid,text,jsonb,jsonb)','EXECUTE');
 reset role;
end $$;
rollback;

