# MR Daily Tracking Web App

Mobile-first installable PWA for Medical Representatives (MRs) and a live Admin Dashboard built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase** (Auth, Postgres, RLS, Private Storage), and **ExcelJS**.

---

## Features Implemented
- **MR Mobile App (`/mr`)**:
  - 360px mobile-first layout with zero horizontal overflow, installable PWA (`manifest.webmanifest` + Service Worker).
  - Mobile number + 4-digit PIN login (`inputMode="numeric"`), 30-day persistent session, 15-minute lockout after 5 wrong PINs, deactivated MR blocking.
  - **Start Day**: pre-filled read-only HQ, multi-select + custom Working Area chips, optional Joint Working & Selfie, automatic GPS + server start time.
  - **Add Visit**: direct camera capture compressed to ~300 KB / max 1280px, Person Met, Firm/Shop, pre-filled Place, 4 large Type buttons (`Chemist`, `Doctor`, `Stockist`, `Hospital`), Productive toggle + required `> 0` Order Value ₹, Notes, automatic GPS + server/client time.
  - **Offline Sync**: IndexedDB queue with UUID `client_id` idempotency (`Pending sync` badge, auto-sync when online, End Day blocked until synced).
  - **End Day & History**: live TC / PC / POB totals, remarks, confirmation popup, 60-day read-only MR history.
- **Admin Portal (`/admin`)**:
  - Separate Email + Password login verified server-side.
  - Live Dashboard with KPI cards, Date/HQ/Search filters, sortable MR table with bottom Total row, and in-place Accordion row expansion (with inline Previous/Yesterday/Next/Date-picker controls, readable GPS + Google Maps links, private photo popup).
  - Reports (`/admin/reports`): Day-level & Visit-level reports with `.xlsx` Excel export matching screen numbers exactly.
  - Manage MRs & Lists (`/admin/mrs`): Add MR, Edit, Deactivate/Reactivate (never delete), Reset PIN, manage HQs & Working Areas, toggle `photo_required`, and view Audit Log.
  - **11:59 PM IST Auto-Close**: Postgres function `auto_close_open_days()` + `/api/cron/auto-close` endpoint scheduled via `vercel.json` (`29 18 * * *` UTC = 23:59 IST).

---

## 1. Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project values:

```bash
cp .env.example .env.local
```

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-only, never expose publicly) |
| `MR_PIN_PEPPER` | Long random secret suffix appended to 4-digit MR PINs on the server |
| `CRON_SECRET` | Bearer secret protecting `/api/cron/auto-close` |

---

## 2. Database & Storage Setup (Supabase)

1. Open your Supabase project's **SQL Editor**.
2. Run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) to create all tables, views (`day_log_totals`), `auto_close_open_days()`, RLS policies, and the private `visit-photos` storage bucket.
3. Run [`supabase/migrations/002_seed.sql`](supabase/migrations/002_seed.sql) to populate initial HQs and Working Areas (edit as needed).

---

## 3. How to Add an Admin

1. In Supabase Dashboard, go to **Authentication → Users → Add user → Create new user**.
2. Enter the admin's email and password, and check **Auto Confirm User**.
3. Copy the new user's **UUID**.
4. Run [`supabase/create_admin.sql`](supabase/create_admin.sql) in the SQL Editor with that UUID, name, and email.
5. Sign in at `/admin/login`.

---

## 4. Local Development & Verification

```bash
npm install
npm run dev
```

Run checks:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## 5. Deployment (Vercel + Supabase)

1. Push the repository to GitHub (under the client's GitHub organization/account).
2. Import the repository into **Vercel** (create staging & production environments under the client's Vercel account).
3. Add all environment variables from `.env.example` in Vercel Project Settings.
4. `vercel.json` automatically configures the daily **11:59 PM IST** (`29 18 * * *` UTC) cron call to `/api/cron/auto-close` (set `CRON_SECRET` in Vercel environment variables; Vercel sends `Authorization: Bearer $CRON_SECRET`). Alternatively, enable `pg_cron` in Supabase using the commented line in `001_initial_schema.sql`.
