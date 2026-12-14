# Handover: building a new branded copy of the site app

Read all of this before doing anything. It is the context from the chat that built the MSW Site app, written so a new chat can build a copy for another company.

## Who and what

- **Damian Pendleton** built and owns this app, in his own time and at his own cost. MSW UK Ltd uses it. Damian is now making bespoke copies for other subcontractors: their own branding, plus some different features for each.
- **Damian isn't a developer.** Keep replies short and plain, with no jargon. He's busy and on site, and may swear when something's broken; just fix it.
- **Be honest:** say what's tested and what isn't, and say "I don't know" rather than guess.
- When Damian asks "do you understand?", explain your plan and wait. Don't build until he says go.
- **Deploys cost him credits** (about 15 per deploy on Netlify), so batch changes into one deploy. Never deploy without him knowing.

## The source app

- **Where the code is:** GitHub `Porto1511/taste-skill`, folder `msw-site/`, branch `claude/vibrant-wright-mtpxw6`. That is the MSW app. **Don't change MSW's app or MSW's Netlify sites from the new chat.**
- **MSW live site:** https://msw-site-demo.netlify.app (the "demo" in the name is just the address; it is the real app). The Netlify site id is `db5b2f14-ba20-4099-8f26-10dda7a18e59`. Don't touch it.
- **MSW demo account copy:** https://msw-demo-account.netlify.app. Site id `499e383f-505b-422a-9b22-2666e904ec90`. Don't touch it.

## What the app does (all of this is working and tested)

**People and roles**
- `admin` and `office` are the company's own office staff.
- `operative` is a site lad, either the company's own or a subcontractor's.
- `manager` is a subcontractor company's boss: they run their own people and see their whole job.
- Logins are created by the admin. A temporary password is shown once on screen and nothing is emailed.

**Jobs**
- Jobs have areas (floors and phases).
- Access is given per job and per area ("Give them jobs" on a person's page, or People & access on the job).
- Each company only ever sees its own things. This is enforced in the database (Postgres row level security), not just hidden on screen.

**Drawings and RAMS**
- Uploaded by the office, with revisions; approved before the site sees them.
- A PDF viewer on the phone.

**Site (phones)**
- Report an issue, progress report and photo report, all with photos. The office replies.
- Handover / completion certificates and daywork sheets, signed on the phone by the client and the company, with PDF copies. Their layout copies MSW's paper forms, so **replace these with the new company's forms**.
- Deliveries, with signatures and proof photos.
- Variations.
- Timesheets for the company's own lads.
- Site diary: one entry per company per day.
- Toolbox talks:
  - a list of 25 talks, plus "write your own";
  - signed by passing the phone round, or sent out to each lad's phone;
  - a weekly done / not-done status;
  - a register PDF.
- Forms keep their drafts if the phone is closed, and the back button steps back through the form.

**PDFs**
- Built with pdf-lib in `src/server/files/certificate.ts`: certificates, daywork, delivery note, variation, site visit, site report, diary, weekly report (diary plus site reports plus toolbox talks), and the toolbox register.
- Reports and diary pages are A4 upright. Certificates are landscape, like the paper forms.
- "Send copy to client" uses the phone's share sheet. On a computer it downloads the file and opens an email.

**Office**
- Dashboard ("Needs your attention"), jobs, site reports, site visits, handovers, daywork, variations, deliveries, certificates (subcontractor tickets and cards).
- Timesheets (week view, approve), QS check (for the quantity surveyor; hours only, no rates), invoices (only the office and that company's manager see them), people and access, activity log.

**Alerts**
- Every alert appears in the app's bell, and is also sent as a phone or computer notification (web push) to anyone who has switched alerts on.
- Office staff choose "alerts for every job" or "only my jobs".

**Demo account mode**
- A separate copy for showing the app to bosses: Site / Manager / Office buttons, the "Next" button skips signatures, and the strip says "Demo account".

## Technical summary

- **Stack:** Next.js 16 (App Router, server actions; see `AGENTS.md`: it's newer than your training, so read `node_modules/next/dist/docs/`), TypeScript, Tailwind, Postgres.
- **Database:**
  - Locally, PGlite (Postgres in a file).
  - On Netlify, "Netlify Database" (Postgres).
  - Migrations are in `supabase/migrations/*.sql` and run automatically when the app starts.
  - Security helper functions live in the `app` schema; every table has RLS.
  - Server code reads and writes through `withUser(viewer.id, tx => ...)` so RLS applies.
- **Login:** the app's own logins (`local_auth` schema), with scrypt passwords.
- **Files:**
  - On Netlify, files (drawings, photos, signatures) are stored **inside the database** (`src/server/storage/db-store.ts`). For paying customers with lots of drawings, consider moving files to proper file storage; ask Damian first.
  - Every storage path must match the `SAFE_PATH` pattern in `src/server/storage/types.ts`. Add new path types there.
- **Settings (environment variables):**
  - `MSW_MODE=demo` (this is the normal hosted mode; ignore the name).
  - `MSW_LIVE=1` (the real live app: real data, no sample data).
  - `MSW_ADMIN_EMAIL`, `MSW_ADMIN_NAME`, `MSW_ADMIN_INITIAL_PASSWORD` (the first admin login).
  - `MSW_VAPID_PUBLIC_KEY`, `MSW_VAPID_PRIVATE_KEY`, `MSW_VAPID_SUBJECT` (phone alerts: make new keys for each customer).
  - `NEXT_PUBLIC_SITE_URL`.
  - For a demo-account copy: `MSW_DEMO_ACCOUNT=1` and `MSW_DEMO_PASSCODE`.
  - Check `src/server/config.ts` for the full list.
  - Never put keys or passwords in the code or in chat.
- **Tests:**
  - `npx tsc --noEmit`, then `npx eslint src e2e tests --quiet`.
  - `npx vitest run`: 118 database and server tests.
  - `npx playwright test --trace off`: 42 browser tests. Phone tests run as a Pixel 7.
  - All of these must pass before any deploy.
- **Deploy (Netlify):**
  1. The Netlify tool's deploy-site operation (with the customer's own site id) gives a command to run from the app folder.
  2. Before running it, move the big `videos/` folder out of the folder and delete `.next .data-e2e .data-video test-results`.
  3. Afterwards, move `videos/` back and check `https://<site>/api/health`.

## What is MSW-specific (change for a new company)

- `src/lib/company.ts`: company name, address, phone, email, web, brand colour, the logo (as vector paths), and `BUILT_BY` (the "Made by Damian" strip).
- The logo is also in `public/icons/` (app icons for the home screen) and `src/components/ui/logo.tsx`. Search the code for "MSW" (about 56 files mention it, mostly wording).
- The PDF certificate and daywork layouts copy MSW's paper forms. Use the new company's forms.
- Sample data in `src/server/seed/` (jobs, people and companies for the demo) is fictional, except that MSW is named.
- The 25 toolbox talks (in `supabase/migrations/20261213000100_toolbox_talks.sql`; readable copy in `docs/toolbox-talks-draft.md`) are general examples written for metal decking and netting plus general site work. Check they suit the new company's trade.
- Names of settings and code (`MSW_...`, `msw-...`) can stay as they are. Customers never see them.

## How to set up a new company's copy (recommended)

1. **A new, separate GitHub repository for each customer,** for example `newby-site`. Damian creates an empty one on GitHub and adds it to the new chat. Copy the `msw-site/` folder from `Porto1511/taste-skill` (branch above) into it, without `node_modules`, `.next`, `videos`, `.data*` or `test-results`.
2. **Rebrand:** company details, logo, colours, app name and icons, forms.
3. **Build their bespoke features** on top. Keep the core the same as MSW's where possible, so fixes can be copied across later.
4. **A new Netlify site for each customer,** with its own database and settings (new alert keys, their admin login, `MSW_LIVE=1`). Damian may want the hosting account in the customer's name, so they pay for it directly.
5. Run all the tests, show Damian, deploy once, and check health.
6. Optionally, a demo-account copy for showing the customer's bosses.

## Things that caught us out before

- A test that resets a login's password can break later tests that sign in as the same person. Use a different person.
- Playwright: an exact button name is sometimes needed (`{ name: "Send", exact: true }`) when a page has "Send copy to client" too.
- The first test server can still be running on the same port. Stop servers you start, by their process id.
- Never show the word "demo" on a customer's live app, except in a demo-account copy, where it says "Demo account".
