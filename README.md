# SplitKite (Splitwise Clone MVP)

A single-codebase expense-splitting app for **Android** and **Web**, built with **Expo (React Native + Expo Router)**, **TypeScript**, and **Supabase (PostgreSQL + Auth + RLS)**.

## What's Included in v1 MVP

- **Auth & Profile:** Email/password sign-up & login, display name, default currency.
- **Groups & Invites:** Create Trip/Home/Couple/Other groups, shareable 8-character invite codes (copy & native share), join via code, add registered members by email.
- **Friends & 1:1 Expenses:** Add friends by email, view combined balances across groups and non-group expenses.
- **Expense Engine (Integer Minor Units):**
  - Single or **multiple payers**
  - **Equal**, **Exact**, **Percentage**, and **Shares** splits with deterministic remainder handling
  - Multi-currency ledger (kept separate per currency)
  - Edit, soft-delete, and restore expenses
- **Balances & Debt Simplification:** Per-group toggle to minimize transfers using a greedy min-cash-flow algorithm.
- **Settle Up:** Record payments between members (pre-fillable straight from suggested debts).
- **Activity Feed:** Chronological log of groups, members, expenses, edits, deletions, and settlements.

## 1. Set Up Supabase (Free Tier)

1. Go to [supabase.com](https://supabase.com) and create a new free project.
2. Open **SQL Editor → New query**, paste the contents of [supabase/migrations/0001_initial_schema.sql](./supabase/migrations/0001_initial_schema.sql), and click **Run**.
3. *(Optional for faster testing)* Go to **Authentication → Providers → Email** and turn off **Confirm email** so test accounts can sign in immediately without waiting for verification emails.
4. Go to **Project Settings → API Keys** and copy your **Project URL** and **Publishable key** (`sb_publishable_...`).

## 2. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Fill in your values:

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your-publishable-key
```

*(Legacy `EXPO_PUBLIC_SUPABASE_ANON_KEY` is still accepted as a fallback if you already have one set.)*

*(Note: this repo includes a project-local `.npmrc` pointing to `https://registry.npmjs.org/` so `npm` works even if your home `~/.npmrc` points to a private registry.)*

## 3. Run the App

Start the dev server:

```bash
npx expo start -c
```

- **Android (easiest):** Install **Expo Go** on your Android phone and scan the QR code shown in the terminal.
- **Web:** Press `w` in the terminal (or run `npm run web`).

## 4. Build Installable Android APK or Deploy Web

- **Android APK (cloud build via EAS Free Tier):**
  ```bash
  npx eas-cli@latest build -p android --profile preview
  ```
- **Static Web Bundle (Cloudflare Pages / Vercel / Netlify):**
  ```bash
  npx expo export --platform web
  ```
  Deploy the generated `dist/` folder.

## 5. Tests & Checks

```bash
npx tsc --noEmit
```
