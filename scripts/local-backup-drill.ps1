param([switch]$Disposable)
$ErrorActionPreference='Stop'
if(!$Disposable){throw 'Explicit -Disposable arm required; use disposable synthetic data only.'}
$root=(Resolve-Path '.').Path
if(Test-Path (Join-Path $root '.git')){throw 'Use a fixture copy without .git or environment files.'}
if(Get-ChildItem -LiteralPath $root -Force -File | Where-Object Name -Match '^\.env($|\.(local|development|production)(\.|$))'){throw 'Environment files forbidden in fixture checkout.'}
$n='crewpass-restore-'+[guid]::NewGuid().ToString('n').Substring(0,12)
docker run --name $n --network none --rm -d -e POSTGRES_HOST_AUTH_METHOD=trust --mount "type=bind,source=$root\supabase,target=/qa/supabase,readonly" --mount "type=bind,source=$root\tests,target=/qa/tests,readonly" postgres:16 | Out-Null
if($LASTEXITCODE -ne 0){throw 'Could not start isolated database'}
try{
 for($i=0;$i -lt 40;$i++){docker exec $n pg_isready -U postgres 2>$null|Out-Null;if($LASTEXITCODE -eq 0){break};Start-Sleep -Seconds 1}
 docker exec $n createdb -U postgres crewpass_ci
 if($LASTEXITCODE -ne 0){throw 'Create fixture DB failed'}
 node scripts/ci-db-plan.mjs --disposable | docker exec -i -w /qa $n psql -X -U postgres -d crewpass_ci -v ON_ERROR_STOP=1 | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Fixture migration/test failed'}
 $seed=@'
do $$
declare e uuid:=gen_random_uuid(); person uuid; i integer;
begin
 insert into public.events(id,name,date,venue,verification_methods,allowed_email_domains) values(e,'Synthetic restore drill',current_date,'Hall','{any}','{}');
 for i in 1..100 loop
  person:=gen_random_uuid();
  insert into auth.users(id) values(person);
  insert into public.profiles(id,full_name,email) values(person,'Fixture '||i,person||'@example.test');
  insert into public.memberships(id,event,"user",role,status,team) values(gen_random_uuid(),e,person,'attendee','approved','Audience');
  insert into public.registrations(id,event,"user",method,consent_at,selfie_path) values(gen_random_uuid(),e,person,'any',now(),'synthetic/'||person||'.jpg');
 end loop;
end $$;
'@
 $seed | docker exec -i $n psql -X -U postgres -d crewpass_ci -v ON_ERROR_STOP=1 | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Synthetic data creation failed'}
 $sig=@'
select 'events',count(*),md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'')) from public.events t
union all select 'profiles',count(*),md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'')) from public.profiles t
union all select 'memberships',count(*),md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'')) from public.memberships t
union all select 'registrations',count(*),md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'')) from public.registrations t
union all select 'entry_logs',count(*),md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'')) from public.entry_logs t
union all select 'tasks',count(*),md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'')) from public.tasks t
union all select 'messages',count(*),md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'')) from public.messages t
order by 1;
'@
 $before=($sig | docker exec -i $n psql -X -U postgres -d crewpass_ci -At -v ON_ERROR_STOP=1) -join "|"
 if($LASTEXITCODE -ne 0){throw 'Source fingerprint failed'}
 $sw=[Diagnostics.Stopwatch]::StartNew()
 docker exec $n pg_dump -U postgres -Fc -f /tmp/crewpass-restore.dump crewpass_ci
 if($LASTEXITCODE -ne 0){throw 'Dump failed'}
 $backupMs=$sw.ElapsedMilliseconds
 docker exec $n createdb -U postgres crewpass_restored
 if($LASTEXITCODE -ne 0){throw 'Create restore target failed'}
 $sw.Restart()
 docker exec $n pg_restore -U postgres --exit-on-error -d crewpass_restored /tmp/crewpass-restore.dump
 if($LASTEXITCODE -ne 0){throw 'Restore failed'}
 $restoreMs=$sw.ElapsedMilliseconds
 $after=($sig | docker exec -i $n psql -X -U postgres -d crewpass_restored -At -v ON_ERROR_STOP=1) -join "|"
 if($LASTEXITCODE -ne 0 -or $before -ne $after){throw 'Source/restored fingerprints differ'}
 $checks=@'
select (select count(*) from public.registrations r join public.events e on r.event=e.id where e.name='Synthetic restore drill')=100
 and (select relrowsecurity from pg_class where oid='public.tasks'::regclass)
 and (select relrowsecurity from pg_class where oid='public.crew_api_rate_limits'::regclass)
 and has_function_privilege('service_role','public.reserve_crew_journey_request(uuid,uuid,text)','execute')
 and not has_function_privilege('authenticated','public.reserve_crew_journey_request(uuid,uuid,text)','execute')
 and not has_table_privilege('authenticated','public.crew_api_rate_limits','select')
 and (select count(*) from pg_constraint where conrelid='public.registrations'::regclass and contype='u')>=1;
'@
 $ok=($checks | docker exec -i $n psql -X -U postgres -d crewpass_restored -At -v ON_ERROR_STOP=1) -join ''
 if($LASTEXITCODE -ne 0 -or $ok -ne 't'){throw 'Post-restore security and constraints failed'}
 Write-Output "PASS database dump and isolated restore: backup $backupMs ms; restore $restoreMs ms; 7 data fingerprints equal; 100 synthetic registrations restored; RLS, function grants and unique constraints retained."
}finally{docker stop $n|Out-Null}