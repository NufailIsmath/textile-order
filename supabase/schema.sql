-- VFashion — Supabase schema
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.
-- Then add yourself as the owner (last statement at the bottom).

-- ───────────────────────────── Team / access control ─────────────────────────────
-- Only people listed here can see or change business data, even if they manage to sign up.
create table if not exists public.members (
  email      text primary key,
  role       text not null default 'staff' check (role in ('owner', 'staff')),
  created_at timestamptz not null default now()
);

create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.members where lower(email) = lower(auth.jwt() ->> 'email')
$$;

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() is not null
$$;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'owner', false)
$$;

-- ───────────────────────────────── Business data ─────────────────────────────────
create table if not exists public.customers (
  id                uuid primary key,
  name              text not null,
  contact_person    text not null default '',
  phone             text not null default '',
  email             text not null default '',
  address           text not null default '',
  credit_limit      numeric(14,2) not null default 0 check (credit_limit >= 0),
  grace_period_days integer not null default 30 check (grace_period_days >= 0),
  notes             text not null default '',
  created_at        date not null default current_date,
  managed_by        text,             -- email of the team member who manages this customer
  updated_at        timestamptz not null default now()
);
-- for projects created before "managed by" existed
alter table public.customers add column if not exists managed_by text;
create index if not exists customers_managed_by_idx on public.customers(lower(managed_by));

create table if not exists public.orders (
  id          uuid primary key,
  order_no    text not null,
  customer_id uuid not null references public.customers(id) on delete cascade,
  date        date not null,
  due_date    date not null,
  items       jsonb not null default '[]'::jsonb,   -- [{id, product, quantity, unit, rate}]
  notes       text not null default '',
  updated_at  timestamptz not null default now()
);
create index if not exists orders_customer_idx on public.orders(customer_id);

create table if not exists public.payments (
  id          uuid primary key,
  customer_id uuid not null references public.customers(id) on delete cascade,
  date        date not null,
  amount      numeric(14,2) not null check (amount >= 0),
  method      text not null default 'Cash',
  reference   text not null default '',
  notes       text not null default '',
  allocations jsonb not null default '[]'::jsonb,   -- [{orderId, amount}] = payment breakdown
  updated_at  timestamptz not null default now()
);
create index if not exists payments_customer_idx on public.payments(customer_id);

create table if not exists public.settings (
  id         integer primary key default 1 check (id = 1),
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ───────────────────────────── Row level security ─────────────────────────────
alter table public.members   enable row level security;
alter table public.customers enable row level security;
alter table public.orders    enable row level security;
alter table public.payments  enable row level security;
alter table public.settings  enable row level security;

drop policy if exists "members can read team" on public.members;
create policy "members can read team" on public.members for select to authenticated using (public.is_member());
drop policy if exists "owners manage team" on public.members;
create policy "owners manage team" on public.members for all to authenticated using (public.is_owner()) with check (public.is_owner());

do $$
declare t text;
begin
  foreach t in array array['customers', 'orders', 'payments', 'settings'] loop
    execute format('drop policy if exists "team full access" on public.%I', t);
    execute format('create policy "team full access" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
  end loop;
end $$;

-- ─────────────────────────── Table permissions (grants) ───────────────────────────
-- Newer Supabase projects do not expose new tables to signed-in users automatically.
-- Row level security above still decides WHICH rows each person can see or change.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.customers, public.orders, public.payments, public.settings, public.members to authenticated;
grant execute on function public.my_role(), public.is_member(), public.is_owner() to authenticated;
-- nobody who is signed out gets any access
revoke all on public.customers, public.orders, public.payments, public.settings, public.members from anon;

-- ───────────────────────── Live updates between devices ─────────────────────────
do $$
begin
  alter publication supabase_realtime add table public.customers, public.orders, public.payments, public.settings;
exception when duplicate_object then null;
end $$;

-- ─────────────────────────── Add yourself as the owner ───────────────────────────
-- Change the email to the one you will sign in with, then run this line:
-- insert into public.members (email, role) values ('you@yourbusiness.com', 'owner') on conflict (email) do update set role = 'owner';
