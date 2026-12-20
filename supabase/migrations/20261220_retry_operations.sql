begin;

-- Keep this ledger for the lifetime of active events and their retry window.
-- Invalid scans store only the operation digest, metadata and the result, never token or guest data.
create table if not exists public.gate_attempts(
 event uuid not null references public.events(id) on delete cascade,
 actor uuid not null references public.profiles(id) on delete cascade,
 attempt_id uuid not null,
 fingerprint text not null check(fingerprint ~ '^[a-f0-9]{64}$'),
 result text check(result in ('admitted','override','duplicate','invalid','expired','wrong event','not today')),
 registration uuid references public.registrations(id) on delete set null,
 created_at timestamptz not null default now(),
 primary key(event,actor,attempt_id)
);
alter table public.gate_attempts enable row level security;
revoke all on public.gate_attempts from public,anon,authenticated,service_role;

alter table public.messages add column if not exists request_id uuid;
-- Existing message rows have NULL request IDs and are left untouched.
create unique index if not exists messages_request_once on public.messages(event,author,request_id);

create or replace function public.record_gate_attempt(
 p_event uuid,p_actor uuid,p_attempt_id uuid,p_fingerprint text,
 p_registration uuid,p_invalid_result text,p_note text,p_multi_day boolean
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 latest public.gate_attempts%rowtype;
 outcome text;
 kept_registration uuid;
 hold uuid;
 gate_role text:=case when p_note is null then 'gate' else 'lead' end;
begin
 if not exists(select 1 from public.memberships m
   where m.event=p_event and m."user"=p_actor and m.role=gate_role and m.status='approved')
  or (p_note is not null and btrim(p_note)='') then raise exception 'Forbidden';end if;
 if p_attempt_id is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$'
  then raise exception 'Invalid gate attempt';end if;

 -- An identical concurrent caller waits for this unique insert to commit, then
 -- gets the stored receipt. A failed mutation rolls back the reservation too.
 insert into public.gate_attempts(event,actor,attempt_id,fingerprint)
 values(p_event,p_actor,p_attempt_id,p_fingerprint)
 on conflict(event,actor,attempt_id) do nothing returning attempt_id into hold;
 if hold is null then
  select * into latest from public.gate_attempts g
   where g.event=p_event and g.actor=p_actor and g.attempt_id=p_attempt_id;
  if not found or latest.result is null then raise exception 'Gate receipt unavailable';end if;
  if latest.fingerprint<>p_fingerprint then return jsonb_build_object('status','conflict');end if;
  return jsonb_build_object('status','ok','result',latest.result,'registration',latest.registration);
 end if;

 if p_registration is not null and p_invalid_result is null then
  if p_multi_day then outcome:=public.admit_event_day(p_event,p_registration,p_actor,p_note);
  else outcome:=public.admit(p_event,p_registration,p_actor,p_note);end if;
  select r.id into kept_registration from public.registrations r where r.event=p_event and r.id=p_registration;
 elsif p_registration is null and p_note is null and p_invalid_result in ('invalid','expired','wrong event') then
  outcome:=p_invalid_result;
  insert into public.entry_logs(event,registration,scanned_by,result,reason)
  values(p_event,null,p_actor,outcome,null);
 else raise exception 'Invalid gate attempt';
 end if;

 update public.gate_attempts set result=outcome,registration=kept_registration
 where event=p_event and actor=p_actor and attempt_id=p_attempt_id;
 return jsonb_build_object('status','ok','result',outcome,'registration',kept_registration);
end $$;

create or replace function public.save_task_comment_retryable(
 p_event uuid,p_task uuid,p_author uuid,p_body text,p_request_id uuid
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 existing public.messages%rowtype;
 saved_id uuid;
begin
 if not exists(select 1 from public.memberships m where m.event=p_event and m."user"=p_author
  and m.status='approved' and m.role in ('organiser','lead','coordinator','gate'))
 or not exists(select 1 from public.tasks t where t.event=p_event and t.id=p_task)
 then raise exception 'Forbidden';end if;
 if p_request_id is null or p_body is null or btrim(p_body)='' or char_length(p_body)>800
 then raise exception 'Invalid comment';end if;

 insert into public.messages(id,event,task,author,body,request_id)
 values(gen_random_uuid(),p_event,p_task,p_author,p_body,p_request_id)
 on conflict(event,author,request_id) do nothing returning id into saved_id;
 if saved_id is not null then return jsonb_build_object('status','ok','id',saved_id);end if;
 select * into existing from public.messages m where m.event=p_event and m.author=p_author and m.request_id=p_request_id;
 if not found then raise exception 'Comment receipt unavailable';end if;
 if existing.task is distinct from p_task or existing.body is distinct from p_body
 then return jsonb_build_object('status','conflict');end if;
 return jsonb_build_object('status','ok','id',existing.id);
end $$;

revoke execute on function public.record_gate_attempt(uuid,uuid,uuid,text,uuid,text,text,boolean) from public,anon,authenticated;
revoke execute on function public.save_task_comment_retryable(uuid,uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.record_gate_attempt(uuid,uuid,uuid,text,uuid,text,text,boolean) to service_role;
grant execute on function public.save_task_comment_retryable(uuid,uuid,uuid,text,uuid) to service_role;

commit;
