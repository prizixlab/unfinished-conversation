create extension if not exists "pgcrypto";

create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  stripe_session_id text not null unique,
  payment_status text not null default 'paid',
  session_expires_at timestamptz,
  email text,
  sender_name text,
  recipient_name text,
  message_text text,
  message_language text,
  status text not null default 'paid',
  reply_text text,
  reply_generated_at timestamptz,
  email_sent_at timestamptz,
  email_delivery_status text,
  email_provider_id text,
  token text not null default encode(gen_random_bytes(24), 'base64url') unique,
  error_code text,
  error_message text,
  is_consumed boolean not null default false,
  is_test boolean not null default false,
  processing_started_at timestamptz,
  processing_attempts integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.requests add column if not exists stripe_session_id text;
alter table public.requests add column if not exists payment_status text not null default 'paid';
alter table public.requests add column if not exists session_expires_at timestamptz;
alter table public.requests add column if not exists email text;
alter table public.requests add column if not exists sender_name text;
alter table public.requests add column if not exists recipient_name text;
alter table public.requests add column if not exists message_text text;
alter table public.requests add column if not exists message_language text;
alter table public.requests add column if not exists status text not null default 'paid';
alter table public.requests add column if not exists reply_text text;
alter table public.requests add column if not exists reply_generated_at timestamptz;
alter table public.requests add column if not exists email_sent_at timestamptz;
alter table public.requests add column if not exists email_delivery_status text;
alter table public.requests add column if not exists email_provider_id text;
alter table public.requests add column if not exists token text;
alter table public.requests add column if not exists error_code text;
alter table public.requests add column if not exists error_message text;
alter table public.requests add column if not exists is_consumed boolean not null default false;
alter table public.requests add column if not exists is_test boolean not null default false;
alter table public.requests add column if not exists processing_started_at timestamptz;
alter table public.requests add column if not exists processing_attempts integer not null default 0;
alter table public.requests add column if not exists created_at timestamptz not null default now();
alter table public.requests add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'requests'
      and column_name = 'unfinished_summary'
  ) then
    execute '
      update public.requests
      set sender_name = coalesce(sender_name, unfinished_summary)
      where sender_name is null and unfinished_summary is not null
    ';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'requests'
      and column_name = 'person_role'
  ) then
    execute '
      update public.requests
      set recipient_name = coalesce(recipient_name, person_role)
      where recipient_name is null and person_role is not null
    ';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'requests'
      and column_name = 'unsaid_message'
  ) then
    execute '
      update public.requests
      set message_text = coalesce(message_text, unsaid_message)
      where message_text is null and unsaid_message is not null
    ';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'requests'
      and column_name = 'language'
  ) then
    execute '
      update public.requests
      set message_language = coalesce(message_language, language)
      where message_language is null and language is not null
    ';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'requests'
      and column_name = 'response_text'
  ) then
    execute '
      update public.requests
      set reply_text = coalesce(reply_text, response_text)
      where reply_text is null and response_text is not null
    ';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'requests'
      and column_name = 'ready_at'
  ) then
    execute '
      update public.requests
      set reply_generated_at = coalesce(reply_generated_at, ready_at)
      where reply_generated_at is null and ready_at is not null
    ';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'requests'
      and column_name = 'error'
  ) then
    execute '
      update public.requests
      set error_message = coalesce(error_message, error)
      where error_message is null and error is not null
    ';
  end if;
end;
$$;

update public.requests
set status = case
  when status = 'draft' and stripe_session_id is not null then 'paid'
  when status = 'draft' and stripe_session_id is null then 'failed_validation'
  when status = 'pending' then 'queued'
  when status = 'ready' then 'completed'
  when status = 'failed' then 'failed_generation'
  else status
end;

update public.requests
set token = encode(gen_random_bytes(24), 'base64url')
where token is null;

alter table public.requests
  alter column token set not null,
  alter column status set default 'paid';

alter table public.requests
  drop constraint if exists requests_status_check;

alter table public.requests
  add constraint requests_status_check
  check (
    status in (
      'paid',
      'queued',
      'generating_reply',
      'reply_generated',
      'sending_email',
      'completed',
      'failed_validation',
      'failed_generation',
      'failed_email',
      'expired'
    )
  );

alter table public.requests
  drop constraint if exists requests_consumed_requires_progress_check;

alter table public.requests
  add constraint requests_consumed_requires_progress_check
  check (
    not is_consumed
    or status in (
      'queued',
      'generating_reply',
      'reply_generated',
      'sending_email',
      'completed',
      'failed_generation',
      'failed_email'
    )
  );

create unique index if not exists requests_token_key on public.requests (token);
create unique index if not exists requests_consumed_session_idx
  on public.requests (stripe_session_id)
  where is_consumed = true and stripe_session_id is not null;
create index if not exists requests_status_created_at_idx
  on public.requests (status, created_at);
create index if not exists requests_processing_started_at_idx
  on public.requests (status, processing_started_at);

create table if not exists public.submission_events (
  id bigserial primary key,
  submission_id uuid not null references public.requests(id) on delete cascade,
  stripe_session_id text,
  from_status text,
  to_status text,
  event_type text not null,
  actor text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists submission_events_submission_created_idx
  on public.submission_events (submission_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists requests_set_updated_at on public.requests;

create trigger requests_set_updated_at
before update on public.requests
for each row
execute function public.set_updated_at();

create or replace function public.claim_next_request_for_generation()
returns setof public.requests
language plpgsql
security definer
as $$
begin
  return query
  with candidate as (
    select id
    from public.requests
    where status = 'queued'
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
as $$
begin
  return query
  with candidate as (
    select id
    from public.requests
    where status = 'reply_generated'
    order by reply_generated_at asc nulls first, created_at asc
    limit 1
    for update skip locked
  ),
  updated as (
    update public.requests r
    set
      status = 'sending_email',
      processing_started_at = now(),
      error_code = null,
      error_message = null
    from candidate
    where r.id = candidate.id
    returning r.*
  )
  select * from updated;
end;
$$;

comment on table public.requests is
'Canonical one-payment -> one-message -> one-reply submission record for Verba Non Dicta.';

comment on table public.submission_events is
'Operational audit trail for submission lifecycle transitions and retries.';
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


-- VerbaNonDicta $9/$19 credit system.
-- Run after 20261226_lock_down_private_tables.sql.
-- All new objects are server/service-role only: RLS enabled, no anon or
-- authenticated policies or privileges.

create extension if not exists "pgcrypto";

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  stripe_session_id text not null unique,
  stripe_payment_intent_id text unique,
  stripe_customer_id text,
  package_code text not null check (package_code in ('single', 'bundle', 'legacy')),
  credits_total integer not null check (credits_total > 0),
  credits_used integer not null default 0
    check (credits_used >= 0 and credits_used <= credits_total),
  amount_total integer,
  currency text not null default 'usd',
  livemode boolean not null default false,
  payer_email text,
  access_email text,
  status text not null default 'pending_payment'
    check (status in (
      'pending_payment',
      'active',
      'payment_failed',
      'expired',
      'partially_refunded',
      'refunded',
      'disputed'
    )),
  refunded_amount integer not null default 0 check (refunded_amount >= 0),
  dispute_status text,
  paid_at timestamptz,
  refunded_at timestamptz,
  disputed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists purchases_access_email_idx
  on public.purchases (lower(access_email));
create index if not exists purchases_payment_intent_idx
  on public.purchases (stripe_payment_intent_id);
create index if not exists purchases_status_created_idx
  on public.purchases (status, created_at desc);

create table if not exists public.access_tokens (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  purpose text not null
    check (purpose in ('magic_link', 'session', 'email_change', 'delivery_link')),
  token_hash text not null unique,
  target_email text,
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists access_tokens_purchase_purpose_idx
  on public.access_tokens (purchase_id, purpose, created_at desc);
create index if not exists access_tokens_expiry_idx
  on public.access_tokens (expires_at)
  where revoked_at is null and used_at is null;

create table if not exists public.stripe_events (
  id text primary key,
  event_type text not null,
  livemode boolean not null default false,
  status text not null default 'processing'
    check (status in ('processing', 'processed', 'failed')),
  attempts integer not null default 1 check (attempts > 0),
  last_error text,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists stripe_events_status_updated_idx
  on public.stripe_events (status, updated_at desc);

alter table public.requests
  add column if not exists purchase_id uuid references public.purchases(id) on delete set null,
  add column if not exists credit_consumed_at timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists token_hash text;

-- A purchase can have several letter requests, so the legacy one-row-per-
-- Stripe-session uniqueness must go. Keep ordinary indexes for lookups.
alter table public.requests
  drop constraint if exists requests_stripe_session_id_key;
drop index if exists public.requests_consumed_session_idx;
create index if not exists requests_stripe_session_id_idx
  on public.requests (stripe_session_id);
create index if not exists requests_purchase_created_idx
  on public.requests (purchase_id, created_at desc);
create unique index if not exists requests_token_hash_key
  on public.requests (token_hash)
  where token_hash is not null;

-- New purchase-based requests store only a token hash. Legacy plaintext
-- tokens remain readable until those letters are deleted.
alter table public.requests
  alter column stripe_session_id drop not null,
  alter column token drop not null;

alter table public.requests
  drop constraint if exists requests_status_check;
alter table public.requests
  add constraint requests_status_check
  check (
    status in (
      'paid',
      'queued',
      'generating_reply',
      'reply_generated',
      'sending_email',
      'completed',
      'failed_validation',
      'failed_generation',
      'failed_email',
      'expired',
      'deleted'
    )
  );

alter table public.requests
  drop constraint if exists requests_consumed_requires_progress_check;
alter table public.requests
  add constraint requests_consumed_requires_progress_check
  check (
    not is_consumed
    or status in (
      'queued',
      'generating_reply',
      'reply_generated',
      'sending_email',
      'completed',
      'failed_generation',
      'failed_email',
      'deleted'
    )
  );

-- Backfill one-credit purchases for legacy paid sessions. Amount is left
-- null rather than inventing historical pricing in the database.
insert into public.purchases (
  stripe_session_id,
  package_code,
  credits_total,
  credits_used,
  currency,
  livemode,
  payer_email,
  access_email,
  status,
  paid_at,
  created_at,
  updated_at
)
select
  r.stripe_session_id,
  'legacy',
  1,
  case when r.is_consumed then 1 else 0 end,
  'usd',
  not coalesce(r.is_test, false),
  r.email,
  r.email,
  case when r.status = 'expired' then 'expired' else 'active' end,
  r.created_at,
  r.created_at,
  r.updated_at
from public.requests r
where r.stripe_session_id is not null
on conflict (stripe_session_id) do nothing;

update public.requests r
set purchase_id = p.id,
    credit_consumed_at = case
      when r.is_consumed then coalesce(r.credit_consumed_at, r.created_at)
      else r.credit_consumed_at
    end
from public.purchases p
where p.stripe_session_id = r.stripe_session_id
  and r.purchase_id is null;

drop trigger if exists purchases_set_updated_at on public.purchases;
create trigger purchases_set_updated_at
before update on public.purchases
for each row execute function public.set_updated_at();

drop trigger if exists stripe_events_set_updated_at on public.stripe_events;
create trigger stripe_events_set_updated_at
before update on public.stripe_events
for each row execute function public.set_updated_at();

create or replace function public.claim_stripe_event(
  p_event_id text,
  p_event_type text,
  p_livemode boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed boolean := false;
begin
  insert into public.stripe_events (id, event_type, livemode, status)
  values (p_event_id, p_event_type, p_livemode, 'processing')
  on conflict (id) do update
    set status = 'processing',
        attempts = public.stripe_events.attempts + 1,
        last_error = null,
        updated_at = now()
    where public.stripe_events.status = 'failed'
       or (
         public.stripe_events.status = 'processing'
         and public.stripe_events.updated_at < now() - interval '10 minutes'
       )
  returning true into claimed;

  return coalesce(claimed, false);
end;
$$;

create or replace function public.consume_purchase_credit(
  p_purchase_id uuid,
  p_email text,
  p_sender_name text,
  p_recipient_name text,
  p_message_text text,
  p_message_language text,
  p_token_hash text
)
returns setof public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  purchase_row public.purchases%rowtype;
  request_row public.requests%rowtype;
begin
  select *
    into purchase_row
    from public.purchases
   where id = p_purchase_id
   for update;

  if not found then
    return;
  end if;

  if purchase_row.status not in ('active', 'partially_refunded')
     or purchase_row.credits_used >= purchase_row.credits_total then
    return;
  end if;

  update public.purchases
     set credits_used = credits_used + 1,
         updated_at = now()
   where id = p_purchase_id;

  insert into public.requests (
    stripe_session_id,
    purchase_id,
    payment_status,
    email,
    sender_name,
    recipient_name,
    message_text,
    message_language,
    status,
    token,
    token_hash,
    is_consumed,
    is_test,
    credit_consumed_at
  ) values (
    purchase_row.stripe_session_id,
    purchase_row.id,
    'paid',
    p_email,
    p_sender_name,
    p_recipient_name,
    p_message_text,
    p_message_language,
    'queued',
    null,
    p_token_hash,
    true,
    not purchase_row.livemode,
    now()
  )
  returning * into request_row;

  return next request_row;
end;
$$;

alter table public.purchases enable row level security;
alter table public.access_tokens enable row level security;
alter table public.stripe_events enable row level security;

revoke all privileges on table public.purchases from public, anon, authenticated;
revoke all privileges on table public.access_tokens from public, anon, authenticated;
revoke all privileges on table public.stripe_events from public, anon, authenticated;

grant select, insert, update, delete on table public.purchases to service_role;
grant select, insert, update, delete on table public.access_tokens to service_role;
grant select, insert, update, delete on table public.stripe_events to service_role;

revoke all privileges on function public.claim_stripe_event(text, text, boolean)
  from public, anon, authenticated;
revoke all privileges on function public.consume_purchase_credit(uuid, text, text, text, text, text, text)
  from public, anon, authenticated;

grant execute on function public.claim_stripe_event(text, text, boolean)
  to service_role;
grant execute on function public.consume_purchase_credit(uuid, text, text, text, text, text, text)
  to service_role;

comment on table public.purchases is
'Stripe purchase and letter-credit entitlement. Server/service-role access only; RLS enabled with no anon or authenticated policies.';
comment on table public.access_tokens is
'Hashed magic-link, session, delivery-link, and email-change tokens. Server/service-role access only; RLS enabled with no anon or authenticated policies.';
comment on table public.stripe_events is
'Stripe webhook idempotency ledger. Server/service-role access only; RLS enabled with no anon or authenticated policies.';

-- Deleted letters clear the delivery email along with the private content.
alter table public.requests
  alter column email drop not null;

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

alter table public.requests
  add column if not exists generation_attempts integer not null default 0,
  add column if not exists delivery_attempts integer not null default 0;

notify pgrst, 'reload schema';
