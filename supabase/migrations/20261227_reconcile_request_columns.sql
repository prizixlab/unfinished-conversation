-- Production requests table had drifted from the repository schema.
alter table public.requests
  add column if not exists session_expires_at timestamptz,
  add column if not exists email_delivery_status text,
  add column if not exists email_provider_id text,
  add column if not exists processing_attempts integer not null default 0;

create or replace function public.claim_next_request_for_generation()
returns setof public.requests
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidate as (
    select id
    from public.requests
    where status = 'queued'
      and deleted_at is null
    order by created_at asc
    limit 1
    for update skip locked
  ),
  updated as (
    update public.requests r
    set
      status = 'generating_reply',
      processing_started_at = now(),
      processing_attempts = coalesce(r.processing_attempts, 0) + 1,
      generation_attempts = coalesce(r.generation_attempts, 0) + 1,
      error_code = null,
      error_message = null
    from candidate
    where r.id = candidate.id
    returning r.*
  )
  select * from updated;
end;
$$;

create or replace function public.claim_next_request_for_delivery()
returns setof public.requests
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidate as (
    select id
    from public.requests
    where status = 'reply_generated'
      and deleted_at is null
    order by reply_generated_at asc nulls first, created_at asc
    limit 1
    for update skip locked
  ),
  updated as (
    update public.requests r
    set
      status = 'sending_email',
      processing_started_at = now(),
      delivery_attempts = coalesce(r.delivery_attempts, 0) + 1,
      error_code = null,
      error_message = null
    from candidate
    where r.id = candidate.id
    returning r.*
  )
  select * from updated;
end;
$$;

revoke all on function public.claim_next_request_for_generation() from public, anon, authenticated;
revoke all on function public.claim_next_request_for_delivery() from public, anon, authenticated;
grant execute on function public.claim_next_request_for_generation() to service_role;
grant execute on function public.claim_next_request_for_delivery() to service_role;
