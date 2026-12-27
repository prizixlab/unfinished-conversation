alter table public.requests
  add column if not exists generation_attempts integer not null default 0,
  add column if not exists delivery_attempts integer not null default 0;

notify pgrst, 'reload schema';
