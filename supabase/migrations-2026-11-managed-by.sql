-- VFashion update: each customer can be "managed by" a team member.
-- Run once in Supabase → SQL Editor if your project was set up before this feature.
alter table public.customers add column if not exists managed_by text;
create index if not exists customers_managed_by_idx on public.customers(lower(managed_by));

-- Optional: give all existing (unassigned) customers to one person. Change the email first.
-- update public.customers set managed_by = 'you@example.com' where managed_by is null;
