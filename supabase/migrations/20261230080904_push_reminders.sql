create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- one row per phone or browser that turned reminders on
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null unique,          -- hash of a random key only that device has
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.reminders (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.devices(id) on delete cascade,
  send_at timestamptz not null,
  title text not null check (char_length(title) <= 120),
  body text not null default '' check (char_length(body) <= 240),
  tag text not null default '' check (char_length(tag) <= 80)
);
create index reminders_send_at on public.reminders (send_at);
create index reminders_device on public.reminders (device_id);

-- the push keys (made by the function on first use) and the secret the timer uses
create table public.push_config (
  id boolean primary key default true check (id),
  public_key text,
  private_key text,
  cron_secret text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
insert into public.push_config default values;

-- locked: no policies, so only the server function can read or write
alter table public.devices enable row level security;
alter table public.reminders enable row level security;
alter table public.push_config enable row level security;
revoke all on public.devices, public.reminders, public.push_config from anon, authenticated;
grant all on public.devices, public.reminders, public.push_config to service_role;

-- replace a device's reminders in one step
create function public.replace_reminders(p_device uuid, p_items jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  delete from public.reminders where device_id = p_device;
  insert into public.reminders (device_id, send_at, title, body, tag)
  select p_device, (x->>'at')::timestamptz, left(x->>'title', 120), left(coalesce(x->>'body', ''), 240), left(coalesce(x->>'tag', ''), 80)
  from jsonb_array_elements(p_items) x
  where (x->>'at')::timestamptz between now() and now() + interval '8 days'
  limit 300;
  get diagnostics n = row_count;
  return n;
end $$;

-- take what is due, once. Anything more than 10 minutes late is dropped, not sent.
create function public.claim_due() returns table (device_id uuid, endpoint text, p256dh text, auth text, title text, body text, tag text)
language sql security invoker set search_path = '' as $$
  with gone as (delete from public.reminders r where r.send_at <= now() returning r.*)
  select d.id, d.endpoint, d.p256dh, d.auth, g.title, g.body, g.tag
  from gone g join public.devices d on d.id = g.device_id
  where g.send_at > now() - interval '10 minutes';
$$;

revoke execute on function public.replace_reminders(uuid, jsonb), public.claim_due() from public, anon, authenticated;
grant execute on function public.replace_reminders(uuid, jsonb), public.claim_due() to service_role;
