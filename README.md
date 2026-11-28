# Textile Ledger — Customer Orders & Payments

A web app for tracking each customer's orders, payments, credit limit and grace period, with reports.

## Features

- **Customers with their own credit terms**: a maximum purchase limit and a grace period (days) for each customer, plus contact details and notes.
- **Red flag at the limit**: a customer turns **red** everywhere (lists, dashboard, reports, profile) once their limit value reaches **100%** of the limit. They turn **amber** from a warning threshold you set (default 80%).
  - In Settings you choose what is compared to the limit: the **outstanding (unpaid) balance** (the default) or **total purchases**.
- **Grace period exceeded**: an unpaid order past its due date shows a solid red **Grace period exceeded** badge with how many days late it is. The customer gets the same red flag in lists, on the dashboard and in reports, plus a red banner on their page. The flag clears once the order is paid.
- **Orders** with line items (fabric, qty, unit, rate). The due date is the order date plus the customer's grace period, and you can change it per order. Each order shows a status: *In grace period*, *Partially paid*, *Grace period exceeded* (with days late) or *Paid*.
  - When you create an order, the app shows the customer's limit usage after the order and warns in red if it goes over.
- **Payment breakdowns**: each payment is spread over open orders, oldest due date first. You can edit the amount on any line or pay one order in full. Any amount left over is kept as an advance and is automatically applied to the next unpaid order.
- **Customer statement** with a running balance (printable).
- **Reports**: Limits & balances (rows over the limit shown in red), Receivables aging, Grace period exceeded orders and Collections by date range. Each report exports to CSV (opens in Excel) and can be printed or saved as PDF.
- **Dashboard**: total outstanding, overdue, customers over the limit, collections this month, an aging chart and the most overdue orders.
- Data is saved in the browser (localStorage), with **backup and restore** to a JSON file from Settings. It ships with 10 demo customers.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (deploy anywhere)
npm test           # unit tests (Vitest)
npm run e2e        # end-to-end tests (Playwright) + screenshots in screenshots/
```

## Tech
React 19 · TypeScript · Vite · Tailwind CSS v4 · React Router · Vitest · Playwright
