# Campaign Activation – frontend (demo)

Frontend for workflow steps 1–6 of the Campaign Activation demo: submit a brief, Opus
extracts and validates it, the product owner confirms the fields, Opus creates the
structured PDF and a Draft Jira ticket, the owner approves or rejects.

Background and decisions: [`FRONTEND-CONTEXT.md`](FRONTEND-CONTEXT.md).
API and data contract for the Opus integration: [`docs/API-CONTRACT.md`](docs/API-CONTRACT.md).

Stack: React 19 + TypeScript + Vite + MUI (Material Design 3 look) + React Router.
Demo API: Vercel Functions (`api/`) + Upstash Redis.

## Run

```bash
npm install
npm run dev        # http://localhost:5173 – in-browser mock, data in this browser only
npm run dev:api    # same, but through the real /api handler (in-memory store, or Redis if configured)
npm test           # validation vs. the JSON schema, workflow, API handler
npm run build      # type-check + production build into dist/
```

## Two data modes

| | `npm run dev` (no `VITE_API_BASE_URL`) | Vercel / `npm run dev:api` (`VITE_API_BASE_URL=/api`) |
|---|---|---|
| API | in-browser mock (`src/api/mock/`) | HTTP → `api/*` functions → `server/handler.ts` |
| Data | `localStorage`, per browser | Redis, **shared by everyone using the site** |
| Updates | pushed every 0.5 s | after your own actions at once; every 3 s while Opus is working on a case, otherwise every 20 s |

Both run the same workflow code (`src/workflow/caseService.ts`), so they behave alike.
"Reset demo data" in the drawer restores the seed cases (on Vercel, for everyone).

## Deploy to Vercel (with shared data)

1. Import the GitHub repo in Vercel. Keep the detected Vite settings.
2. Project → **Storage** → connect an **Upstash Redis** database (Marketplace). This sets
   `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Project → **Settings → Environment Variables**: add `VITE_API_BASE_URL` = `/api`
   (all environments). It is read at build time, so redeploy after adding it.
4. Optional, for the real Opus workflow (spec 01): add `OPUS_API_KEY` (sensitive) and
   `OPUS_WORKFLOW_ID`. Without them the Opus steps are simulated. For the owner input step
   (spec 02) also add `OPUS_WEBHOOK_SECRET` (sensitive), and in Opus set the Off-Platform Task
   webhook URL to `https://<app-domain>/api/opus/owner-input` with the workspace header
   `X-Opus-Webhook-Secret: <same value>`. For the approval step (spec 03) set the approval
   Off-Platform Task webhook URL to `https://<app-domain>/api/opus/approval` with the same header.
5. Add `BASIC_AUTH_USER` and `BASIC_AUTH_PASSWORD` (sensitive) to put the site and the API
   behind one shared login. Without them there is no login.
6. Redeploy. The first request seeds the 6 demo cases.

Without step 3 the deployed site still works, on the per-browser mock.
`vercel.json` sends every non-API path to the app, so deep links work.

Redis keys (prefix `ca:`): `ca:case:<id>` (case JSON), `ca:ids` (set of IDs),
`ca:next` (case number counter), `ca:seeded`, `ca:opus:<opusCaseId>` (our case ID for an Opus case), `ca:lock:<id>` (30 s lock while a confirm or a decision calls Opus).

## Simulated Opus

Seed cases, one in every state:

| Case | State |
|---|---|
| CA-1040 | Cancelled by Opus (couldn't open the brief) |
| CA-1041 | Cancelled by owner (rejected) |
| CA-1042 | Live (approved, ticket Open) |
| CA-1043 | Waiting for approval |
| CA-1044 | Waiting for owner input: the 140 Years brief with its real gaps (10 to fix, 2 to check) |
| CA-1045 | Waiting for AI validation (stays there, to show the screen) |

A new submission moves on by itself: about 4 s to "Waiting for owner input", about 3 s from
confirm to "Waiting for approval". Each pending step is stored on the case with a due time
and applied when the case is next read, so it works in serverless functions without timers.
Every new brief is "read" as the 140 Years sample, with the campaign values from the form.
A brief link containing `not-shared` makes Opus cancel the case ("couldn't open the brief").

## Layout

```
api/                  Vercel Functions (thin; all logic in server/handler.ts)
server/               HTTP handler, Redis store
contracts/            JSON schema + sample brief (copied from the project folder)
docs/API-CONTRACT.md  endpoints, case record, statuses, findings format
src/
  api/                CaseApi interface, HTTP client, browser mock, React hooks
  workflow/           case workflow service, seed data, in-memory/localStorage store
  config/limits.ts    character limits and format rules (TBC limits live here)
  domain/             content/case/findings types, form model mapping, validation
  components/         app shell (drawer, header), shared chips/banners/activity list
  pages/              Dashboard, Cases, Submit a brief, Case detail
  pages/case/         stepper, confirm fields (step 3), review + PDF preview (step 5), side pane
  lib/time.ts         MYT formatting
```

Code under `src/workflow`, `src/domain` and `src/config` also runs on the server: keep
relative value imports ending in `.js` there (Node ES modules need the extension).

## Notes

- All times are shown in Malaysia Time and labelled "MYT".
- Light and dark mode: the header button switches Light / Dark / Same as system (default). Colours are M3 tokens in `src/theme.ts`, exposed as CSS variables (`m3.primary` → `var(--m3-primary)`), so screens never hard-code a colour.
- Character limits marked TBC in the schema are placeholders until the AEM template limits
  are known. Change them in `src/config/limits.ts` and in the schema together.
- No sign-in in the demo: anyone with the URL can submit, approve or reset. Use Vercel
  Deployment Protection if the site should be private. Opus, Jira, Google Drive and AEM are not connected.
