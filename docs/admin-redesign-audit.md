# Admin redesign: Phase 1 audit

Branch: `admin-redesign-shell` (preview only, not merged to `main`)
Target: `bagdrop.co/admin` (the light Dashboard & Bookings app)

## 1. Two admin apps, not one

| | `/admin` (this repo, `app/(admin)/admin`) | `/admin-1/admin` (Bagdrop OS) |
|---|---|---|
| Sidebar | Light, white, orange active state | Dark navy, grouped OPERATE / COMMERCE |
| Modules | Dashboard & Bookings, Lead, Group Bookings, Payment Received, LR, MGAS Codes, Tripsheet, Invoice, Customers, Operations Center, Reports, Settings, Route Pricing, LR Route Master, Branches, Vendors, Route Templates, Lost Inquiries | Command centre, Booking workflow, Shipments · quotes & payments, LR & trips, Live tracking, Exceptions, Flights, Capacity & roster, Clients · master, CRM, Pricing engine, Identity & compliance, Y2K-WED bond desk |
| Theme | Light only. 0 `dark:` classes across 38 admin pages | Light workspace, dark sidebar |

Status: the `/admin-1/admin` app is not in this repo's `app/(admin)` tree. Its source and Vercel project still need to be confirmed before any change there.

## 2. Findings on `/admin`

Visual and UX:
- No theme system. `tailwind.config.ts` sets `darkMode: ['class']` but no page or component uses it.
- Sidebar: light and grey, with no brand block colour. Brief asks for navy.
- Status labels are defined per page (`STATUS_CONFIG` in `page.tsx`) and shown as raw codes in other places (`quote_sent`, `indemnity_bond_signed`). Needs one shared status map.
- Dashboard (`app/(admin)/admin/page.tsx`, 2,576 lines in one file): business overview, funnel, revenue, upcoming operations, upcoming bookings and trip operations all in one component. Trip operations sits below the fold.
- Pink "Group / Wedding Bookings" banner at the top of the dashboard, off-palette and shown on every visit.
- Orange is used for nav, tracking IDs, primary buttons, alerts and "driver not assigned". Brief asks it to be reserved for key actions.
- Three ID formats (BDA-, BDL-, BDP-) appear across the two apps. One display convention is needed.

Data to verify before redesigning cards (do not hide in the redesign):
- Payments received card shows 37 but the funnel shows 35.
- Payments received (Rs.3,30,120) is higher than Revenue (Rs.2,36,250) plus Outstanding (Rs.56,490). Check definitions in the backend (advances, refunds, pending verification).

## 3. Shell changes in this branch

- `components/admin/AdminSidebar.tsx`: navy sidebar (`#172334`, border `#223247`), white brand text, orange active bar, muted section labels, red-tinted logout hover. Mobile drawer uses the same navy. Nav order, labels, hrefs, logout and the founder-spec comments are unchanged.

Not yet changed (next batches): dark theme tokens and toggle, shared status map, dashboard layout, tables, forms, other pages.

## 4. Plan

1. Shell and tokens: sidebar (done), then a shared status map and page header.
2. Dashboard: section order, funnel, and reconciled card definitions.
3. Operational modules in batches: Bookings and Payments first, then LR and Tripsheet, Invoice, Customers, Reports, Settings.
4. Dark theme: add `dark:` variants per batch, so no page is ever in a different theme from the shell.
5. QA on preview: desktop, tablet and mobile widths; light and dark; search, filters and pagination; forms.

Nothing merges to `main` without owner approval.

## 5. Verification

- Syntax check on `AdminSidebar.tsx` passed (TypeScript transpile, 0 diagnostics).
- Full type-check and build not run in this sandbox (dependencies not installed; the earlier full `tsc` run did not finish on the Windows checkout). Rely on the Vercel preview build.
