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
