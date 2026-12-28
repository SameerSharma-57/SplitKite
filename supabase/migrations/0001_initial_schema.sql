-- SplitKite (Splitwise Clone) Complete Database Schema for Supabase PostgreSQL
-- Single consolidated, idempotent migration (combines schema, least-privilege grants,
-- Google OAuth profile metadata, private Self 1:1 groups, and hardened lifecycle RLS).
-- Run this once in Supabase Dashboard -> SQL Editor -> New query, OR via `supabase db push`.

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. TABLES
-- =============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text not null,
  default_currency char(3) not null default 'INR',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  type text not null default 'other' check (type in ('home', 'trip', 'couple', 'other')),
  default_currency char(3) not null default 'INR',
  simplify_debts boolean not null default true,
  is_self boolean not null default false,
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

-- Ensure column exists if upgrading an older database
alter table public.groups
  add column if not exists is_self boolean not null default false;

create table if not exists public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.friendships (
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups (id) on delete cascade,
  description text not null check (char_length(trim(description)) between 1 and 120),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'INR',
  category text not null default 'general',
  split_type text not null default 'equal' check (split_type in ('equal', 'exact', 'percent', 'shares', 'settlement')),
  expense_date date not null default current_date,
  notes text,
  is_settlement boolean not null default false,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.expense_payers (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete restrict,
  paid_minor bigint not null check (paid_minor >= 0),
  unique (expense_id, user_id)
);

create table if not exists public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete restrict,
  owed_minor bigint not null check (owed_minor >= 0),
  split_value numeric(14, 4),
  unique (expense_id, user_id)
);

create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups (id) on delete cascade,
  expense_id uuid references public.expenses (id) on delete set null,
  actor_id uuid not null references public.profiles (id) on delete restrict,
  action text not null check (
    action in (
      'group_created',
      'member_added',
      'member_joined',
      'expense_created',
      'expense_updated',
      'expense_deleted',
      'expense_restored',
      'settlement_recorded'
    )
  ),
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Indexes for fast queries
create unique index if not exists idx_groups_one_self_per_user
  on public.groups (created_by)
  where is_self = true;
create index if not exists idx_group_members_user on public.group_members (user_id);
create index if not exists idx_friendships_user_b on public.friendships (user_b);
create index if not exists idx_expenses_group_date on public.expenses (group_id, expense_date desc, created_at desc);
create index if not exists idx_expenses_created_by on public.expenses (created_by);
create index if not exists idx_expense_payers_expense on public.expense_payers (expense_id);
create index if not exists idx_expense_payers_user on public.expense_payers (user_id);
create index if not exists idx_expense_splits_expense on public.expense_splits (expense_id);
create index if not exists idx_expense_splits_user on public.expense_splits (user_id);
create index if not exists idx_activity_log_created on public.activity_log (created_at desc);
create index if not exists idx_activity_log_group on public.activity_log (group_id, created_at desc);

-- =============================================================================
-- 2. HELPER FUNCTIONS (avoid RLS recursion & column shadowing)
-- =============================================================================

create or replace function public.is_group_member(p_group_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members gm
    where gm.group_id = p_group_id
      and gm.user_id = p_user_id
  );
$$;

create or replace function public.is_group_admin(p_group_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members gm
    where gm.group_id = p_group_id
      and gm.user_id = p_user_id
      and gm.role = 'admin'
  );
$$;

create or replace function public.are_friends(p_u1 uuid, p_u2 uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.friendships f
    where f.user_a = least(p_u1, p_u2)
      and f.user_b = greatest(p_u1, p_u2)
  );
$$;

create or replace function public.can_view_profile(p_target_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    p_target_id = auth.uid()
    or public.are_friends(auth.uid(), p_target_id)
    or exists (
      select 1
      from public.group_members gm1
      join public.group_members gm2 on gm1.group_id = gm2.group_id
      where gm1.user_id = auth.uid()
        and gm2.user_id = p_target_id
    )
    or exists (
      select 1
      from public.expense_payers ep
      join public.expense_splits es on es.expense_id = ep.expense_id
      where (ep.user_id = auth.uid() and es.user_id = p_target_id)
         or (es.user_id = auth.uid() and ep.user_id = p_target_id)
    );
$$;

create or replace function public.can_view_expense(p_expense_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.expenses e
    where e.id = p_expense_id
      and (
        (e.group_id is not null and public.is_group_member(e.group_id, auth.uid()))
        or e.created_by = auth.uid()
        or exists (select 1 from public.expense_payers ep where ep.expense_id = e.id and ep.user_id = auth.uid())
        or exists (select 1 from public.expense_splits es where es.expense_id = e.id and es.user_id = auth.uid())
      )
  );
$$;

-- =============================================================================
-- 3. TRIGGERS
-- =============================================================================

-- Prevent adding any other user to a private Self group even via direct inserts
create or replace function public.guard_self_group_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_self boolean;
  v_owner uuid;
begin
  select is_self, created_by into v_is_self, v_owner
  from public.groups
  where id = new.group_id;

  if v_is_self and new.user_id <> v_owner then
    raise exception 'Cannot add other members to your Self group';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_self_group_members on public.group_members;
create trigger trg_guard_self_group_members
  before insert or update on public.group_members
  for each row execute function public.guard_self_group_members();

-- Auto-create profile (supporting Google/OAuth metadata) and private Self group on sign-up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_currency char(3) := upper(coalesce(nullif(trim(new.raw_user_meta_data ->> 'default_currency'), ''), 'INR'));
  v_self_id uuid;
begin
  insert into public.profiles (id, email, display_name, default_currency, avatar_url)
  values (
    new.id,
    lower(new.email),
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(new.email, '@', 1)
    ),
    v_currency,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
    )
  )
  on conflict (id) do nothing;

  insert into public.groups (name, type, default_currency, simplify_debts, created_by, is_self)
  values ('Self', 'other', v_currency, false, new.id, true)
  on conflict (created_by) where is_self = true do nothing
  returning id into v_self_id;

  if v_self_id is not null then
    insert into public.group_members (group_id, user_id, role)
    values (v_self_id, new.id, 'admin')
    on conflict do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Auto-update updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_expenses_updated_at on public.expenses;
create trigger trg_expenses_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- =============================================================================
-- 4. ROW-LEVEL SECURITY (RLS) & LEAST-PRIVILEGE TABLE GRANTS
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.friendships enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_payers enable row level security;
alter table public.expense_splits enable row level security;
alter table public.activity_log enable row level security;

-- profiles
drop policy if exists "profiles_select_visible" on public.profiles;
create policy "profiles_select_visible" on public.profiles
  for select using (public.can_view_profile(id));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- groups (Self groups cannot be updated, archived, or deleted via client RLS)
drop policy if exists "groups_select_member" on public.groups;
create policy "groups_select_member" on public.groups
  for select using (public.is_group_member(id, auth.uid()));

drop policy if exists "groups_update_member" on public.groups;
create policy "groups_update_member" on public.groups
  for update using (not is_self and public.is_group_member(id, auth.uid()))
  with check (not is_self and public.is_group_member(id, auth.uid()));

drop policy if exists "groups_delete_admin" on public.groups;
create policy "groups_delete_admin" on public.groups
  for delete using (not is_self and public.is_group_admin(id, auth.uid()));

-- group_members (Self groups cannot be left or have members removed)
drop policy if exists "group_members_select_member" on public.group_members;
create policy "group_members_select_member" on public.group_members
  for select using (public.is_group_member(group_id, auth.uid()));

drop policy if exists "group_members_delete_self_or_admin" on public.group_members;
create policy "group_members_delete_self_or_admin" on public.group_members
  for delete using (
    exists (
      select 1 from public.groups g
      where g.id = group_members.group_id and not g.is_self
    )
    and (
      group_members.user_id = auth.uid()
      or public.is_group_admin(group_members.group_id, auth.uid())
    )
  );

-- friendships
drop policy if exists "friendships_select_own" on public.friendships;
create policy "friendships_select_own" on public.friendships
  for select using (user_a = auth.uid() or user_b = auth.uid());

drop policy if exists "friendships_delete_own" on public.friendships;
create policy "friendships_delete_own" on public.friendships
  for delete using (user_a = auth.uid() or user_b = auth.uid());

-- expenses (writes go through atomic RPCs below)
drop policy if exists "expenses_select_visible" on public.expenses;
create policy "expenses_select_visible" on public.expenses
  for select using (public.can_view_expense(id));

-- expense_payers
drop policy if exists "expense_payers_select_visible" on public.expense_payers;
create policy "expense_payers_select_visible" on public.expense_payers
  for select using (public.can_view_expense(expense_id));

-- expense_splits
drop policy if exists "expense_splits_select_visible" on public.expense_splits;
create policy "expense_splits_select_visible" on public.expense_splits
  for select using (public.can_view_expense(expense_id));

-- activity_log
drop policy if exists "activity_select_visible" on public.activity_log;
create policy "activity_select_visible" on public.activity_log
  for select using (
    actor_id = auth.uid()
    or (group_id is not null and public.is_group_member(group_id, auth.uid()))
    or (expense_id is not null and public.can_view_expense(expense_id))
  );

-- Explicit least-privilege table grants for authenticated users (none for anon)
grant usage on schema public to authenticated;
grant select, update on table public.profiles to authenticated;
grant select, update, delete on table public.groups to authenticated;
grant select, delete on table public.group_members to authenticated;
grant select, delete on table public.friendships to authenticated;
grant select on table public.expenses to authenticated;
grant select on table public.expense_payers to authenticated;
grant select on table public.expense_splits to authenticated;
grant select on table public.activity_log to authenticated;

-- =============================================================================
-- 5. ATOMIC RPC FUNCTIONS
-- =============================================================================

-- Create a group and add caller as admin
create or replace function public.create_group(
  p_name text,
  p_type text default 'other',
  p_default_currency char(3) default 'INR',
  p_simplify_debts boolean default true
)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.groups;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  insert into public.groups (name, type, default_currency, simplify_debts, created_by)
  values (trim(p_name), p_type, upper(p_default_currency), coalesce(p_simplify_debts, true), v_uid)
  returning * into v_group;

  insert into public.group_members (group_id, user_id, role)
  values (v_group.id, v_uid, 'admin');

  insert into public.activity_log (group_id, actor_id, action, summary)
  values (v_group.id, v_uid, 'group_created', 'Created group "' || v_group.name || '"');

  return v_group;
end;
$$;

-- Join a group using its invite code (blocks Self groups)
create or replace function public.join_group_by_invite_code(p_invite_code text)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.groups;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_group
  from public.groups
  where invite_code = upper(trim(p_invite_code));

  if v_group.id is null then
    raise exception 'No group found for that invite code';
  end if;

  if v_group.is_self then
    raise exception 'Cannot join another user''s Self group';
  end if;

  if public.is_group_member(v_group.id, v_uid) then
    return v_group;
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (v_group.id, v_uid, 'member')
  on conflict do nothing;

  select display_name into v_name from public.profiles where id = v_uid;

  insert into public.activity_log (group_id, actor_id, action, summary)
  values (v_group.id, v_uid, 'member_joined', coalesce(v_name, 'Someone') || ' joined "' || v_group.name || '"');

  return v_group;
end;
$$;

-- Add friend by email (symmetric canonical edge)
create or replace function public.add_friend_by_email(p_email text)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_target
  from public.profiles
  where email = lower(trim(p_email));

  if v_target.id is null then
    raise exception 'No registered user found with that email';
  end if;

  if v_target.id = v_uid then
    raise exception 'You cannot add yourself as a friend';
  end if;

  insert into public.friendships (user_a, user_b)
  values (least(v_uid, v_target.id), greatest(v_uid, v_target.id))
  on conflict do nothing;

  return v_target;
end;
$$;

-- Add an existing registered user to a group by email (blocks Self groups)
create or replace function public.add_member_by_email(p_group_id uuid, p_email text)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles;
  v_group public.groups;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_group from public.groups where id = p_group_id;
  if v_group.id is null then
    raise exception 'Group not found';
  end if;

  if v_group.is_self then
    raise exception 'Cannot add other members to your Self group';
  end if;

  if not public.is_group_member(p_group_id, v_uid) then
    raise exception 'You must be a member of this group to add members';
  end if;

  select * into v_target
  from public.profiles
  where email = lower(trim(p_email));

  if v_target.id is null then
    raise exception 'No registered user found with that email. Share the group invite code instead!';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (p_group_id, v_target.id, 'member')
  on conflict do nothing;

  if v_target.id <> v_uid then
    insert into public.friendships (user_a, user_b)
    values (least(v_uid, v_target.id), greatest(v_uid, v_target.id))
    on conflict do nothing;
  end if;

  insert into public.activity_log (group_id, actor_id, action, summary)
  values (p_group_id, v_uid, 'member_added', 'Added ' || v_target.display_name || ' to "' || coalesce(v_group.name, 'group') || '"');

  return v_target;
end;
$$;

-- Atomic create or update expense / settlement
create or replace function public.save_expense(
  p_expense_id uuid,
  p_group_id uuid,
  p_description text,
  p_amount_minor bigint,
  p_currency char(3),
  p_category text,
  p_split_type text,
  p_expense_date date,
  p_notes text,
  p_is_settlement boolean,
  p_payers jsonb,
  p_splits jsonb
)
returns public.expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_expense public.expenses;
  v_paid_sum bigint := 0;
  v_owed_sum bigint := 0;
  v_is_update boolean := (p_expense_id is not null);
  v_action text;
  v_summary text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;

  if p_group_id is not null and not public.is_group_member(p_group_id, v_uid) then
    raise exception 'You must be a member of this group';
  end if;

  if v_is_update and not public.can_view_expense(p_expense_id) then
    raise exception 'You cannot edit this expense';
  end if;

  if jsonb_typeof(p_payers) <> 'array' or jsonb_array_length(p_payers) = 0 then
    raise exception 'At least one payer is required';
  end if;

  if jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'At least one participant is required';
  end if;

  select coalesce(sum((item ->> 'paid_minor')::bigint), 0)
  into v_paid_sum
  from jsonb_array_elements(p_payers) as item;

  select coalesce(sum((item ->> 'owed_minor')::bigint), 0)
  into v_owed_sum
  from jsonb_array_elements(p_splits) as item;

  if v_paid_sum <> p_amount_minor then
    raise exception 'Total paid (%) must equal expense amount (%)', v_paid_sum, p_amount_minor;
  end if;

  if v_owed_sum <> p_amount_minor then
    raise exception 'Total split (%) must equal expense amount (%)', v_owed_sum, p_amount_minor;
  end if;

  if p_group_id is not null then
    if exists (
      select 1 from jsonb_array_elements(p_payers) as item
      where not public.is_group_member(p_group_id, (item ->> 'user_id')::uuid)
    ) or exists (
      select 1 from jsonb_array_elements(p_splits) as item
      where not public.is_group_member(p_group_id, (item ->> 'user_id')::uuid)
    ) then
      raise exception 'All payers and split participants must belong to the group';
    end if;
  else
    if not (
      exists (select 1 from jsonb_array_elements(p_payers) as item where (item ->> 'user_id')::uuid = v_uid)
      or exists (select 1 from jsonb_array_elements(p_splits) as item where (item ->> 'user_id')::uuid = v_uid)
    ) then
      raise exception 'You must participate in a non-group expense';
    end if;
  end if;

  if v_is_update then
    update public.expenses
    set
      group_id = p_group_id,
      description = trim(p_description),
      amount_minor = p_amount_minor,
      currency = upper(p_currency),
      category = coalesce(nullif(trim(p_category), ''), 'general'),
      split_type = p_split_type,
      expense_date = coalesce(p_expense_date, current_date),
      notes = nullif(trim(coalesce(p_notes, '')), ''),
      is_settlement = coalesce(p_is_settlement, false)
    where id = p_expense_id
    returning * into v_expense;

    if v_expense.id is null then
      raise exception 'Expense not found';
    end if;

    delete from public.expense_payers where expense_id = v_expense.id;
    delete from public.expense_splits where expense_id = v_expense.id;
  else
    insert into public.expenses (
      group_id, description, amount_minor, currency, category,
      split_type, expense_date, notes, is_settlement, created_by
    )
    values (
      p_group_id,
      trim(p_description),
      p_amount_minor,
      upper(p_currency),
      coalesce(nullif(trim(p_category), ''), 'general'),
      p_split_type,
      coalesce(p_expense_date, current_date),
      nullif(trim(coalesce(p_notes, '')), ''),
      coalesce(p_is_settlement, false),
      v_uid
    )
    returning * into v_expense;
  end if;

  insert into public.expense_payers (expense_id, user_id, paid_minor)
  select
    v_expense.id,
    (item ->> 'user_id')::uuid,
    (item ->> 'paid_minor')::bigint
  from jsonb_array_elements(p_payers) as item;

  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value)
  select
    v_expense.id,
    (item ->> 'user_id')::uuid,
    (item ->> 'owed_minor')::bigint,
    nullif(item ->> 'split_value', '')::numeric
  from jsonb_array_elements(p_splits) as item;

  if v_expense.is_settlement then
    v_action := 'settlement_recorded';
    v_summary := 'Recorded payment: ' || v_expense.description;
  elsif v_is_update then
    v_action := 'expense_updated';
    v_summary := 'Updated "' || v_expense.description || '"';
  else
    v_action := 'expense_created';
    v_summary := 'Added "' || v_expense.description || '"';
  end if;

  insert into public.activity_log (group_id, expense_id, actor_id, action, summary, metadata)
  values (
    v_expense.group_id,
    v_expense.id,
    v_uid,
    v_action,
    v_summary,
    jsonb_build_object('amount_minor', v_expense.amount_minor, 'currency', v_expense.currency)
  );

  return v_expense;
end;
$$;

-- Soft delete an expense
create or replace function public.soft_delete_expense(p_expense_id uuid)
returns public.expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_expense public.expenses;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if not public.can_view_expense(p_expense_id) then
    raise exception 'Not authorized to delete this expense';
  end if;

  update public.expenses
  set deleted_at = now()
  where id = p_expense_id
    and deleted_at is null
  returning * into v_expense;

  if v_expense.id is null then
    raise exception 'Expense not found or already deleted';
  end if;

  insert into public.activity_log (group_id, expense_id, actor_id, action, summary, metadata)
  values (
    v_expense.group_id,
    v_expense.id,
    v_uid,
    'expense_deleted',
    'Deleted "' || v_expense.description || '"',
    jsonb_build_object('amount_minor', v_expense.amount_minor, 'currency', v_expense.currency)
  );

  return v_expense;
end;
$$;

-- Restore a soft-deleted expense
create or replace function public.restore_expense(p_expense_id uuid)
returns public.expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_expense public.expenses;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if not public.can_view_expense(p_expense_id) then
    raise exception 'Not authorized to restore this expense';
  end if;

  update public.expenses
  set deleted_at = null
  where id = p_expense_id
    and deleted_at is not null
  returning * into v_expense;

  if v_expense.id is null then
    raise exception 'Expense not found or not deleted';
  end if;

  insert into public.activity_log (group_id, expense_id, actor_id, action, summary, metadata)
  values (
    v_expense.group_id,
    v_expense.id,
    v_uid,
    'expense_restored',
    'Restored "' || v_expense.description || '"',
    jsonb_build_object('amount_minor', v_expense.amount_minor, 'currency', v_expense.currency)
  );

  return v_expense;
end;
$$;

-- =============================================================================
-- 6. FUNCTION PERMISSIONS (authenticated only; revoke from public/anon)
-- =============================================================================

revoke execute on function public.is_group_member(uuid, uuid) from public, anon;
revoke execute on function public.is_group_admin(uuid, uuid) from public, anon;
revoke execute on function public.are_friends(uuid, uuid) from public, anon;
revoke execute on function public.can_view_profile(uuid) from public, anon;
revoke execute on function public.can_view_expense(uuid) from public, anon;
revoke execute on function public.create_group(text, text, char, boolean) from public, anon;
revoke execute on function public.join_group_by_invite_code(text) from public, anon;
revoke execute on function public.add_friend_by_email(text) from public, anon;
revoke execute on function public.add_member_by_email(uuid, text) from public, anon;
revoke execute on function public.save_expense(uuid, uuid, text, bigint, char, text, text, date, text, boolean, jsonb, jsonb) from public, anon;
revoke execute on function public.soft_delete_expense(uuid) from public, anon;
revoke execute on function public.restore_expense(uuid) from public, anon;

grant execute on function public.is_group_member(uuid, uuid) to authenticated;
grant execute on function public.is_group_admin(uuid, uuid) to authenticated;
grant execute on function public.are_friends(uuid, uuid) to authenticated;
grant execute on function public.can_view_profile(uuid) to authenticated;
grant execute on function public.can_view_expense(uuid) to authenticated;
grant execute on function public.create_group(text, text, char, boolean) to authenticated;
grant execute on function public.join_group_by_invite_code(text) to authenticated;
grant execute on function public.add_friend_by_email(text) to authenticated;
grant execute on function public.add_member_by_email(uuid, text) to authenticated;
grant execute on function public.save_expense(uuid, uuid, text, bigint, char, text, text, date, text, boolean, jsonb, jsonb) to authenticated;
grant execute on function public.soft_delete_expense(uuid) to authenticated;
grant execute on function public.restore_expense(uuid) to authenticated;

-- =============================================================================
-- 7. BACKFILL PRIVATE SELF GROUP FOR ANY EXISTING PROFILES
-- =============================================================================

do $$
declare
  r record;
  v_self_id uuid;
begin
  for r in select id, default_currency from public.profiles loop
    insert into public.groups (name, type, default_currency, simplify_debts, created_by, is_self)
    values ('Self', 'other', r.default_currency, false, r.id, true)
    on conflict (created_by) where is_self = true do nothing
    returning id into v_self_id;

    if v_self_id is not null then
      insert into public.group_members (group_id, user_id, role)
      values (v_self_id, r.id, 'admin')
      on conflict do nothing;
    end if;
  end loop;
end;
$$;
