-- SplitMate Cloud Test Cleanup SQL
-- Removes ONLY the demo records created by demo_seed_cloud.sql (plus any extra
-- test expenses/groups involving @demo.app users).
-- Keeps your real Google / email account and its Self group untouched!

begin;

-- 1. Delete demo expenses (and any test expenses referencing @demo.app users)
--    Cascades to expense_payers and expense_splits.
delete from public.expenses
where id in (
  'e0000001-0000-4000-8000-000000000001',
  'e0000002-0000-4000-8000-000000000002',
  'e0000003-0000-4000-8000-000000000003',
  'e0000004-0000-4000-8000-000000000004',
  'e0000005-0000-4000-8000-000000000005',
  'e0000006-0000-4000-8000-000000000006',
  'e0000007-0000-4000-8000-000000000007',
  'e0000008-0000-4000-8000-000000000008',
  'e0000009-0000-4000-8000-000000000009',
  'e0000010-0000-4000-8000-000000000010'
)
or created_by in (select id from auth.users where email like '%@demo.app')
or id in (
  select expense_id from public.expense_payers
  where user_id in (select id from auth.users where email like '%@demo.app')
)
or id in (
  select expense_id from public.expense_splits
  where user_id in (select id from auth.users where email like '%@demo.app')
);

-- 2. Delete activity entries tied to demo groups or @demo.app users
delete from public.activity_log
where group_id in (
  'aaaa1111-1111-4111-8111-111111111111',
  'bbbb2222-2222-4222-8222-222222222222',
  'cccc3333-3333-4333-8333-333333333333'
)
or group_id in (
  select id from public.groups
  where created_by in (select id from auth.users where email like '%@demo.app')
)
or actor_id in (select id from auth.users where email like '%@demo.app')
or summary = 'Added "Third Wave Coffee"';

-- 3. Delete demo groups AND any Self groups owned by @demo.app users
--    (must happen before deleting auth.users because created_by is ON DELETE RESTRICT).
delete from public.groups
where id in (
  'aaaa1111-1111-4111-8111-111111111111',
  'bbbb2222-2222-4222-8222-222222222222',
  'cccc3333-3333-4333-8333-333333333333'
)
or created_by in (select id from auth.users where email like '%@demo.app');

-- 4. Delete friendships involving @demo.app users
delete from public.friendships
where user_a in (select id from auth.users where email like '%@demo.app')
   or user_b in (select id from auth.users where email like '%@demo.app');

-- 5. Delete @demo.app users (cascades to their profiles and auth identities)
delete from auth.users
where email like '%@demo.app';

commit;

-- -----------------------------------------------------------------------------
-- Optional nuclear wipe (deletes ALL app data across ALL users, keeps auth accounts):
--   truncate public.activity_log, public.expense_splits, public.expense_payers,
--            public.expenses, public.friendships, public.group_members, public.groups
--            cascade;
-- (Then re-run the backfill block in 0001_initial_schema.sql to recreate Self groups.)
-- -----------------------------------------------------------------------------
