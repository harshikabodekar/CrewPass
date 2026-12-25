-- Disposable Postgres only: more than a REST page of tasks and expenses.
do $$
declare e uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid(); result jsonb;
begin
 insert into auth.users values(actor),(stranger);
 insert into public.profiles(id,full_name,email) values(actor,'QA Organizer','organizer@example.test'),(stranger,'QA Other','other@example.test');
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains) values(e,'QA event',current_date,'Hall','{any}','{}'),(other,'Other',current_date,'Hall','{any}','{}');
 insert into public.memberships(id,event,"user",role,status) values(gen_random_uuid(),e,actor,'organiser','approved'),(gen_random_uuid(),other,stranger,'organiser','approved');
 insert into public.tasks(id,event,title,team,status) select gen_random_uuid(),e,'Fixture','Stage',case when i<=1001 then 'done' else 'assigned' end from generate_series(1,1205) i;
 insert into public.tasks(id,event,title,team,status) values(gen_random_uuid(),other,'Other task','Stage','done');
 insert into public.expense_entries(event,submitted_by,title,team,store_name,amount_paise) select e,actor,'Bill',' stage ','Store',125 from generate_series(1,1205);
 insert into public.expense_entries(event,submitted_by,title,team,store_name,amount_paise) values(other,stranger,'Other','Stage','Store',999);
 set local role service_role;
 result:=public.event_report_team_totals(e,actor,array['Stage','Core']);
 assert jsonb_array_length(result)=2;
 assert result->0=jsonb_build_object('team','Stage','tasks',1205,'done',1001,'expenseCount',1205,'expensePaise',150625);
 assert result->1=jsonb_build_object('team','Core','tasks',0,'done',0,'expenseCount',0,'expensePaise',0);
 assert not has_function_privilege('authenticated','public.event_report_team_totals(uuid,uuid,text[])','EXECUTE');
 assert has_function_privilege('service_role','public.event_report_team_totals(uuid,uuid,text[])','EXECUTE');
 begin
  perform public.event_report_team_totals(e,stranger,array['Stage']);
  raise exception 'Unexpected cross-event access';
 exception when raise_exception then if sqlerrm<>'Forbidden' then raise;end if;
 end;
 reset role;
end $$;
