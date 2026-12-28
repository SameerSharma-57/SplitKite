-- SplitMate Cloud Test Seed SQL
-- Paste into Supabase Dashboard -> SQL Editor -> New query -> Run.
--
-- Smart behavior:
--   * Automatically attaches all demo groups/expenses/friends to YOUR existing
--     real account (first non-@demo.app user in auth.users), so you stay logged in!
--   * If no real user exists yet, it creates alice@demo.app (password: password123).
--   * Also creates 3 demo friends (password: password123):
--       bob@demo.app, carol@demo.app, dave@demo.app
--   * Safe to re-run (skips if already seeded).
--   * To remove all of this later without touching your real account, run:
--       supabase/demo_cleanup_cloud.sql

do $$
declare
  v_me    uuid;
  v_bob   uuid := '22222222-2222-4222-8222-222222222222';
  v_carol uuid := '33333333-3333-4333-8333-333333333333';
  v_dave  uuid := '44444444-4444-4444-8444-444444444444';

  v_goa   uuid := 'aaaa1111-1111-4111-8111-111111111111';
  v_flat  uuid := 'bbbb2222-2222-4222-8222-222222222222';
  v_conf  uuid := 'cccc3333-3333-4333-8333-333333333333';

  v_e1  uuid := 'e0000001-0000-4000-8000-000000000001';
  v_e2  uuid := 'e0000002-0000-4000-8000-000000000002';
  v_e3  uuid := 'e0000003-0000-4000-8000-000000000003';
  v_e4  uuid := 'e0000004-0000-4000-8000-000000000004';
  v_e5  uuid := 'e0000005-0000-4000-8000-000000000005';
  v_e6  uuid := 'e0000006-0000-4000-8000-000000000006';
  v_e7  uuid := 'e0000007-0000-4000-8000-000000000007';
  v_e8  uuid := 'e0000008-0000-4000-8000-000000000008';
  v_e9  uuid := 'e0000009-0000-4000-8000-000000000009';
  v_e10 uuid := 'e0000010-0000-4000-8000-000000000010';

  v_pw text := extensions.crypt('password123', extensions.gen_salt('bf'));
begin
  -- Skip if already seeded
  if exists (select 1 from public.groups where id = v_goa) then
    raise notice 'Demo data already exists. Run demo_cleanup_cloud.sql first if you want to re-seed.';
    return;
  end if;

  -- Attach demo data to the first real (non-@demo.app) user in auth.users
  select id into v_me
  from auth.users
  where email not like '%@demo.app'
  order by created_at asc
  limit 1;

  -- Otherwise create a fallback alice@demo.app login
  if v_me is null then
    v_me := '11111111-1111-4111-8111-111111111111';
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token
    ) values (
      v_me, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'alice@demo.app', v_pw, now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Alice Sharma","default_currency":"INR"}'::jsonb,
      now() - interval '30 days', now(), '', '', '', ''
    )
    on conflict (id) do nothing;

    insert into auth.identities (
      id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), v_me, v_me::text,
      jsonb_build_object('sub', v_me::text, 'email', 'alice@demo.app', 'email_verified', true, 'phone_verified', false),
      'email', now(), now() - interval '30 days', now()
    )
    on conflict do nothing;

    insert into public.profiles (id, email, display_name, default_currency)
    values (v_me, 'alice@demo.app', 'Alice Sharma', 'INR')
    on conflict (id) do nothing;
  end if;

  -- 1. Create 3 demo friend accounts (password: password123)
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values
  (
    v_bob, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'bob@demo.app', v_pw, now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Bob Verma","default_currency":"INR"}'::jsonb,
    now() - interval '29 days', now(), '', '', '', ''
  ),
  (
    v_carol, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'carol@demo.app', v_pw, now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Carol Patel","default_currency":"INR"}'::jsonb,
    now() - interval '28 days', now(), '', '', '', ''
  ),
  (
    v_dave, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'dave@demo.app', v_pw, now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Dave Mehta","default_currency":"INR"}'::jsonb,
    now() - interval '27 days', now(), '', '', '', ''
  )
  on conflict (id) do nothing;

  insert into auth.identities (
    id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) values
  (
    gen_random_uuid(), v_bob, v_bob::text,
    jsonb_build_object('sub', v_bob::text, 'email', 'bob@demo.app', 'email_verified', true, 'phone_verified', false),
    'email', now(), now() - interval '29 days', now()
  ),
  (
    gen_random_uuid(), v_carol, v_carol::text,
    jsonb_build_object('sub', v_carol::text, 'email', 'carol@demo.app', 'email_verified', true, 'phone_verified', false),
    'email', now(), now() - interval '28 days', now()
  ),
  (
    gen_random_uuid(), v_dave, v_dave::text,
    jsonb_build_object('sub', v_dave::text, 'email', 'dave@demo.app', 'email_verified', true, 'phone_verified', false),
    'email', now(), now() - interval '27 days', now()
  )
  on conflict do nothing;

  insert into public.profiles (id, email, display_name, default_currency) values
    (v_bob,   'bob@demo.app',   'Bob Verma',   'INR'),
    (v_carol, 'carol@demo.app', 'Carol Patel', 'INR'),
    (v_dave,  'dave@demo.app',  'Dave Mehta',  'INR')
  on conflict (id) do nothing;

  -- 2. Friendships
  insert into public.friendships (user_a, user_b) values
    (least(v_me, v_bob),    greatest(v_me, v_bob)),
    (least(v_me, v_carol),  greatest(v_me, v_carol)),
    (least(v_me, v_dave),   greatest(v_me, v_dave)),
    (least(v_bob, v_carol), greatest(v_bob, v_carol))
  on conflict do nothing;

  -- 3. Groups
  insert into public.groups (id, name, type, default_currency, simplify_debts, invite_code, created_by, created_at) values
    (v_goa,  'Goa Trip 2026',      'trip', 'INR', true,  'GOATRIP1', v_me,  now() - interval '14 days'),
    (v_flat, 'Flat 4B Roommates',  'home', 'INR', true,  'FLAT4B01', v_me,  now() - interval '20 days'),
    (v_conf, 'US Work Conference', 'trip', 'USD', false, 'USCONF01', v_bob, now() - interval '10 days');

  -- 4. Group Members
  insert into public.group_members (group_id, user_id, role) values
    (v_goa, v_me,    'admin'),
    (v_goa, v_bob,   'member'),
    (v_goa, v_carol, 'member'),
    (v_goa, v_dave,  'member'),

    (v_flat, v_me,    'admin'),
    (v_flat, v_bob,   'member'),
    (v_flat, v_carol, 'member'),

    (v_conf, v_bob, 'admin'),
    (v_conf, v_me,  'member');

  -- 5. Expenses covering EVERY split mode, multi-payer, settlement, multi-currency, 1:1 (Self), and soft-delete

  -- e1: Equal split (Goa) — Beachfront Villa ₹12,000
  insert into public.expenses (id, group_id, description, amount_minor, currency, category, split_type, expense_date, notes, is_settlement, created_by, created_at)
  values (v_e1, v_goa, 'Beachfront Villa (2 nights)', 1200000, 'INR', 'travel', 'equal', current_date - 12, 'Baga Beach booking via Airbnb', false, v_me, now() - interval '12 days');
  insert into public.expense_payers (expense_id, user_id, paid_minor) values
    (v_e1, v_me, 1200000);
  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value) values
    (v_e1, v_me,    300000, 1),
    (v_e1, v_bob,   300000, 1),
    (v_e1, v_carol, 300000, 1),
    (v_e1, v_dave,  300000, 1);

  -- e2: Multiple payers + Equal split (Goa) — Seafood Dinner ₹4,400
  insert into public.expenses (id, group_id, description, amount_minor, currency, category, split_type, expense_date, notes, is_settlement, created_by, created_at)
  values (v_e2, v_goa, 'Seafood Dinner at Curlies', 440000, 'INR', 'food', 'equal', current_date - 10, 'Split card + cash payment', false, v_bob, now() - interval '10 days');
  insert into public.expense_payers (expense_id, user_id, paid_minor) values
    (v_e2, v_me,  240000),
    (v_e2, v_bob, 200000);
  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value) values
    (v_e2, v_me,    110000, 1),
    (v_e2, v_bob,   110000, 1),
    (v_e2, v_carol, 110000, 1),
    (v_e2, v_dave,  110000, 1);

  -- e3: Exact split (Goa) — Scooter Rentals & Fuel ₹2,500
  insert into public.expenses (id, group_id, description, amount_minor, currency, category, split_type, expense_date, notes, is_settlement, created_by, created_at)
  values (v_e3, v_goa, 'Scooter Rentals & Fuel', 250000, 'INR', 'transport', 'exact', current_date - 9, 'Dave took the extra scooter on day 2', false, v_carol, now() - interval '9 days');
  insert into public.expense_payers (expense_id, user_id, paid_minor) values
    (v_e3, v_carol, 250000);
  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value) values
    (v_e3, v_me,    50000,  50000),
    (v_e3, v_bob,   50000,  50000),
    (v_e3, v_carol, 50000,  50000),
    (v_e3, v_dave,  100000, 100000);

  -- e4: Settlement (Goa) — Dave paid You ₹2,000
  insert into public.expenses (id, group_id, description, amount_minor, currency, category, split_type, expense_date, notes, is_settlement, created_by, created_at)
  values (v_e4, v_goa, 'Dave paid You', 200000, 'INR', 'general', 'settlement', current_date - 7, 'Paid via UPI', true, v_dave, now() - interval '7 days');
  insert into public.expense_payers (expense_id, user_id, paid_minor) values
    (v_e4, v_dave, 200000);
  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value) values
    (v_e4, v_me, 200000, 1);

  -- e5: Chain debt edge (Goa) — Bob paid ₹1,800 for Dave (tests Simplify Debts toggle)
  insert into public.expenses (id, group_id, description, amount_minor, currency, category, split_type, expense_date, notes, is_settlement, created_by, created_at)
  values (v_e5, v_goa, 'Parasailing tickets (Dave)', 180000, 'INR', 'entertainment', 'exact', current_date - 6, 'Booked with Bob''s voucher', false, v_bob, now() - interval '6 days');
  insert into public.expense_payers (expense_id, user_id, paid_minor) values
    (v_e5, v_bob, 180000);
  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value) values
    (v_e5, v_dave, 180000, 180000);

  -- e6: Percentage split (Flat 4B) — December Rent ₹30,000 (40% / 35% / 25%)
  insert into public.expenses (id, group_id, description, amount_minor, currency, category, split_type, expense_date, notes, is_settlement, created_by, created_at)
  values (v_e6, v_flat, 'December Rent', 3000000, 'INR', 'home', 'percent', current_date - 5, '40% / 35% / 25% room size split', false, v_me, now() - interval '5 days');
  insert into public.expense_payers (expense_id, user_id, paid_minor) values
    (v_e6, v_me, 3000000);
  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value) values
    (v_e6, v_me,    1200000, 40),
    (v_e6, v_bob,   1050000, 35),
    (v_e6, v_carol, 750000,  25);

  -- e7: Shares split (Flat 4B) — Electricity & Fiber Wi-Fi ₹3,600 (2:1:1 shares)
  insert into public.expenses (id, group_id, description, amount_minor, currency, category, split_type, expense_date, notes, is_settlement, created_by, created_at)
  values (v_e7, v_flat, 'Electricity & Fiber Wi-Fi', 360000, 'INR', 'utilities', 'shares', current_date - 3, '2:1:1 share split for AC usage', false, v_bob, now() - interval '3 days');
  insert into public.expense_payers (expense_id, user_id, paid_minor) values
    (v_e7, v_bob, 360000);
  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value) values
    (v_e7, v_me,    180000, 2),
    (v_e7, v_bob,   90000,  1),
    (v_e7, v_carol, 90000,  1);

  -- e8: Multi-currency USD (US Work Conference) — Airport Uber XL $64.00
  insert into public.expenses (id, group_id, description, amount_minor, currency, category, split_type, expense_date, notes, is_settlement, created_by, created_at)
  values (v_e8, v_conf, 'Airport Uber XL', 6400, 'USD', 'transport', 'equal', current_date - 2, 'SFO to downtown hotel', false, v_bob, now() - interval '2 days');
  insert into public.expense_payers (expense_id, user_id, paid_minor) values
    (v_e8, v_bob, 6400);
  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value) values
    (v_e8, v_me,  3200, 1),
    (v_e8, v_bob, 3200, 1);

  -- e9: Non-group 1:1 expense (appears in your Self group!) — Third Wave Coffee ₹640
  insert into public.expenses (id, group_id, description, amount_minor, currency, category, split_type, expense_date, notes, is_settlement, created_by, created_at)
  values (v_e9, null, 'Third Wave Coffee', 64000, 'INR', 'food', 'equal', current_date - 1, 'Quick 1:1 catch-up with Carol', false, v_me, now() - interval '1 day');
  insert into public.expense_payers (expense_id, user_id, paid_minor) values
    (v_e9, v_me, 64000);
  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value) values
    (v_e9, v_me,    32000, 1),
    (v_e9, v_carol, 32000, 1);

  -- e10: Soft-deleted expense (visible & restorable from Activity!)
  insert into public.expenses (id, group_id, description, amount_minor, currency, category, split_type, expense_date, notes, is_settlement, created_by, created_at, deleted_at)
  values (v_e10, v_flat, 'Duplicate Grocery Entry', 90000, 'INR', 'groceries', 'equal', current_date - 4, 'Logged twice by mistake', false, v_carol, now() - interval '4 days', now() - interval '3 days 20 hours');
  insert into public.expense_payers (expense_id, user_id, paid_minor) values
    (v_e10, v_carol, 90000);
  insert into public.expense_splits (expense_id, user_id, owed_minor, split_value) values
    (v_e10, v_me,    30000, 1),
    (v_e10, v_bob,   30000, 1),
    (v_e10, v_carol, 30000, 1);

  -- 6. Activity Log
  insert into public.activity_log (group_id, expense_id, actor_id, action, summary, metadata, created_at) values
    (v_flat, null,  v_me,    'group_created',       'Created group "Flat 4B Roommates"',   '{}'::jsonb, now() - interval '20 days'),
    (v_goa,  null,  v_me,    'group_created',       'Created group "Goa Trip 2026"',       '{}'::jsonb, now() - interval '14 days'),
    (v_goa,  null,  v_me,    'member_added',        'Added Bob Verma to "Goa Trip 2026"',  '{}'::jsonb, now() - interval '14 days' + interval '5 minutes'),
    (v_goa,  v_e1,  v_me,    'expense_created',     'Added "Beachfront Villa (2 nights)"', '{"amount_minor":1200000,"currency":"INR"}'::jsonb, now() - interval '12 days'),
    (v_conf, null,  v_bob,   'group_created',       'Created group "US Work Conference"',  '{}'::jsonb, now() - interval '10 days'),
    (v_goa,  v_e2,  v_bob,   'expense_created',     'Added "Seafood Dinner at Curlies"',   '{"amount_minor":440000,"currency":"INR"}'::jsonb,  now() - interval '10 days' + interval '2 hours'),
    (v_goa,  v_e3,  v_carol, 'expense_created',     'Added "Scooter Rentals & Fuel"',      '{"amount_minor":250000,"currency":"INR"}'::jsonb,  now() - interval '9 days'),
    (v_goa,  v_e4,  v_dave,  'settlement_recorded', 'Recorded payment: Dave paid You',     '{"amount_minor":200000,"currency":"INR"}'::jsonb,  now() - interval '7 days'),
    (v_goa,  v_e5,  v_bob,   'expense_created',     'Added "Parasailing tickets (Dave)"',  '{"amount_minor":180000,"currency":"INR"}'::jsonb,  now() - interval '6 days'),
    (v_flat, v_e6,  v_me,    'expense_created',     'Added "December Rent"',               '{"amount_minor":3000000,"currency":"INR"}'::jsonb, now() - interval '5 days'),
    (v_flat, v_e10, v_carol, 'expense_deleted',     'Deleted "Duplicate Grocery Entry"',   '{"amount_minor":90000,"currency":"INR"}'::jsonb,   now() - interval '3 days 20 hours'),
    (v_flat, v_e7,  v_bob,   'expense_created',     'Added "Electricity & Fiber Wi-Fi"',   '{"amount_minor":360000,"currency":"INR"}'::jsonb,  now() - interval '3 days'),
    (v_conf, v_e8,  v_bob,   'expense_created',     'Added "Airport Uber XL"',             '{"amount_minor":6400,"currency":"USD"}'::jsonb,    now() - interval '2 days'),
    (null,   v_e9,  v_me,    'expense_created',     'Added "Third Wave Coffee"',           '{"amount_minor":64000,"currency":"INR"}'::jsonb,   now() - interval '1 day');

  raise notice 'Demo data seeded successfully and attached to user ID: %', v_me;
end;
$$;
