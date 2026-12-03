# VFashion — Customer Orders & Payments

A web app for tracking each customer's orders, payments, credit limit and grace period, with reports.

## Features

- **Customers with their own credit terms**: a maximum purchase limit and a grace period (days) for each customer, plus contact details and notes.
- **Red flag at the limit**: a customer turns **red** everywhere (lists, dashboard, reports, profile) once their limit value reaches **100%** of the limit. They turn **amber** from a warning threshold you set (default 80%).
  - In Settings you choose what is compared to the limit: the **outstanding (unpaid) balance** (the default) or **total purchases**.
- **Grace period exceeded**: an unpaid order past its due date shows a solid red **Grace period exceeded** badge with how many days late it is. The customer gets the same red flag in lists, on the dashboard and in reports, plus a red banner on their page. The flag clears once the order is paid.
- **Orders** with line items (fabric, qty, unit, rate). The due date is the order date plus the customer's grace period, and you can change it per order. Each order shows a status: *In grace period*, *Partially paid*, *Grace period exceeded* (with days late) or *Paid*.
  - When you create an order, the app shows the customer's limit usage after the order and warns in red if it goes over.
- **Payment breakdowns**: each payment is spread over open orders, oldest due date first. You can edit the amount on any line or pay one order in full. Any amount left over is kept as an advance and is automatically applied to the next unpaid order.
- **Old balance (fast start)**: when adding an existing customer, enter just what they owe (or the credit they have) as of a date, with a due date. It becomes an "Opening balance" entry that counts toward their limit and grace period. New orders and payments are recorded normally from then on, and payments settle the old balance first.
- **Add a customer with their history**: the New customer form can also take their past orders (each with an order date, due date and items) and the payments they've already made (each with a date, amount and method). Payments are applied automatically to the orders that existed on their date, and a summary warns if the customer starts over their limit.
- **Customer statement** with a running balance (printable).
- **Reports**: Limits & balances (rows over the limit shown in red), Receivables aging, Grace period exceeded orders and Collections by date range. Each report exports to CSV (opens in Excel) and can be printed or saved as PDF.
- **Dashboard**: total outstanding, overdue, customers over the limit, collections this month, an aging chart and the most overdue orders.
- **Backup and restore**: *Settings → Backup & restore* downloads everything as a `.json` file. **Import backup** shows what's in the file before replacing your data. **Clear all data** asks you to type DELETE first.
- **Short amounts**: amounts of a million or more show as e.g. *LKR 1.92M* on summary cards and phone cards. Hover or long-press to see the exact figure. Tables, statements and CSV exports always show exact amounts.
- **Two storage modes**:
  - **Browser only** (default, no setup): data is saved in this browser, with backup and restore to a file from Settings. It ships with 10 demo customers.
  - **Cloud** (Supabase, free plan): sign-in with email and password, data shared across all devices and staff, live updates when someone else makes a change, and a team list that controls who has access.

## Mobile

The app is designed phone-first:
- Lists show as cards on phones and as tables on larger screens.
- A bottom tab bar and a floating **+** button give quick access to new orders, payments and customers.
- Forms open as bottom sheets, and inputs are sized so iPhones do not zoom in when you tap them.
- No page scrolls sideways (this is checked by automated tests).
- Tip: open the site in your phone's browser and choose **Add to Home Screen** to use it like an app.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (deploy anywhere)
npm test           # unit tests (Vitest)
npm run e2e        # end-to-end tests (Playwright) for browser-only and cloud mode (simulated Supabase) + screenshots in screenshots/
```

## Customers per owner (cloud mode)

Each customer is **managed by** one team member:
- A new customer is assigned to whoever creates it.
- You can reassign a customer from its page (*Managed by*) or from the customer form.
- After signing in, everyone starts on **My customers**. The dashboard, orders, payments, reports and alert counts then cover only their customers and the orders and payments for them.
- The **View** switcher (in the sidebar, or under the top bar on phones) changes to **All customers**, a specific team member's customers, or **Unassigned**.
- Search (Ctrl+K) always searches every customer.

This is a view filter, not a permission: every team member can still open any customer.

**Projects set up before this feature:** run [`supabase/migrations-2026-11-managed-by.sql`](supabase/migrations-2026-11-managed-by.sql) once in the SQL Editor. Then use **Customers → Assign all to me** for existing customers, or reassign them one by one.

## Cloud setup (shared data and logins), about 10 minutes

1. **Create a free Supabase project** at <https://supabase.com> → *New project*. Pick a region close to you (e.g. Mumbai or Singapore for Sri Lanka) and save the database password somewhere safe.
2. **Create the tables**: *SQL Editor* → *New query* → paste all of [`supabase/schema.sql`](supabase/schema.sql) → *Run*.
3. **Make yourself the owner**: in a new query, run this with your own email:
   ```sql
   insert into public.members (email, role) values ('you@yourbusiness.com', 'owner')
   on conflict (email) do update set role = 'owner';
   ```
4. **Allow sign-in links back to your site**: *Authentication* → *URL Configuration* → set **Site URL** to your public address (e.g. `https://textile-order.vercel.app`) and add `https://textile-order.vercel.app/**` under *Redirect URLs* (plus `http://localhost:5173/**` for local testing). Use the public production domain, never a long deployment/preview address such as `textile-order-abc123-you.vercel.app`, because those sit behind Vercel's login and confirmation links would fail.
5. **Get your keys**: *Project Settings* → *API Keys* → copy the **Project URL** and the **publishable** key (`sb_publishable_…`; older projects call it the *anon public* key). Never use the **secret** key in the app.
6. **Give the keys to the app**:
   - Locally: copy `.env.example` to `.env.local` and fill both values, then run `npm run dev`.
   - On your host: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as environment variables, then redeploy.
7. Open the app → **Create account** with the email from step 3 → confirm the email → sign in.
8. Already have data in the browser? Go to *Settings* → **Upload browser data to cloud**.
9. **Add staff**: *Settings* → *Team* → add their email. They then open the app and choose *Create account* with that same email. People who are not on the team list can sign up but see nothing.

The publishable (anon) key is safe to put in the website. Access is enforced in the database by row level security: only emails on the team list can read or write, and only owners can manage the team.

## Hosting (free)

The app builds to static files (`npm run build` → `dist/`), so any static host works.

**Cloudflare Pages** (recommended: free, unlimited bandwidth, works with private repos)
1. <https://dash.cloudflare.com> → *Workers & Pages* → *Create* → *Pages* → *Connect to Git* → pick this repo.
2. Build command: `npm run build` · Output directory: `dist`.
3. *Environment variables*: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (leave them out for browser-only mode).
4. Deploy. Every push redeploys automatically. You can add your own domain under *Custom domains*.

Netlify and Vercel work the same way (build `npm run build`, publish `dist`).

**Moving to paid later**: upgrade the plan in the same Cloudflare or Supabase dashboard. Your address, data and code stay the same.

## Tech
React 19 · TypeScript · Vite · Tailwind CSS v4 · React Router · Supabase (Postgres, Auth, Realtime) · Vitest · Playwright
