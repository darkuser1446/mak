# Admin Portal — Quick User Guide

## 1. Sign In
Open `/admin/login` and sign in with your Admin email and password.

## 2. Live Dashboard (`/admin`)
- View **Total Active MRs**, **Present**, **Not Started**, **Total Calls**, and **Total POB ₹** for any date (defaults to today).
- Filter by **Date**, **HQ**, or **MR Name**; click any column header to sort.
- **Click any MR row** to expand their day details and visit timeline in place:
  - Click a photo thumbnail to view the full photo.
  - Click **Map** to open Google Maps at the visit GPS coordinates.
  - Use **Previous day**, **Yesterday**, **Next day**, or the inline **Date picker** inside the row to inspect past days without leaving the table.
  - Use **Edit** on a visit or **Reopen Day** when a correction is needed (every change is logged in the Audit Log).

## 3. Reports & Excel Export (`/admin/reports`)
- Filter by **Date Range**, **HQ**, and **MR** (single or all).
- Switch between **Day-level** (1 row per MR per day) and **Visit-level** (1 row per visit with Map & Photo links).
- Click **Export to Excel (.xlsx)** — exported totals match the screen exactly.

## 4. Manage MRs, HQs & Settings (`/admin/mrs`)
- **Add MR**: Enter Name, 10-digit Mobile, HQ, and initial 4-digit PIN.
- **Edit / Reset PIN / Deactivate**: Never delete an MR; use **Deactivate** so historical reports remain intact.
- **HQs & Working Areas**: Add or enable/disable HQs and towns.
- **Require Photo (`photo_required`)**: Toggle whether visit photos are mandatory.
- **Audit Log**: Review all admin edits, PIN resets, and day reopens.
