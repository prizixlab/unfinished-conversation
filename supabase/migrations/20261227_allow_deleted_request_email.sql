-- Deleted letters clear the delivery email along with the private content.
-- Production had drifted to email NOT NULL, which made deletion fail.
alter table public.requests
  alter column email drop not null;
