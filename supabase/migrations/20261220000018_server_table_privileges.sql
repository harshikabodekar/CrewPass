-- Fresh Supabase projects do not automatically grant Data API privileges.
-- The app uses service_role on its server; leave grants to browser roles and RLS unchanged.
grant select, insert, update on table
  public.events, public.profiles, public.memberships, public.tasks, public.registrations
  to service_role;
-- Bounded message paging is SECURITY INVOKER. Comment writes remain behind their RPC.
grant select on table public.messages to service_role;
-- The existing invoker admission RPCs update registrations and write audit/admission rows.
grant insert on table public.entry_logs, public.registration_admissions to service_role;
