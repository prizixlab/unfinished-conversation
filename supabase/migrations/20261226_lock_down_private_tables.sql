-- VerbaNonDicta private-data lockdown.
--
-- The application accesses these tables only from server routes with the
-- Supabase service-role key. Browser/anon/authenticated Data API access must
-- have no path to letters, replies, emails, Stripe session IDs, or tokens.

alter table public.requests enable row level security;
alter table public.submission_events enable row level security;

revoke all privileges on table public.requests
  from public, anon, authenticated;
revoke all privileges on table public.submission_events
  from public, anon, authenticated;

grant select, insert, update, delete on table public.requests
  to service_role;
grant select, insert, update, delete on table public.submission_events
  to service_role;

revoke all privileges on sequence public.submission_events_id_seq
  from public, anon, authenticated;
grant usage, select on sequence public.submission_events_id_seq
  to service_role;

alter function public.claim_next_request_for_generation()
  set search_path = '';
alter function public.claim_next_request_for_delivery()
  set search_path = '';
alter function public.set_updated_at()
  set search_path = '';

revoke all privileges on function public.claim_next_request_for_generation()
  from public, anon, authenticated;
revoke all privileges on function public.claim_next_request_for_delivery()
  from public, anon, authenticated;
revoke all privileges on function public.set_updated_at()
  from public, anon, authenticated;

grant execute on function public.claim_next_request_for_generation()
  to service_role;
grant execute on function public.claim_next_request_for_delivery()
  to service_role;

comment on table public.requests is
'Canonical one-payment -> one-message -> one-reply submission record for Verba Non Dicta. Server/service-role access only; RLS enabled with no anon or authenticated policies.';

comment on table public.submission_events is
'Operational audit trail for submission lifecycle transitions and retries. Server/service-role access only; RLS enabled with no anon or authenticated policies.';
