-- Ledger PWA — Supabase Schema, RLS Policies & Storage Bucket
-- Safe to re-run in your Supabase SQL Editor (idempotent).

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can view profiles" on public.profiles;
create policy "Users can view profiles"
  on public.profiles for select
  using (auth.role() = 'authenticated');

drop policy if exists "Users can upsert own profile" on public.profiles;
create policy "Users can upsert own profile"
  on public.profiles for all
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Groups (e.g., "Personal", "Apartment", "Goa Trip")
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 3. Group Members (supports both registered users and named friends)
create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null,
  email text,
  created_at timestamptz not null default now()
);

-- Helper function: is current user a member or creator of a group?
create or replace function public.is_group_member(target_group_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.groups g
    where g.id = target_group_id and g.created_by = auth.uid()
  )
  or exists (
    select 1 from public.group_members gm
    where gm.group_id = target_group_id
      and (
        gm.user_id = auth.uid()
        or (
          gm.email is not null
          and lower(trim(gm.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
        )
      )
  );
$$;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;

drop policy if exists "Group members can view groups" on public.groups;
create policy "Group members can view groups"
  on public.groups for select
  using (created_by = auth.uid() or public.is_group_member(id));

drop policy if exists "Authenticated users can create groups" on public.groups;
create policy "Authenticated users can create groups"
  on public.groups for insert
  with check (auth.uid() = created_by);

drop policy if exists "Group creators can update or delete groups" on public.groups;
create policy "Group creators can update or delete groups"
  on public.groups for update
  using (auth.uid() = created_by);

drop policy if exists "Group creators can delete groups" on public.groups;
create policy "Group creators can delete groups"
  on public.groups for delete
  using (auth.uid() = created_by);

drop policy if exists "Group members can view members" on public.group_members;
create policy "Group members can view members"
  on public.group_members for select
  using (public.is_group_member(group_id));

drop policy if exists "Group members can manage members" on public.group_members;
create policy "Group members can manage members"
  on public.group_members for all
  using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

-- 4. Expenses (Bills & Manual Entries)
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null,
  merchant text,
  amount_cents bigint not null check (amount_cents >= 0),
  currency text not null default 'INR',
  category text not null default 'Other',
  expense_date date not null default current_date,
  paid_by_member_id uuid not null references public.group_members(id) on delete restrict,
  receipt_path text,
  receipt_mime text,
  ai_parsed boolean not null default false,
  notes text,
  entry_type text not null default 'expense' check (entry_type in ('expense', 'income')),
  created_at timestamptz not null default now()
);

alter table public.expenses
  add column if not exists entry_type text not null default 'expense';

alter table public.expenses
  add column if not exists is_emi boolean not null default false,
  add column if not exists emi_monthly_amount_cents bigint,
  add column if not exists emi_total_months integer,
  add column if not exists emi_paid_count integer not null default 0,
  add column if not exists emi_last_paid_month text,
  add column if not exists emi_due_day integer;

alter table public.expenses enable row level security;

drop policy if exists "Group members can view expenses" on public.expenses;
create policy "Group members can view expenses"
  on public.expenses for select
  using (public.is_group_member(group_id));

drop policy if exists "Group members can insert expenses" on public.expenses;
create policy "Group members can insert expenses"
  on public.expenses for insert
  with check (public.is_group_member(group_id) and auth.uid() = created_by);

drop policy if exists "Group members can update expenses" on public.expenses;
create policy "Group members can update expenses"
  on public.expenses for update
  using (public.is_group_member(group_id));

drop policy if exists "Group members can delete expenses" on public.expenses;
create policy "Group members can delete expenses"
  on public.expenses for delete
  using (public.is_group_member(group_id));

-- 5. Expense Splits
create table if not exists public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  member_id uuid not null references public.group_members(id) on delete cascade,
  amount_cents bigint not null check (amount_cents >= 0),
  percentage numeric(6,2),
  unique (expense_id, member_id)
);

alter table public.expense_splits enable row level security;

drop policy if exists "Group members can manage expense splits" on public.expense_splits;
create policy "Group members can manage expense splits"
  on public.expense_splits for all
  using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_group_member(e.group_id)
    )
  )
  with check (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_group_member(e.group_id)
    )
  );

-- 5b. Expense Payers (supports multiple payers per bill)
create table if not exists public.expense_payers (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  member_id uuid not null references public.group_members(id) on delete cascade,
  amount_cents bigint not null check (amount_cents >= 0),
  unique (expense_id, member_id)
);

alter table public.expense_payers enable row level security;

drop policy if exists "Group members can manage expense payers" on public.expense_payers;
create policy "Group members can manage expense payers"
  on public.expense_payers for all
  using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_group_member(e.group_id)
    )
  )
  with check (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_group_member(e.group_id)
    )
  );

-- 6. Settlements
create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  from_member_id uuid not null references public.group_members(id) on delete cascade,
  to_member_id uuid not null references public.group_members(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  note text,
  settled_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete cascade
);

alter table public.settlements enable row level security;

drop policy if exists "Group members can manage settlements" on public.settlements;
create policy "Group members can manage settlements"
  on public.settlements for all
  using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

-- 7. Storage bucket for receipt photos & PDFs
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

drop policy if exists "Authenticated users can upload receipts" on storage.objects;
create policy "Authenticated users can upload receipts"
  on storage.objects for insert
  with check (bucket_id = 'receipts' and auth.role() = 'authenticated');

drop policy if exists "Authenticated users can read receipts" on storage.objects;
create policy "Authenticated users can read receipts"
  on storage.objects for select
  using (bucket_id = 'receipts' and auth.role() = 'authenticated');

drop policy if exists "Authenticated users can delete own receipts" on storage.objects;
create policy "Authenticated users can delete own receipts"
  on storage.objects for delete
  using (bucket_id = 'receipts' and auth.uid() = owner);

-- 8. Personal Savings Accounts & Transactions
create table if not exists public.savings_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  currency text not null default 'INR',
  target_cents bigint,
  created_at timestamptz not null default now()
);

alter table public.savings_accounts enable row level security;

drop policy if exists "Users can manage own savings accounts" on public.savings_accounts;
create policy "Users can manage own savings accounts"
  on public.savings_accounts for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.savings_transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.savings_accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('deposit', 'withdraw')),
  amount_cents bigint not null check (amount_cents > 0),
  reason text,
  tx_date date not null default current_date,
  created_at timestamptz not null default now()
);

alter table public.savings_transactions enable row level security;

drop policy if exists "Users can manage own savings transactions" on public.savings_transactions;
create policy "Users can manage own savings transactions"
  on public.savings_transactions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 9. Explicit Schema & Table Grants (RLS still restricts row access)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table
  public.profiles,
  public.groups,
  public.group_members,
  public.expenses,
  public.expense_splits,
  public.settlements,
  public.savings_accounts,
  public.savings_transactions
to authenticated;
grant select, insert, update, delete on table public.profiles to authenticated;
grant select, insert, update, delete on table public.groups to authenticated;
grant select, insert, update, delete on table public.group_members to authenticated;
grant select, insert, update, delete on table public.expenses to authenticated;
grant select, insert, update, delete on table public.expense_splits to authenticated;
grant select, insert, update, delete on table public.expense_payers to authenticated;
grant select, insert, update, delete on table public.settlements to authenticated;
grant select, insert, update, delete on table public.savings_accounts to authenticated;
grant select, insert, update, delete on table public.savings_transactions to authenticated;
grant execute on function public.is_group_member(uuid) to authenticated;
