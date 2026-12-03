# Campaign Activation – frontend (demo)

Frontend for workflow steps 1–6 of the Campaign Activation demo: submit a brief, Opus
extracts and validates it, the product owner confirms the fields, Opus creates the
structured PDF and a Draft Jira ticket, the owner approves or rejects.

Background and decisions: [`FRONTEND-CONTEXT.md`](FRONTEND-CONTEXT.md).
API and data contract for the Opus integration: [`docs/API-CONTRACT.md`](docs/API-CONTRACT.md).

Stack: React 19 + TypeScript + Vite + MUI (Material Design 3 look) + React Router.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # validation rules vs. the JSON schema, mock workflow
npm run build      # type-check + production build into dist/
```

## Mock data layer

With no `VITE_API_BASE_URL` set, the app uses an in-browser mock of the API
(`src/api/mock/`). It keeps its data in `localStorage` ("Reset demo data" in the drawer restores the seed).

Seed cases, one in every state:

| Case | State |
|---|---|
| CA-1040 | Cancelled by Opus (couldn't open the brief) |
| CA-1041 | Cancelled by owner (rejected) |
| CA-1042 | Approved (ticket Open) |
| CA-1043 | Waiting for approval |
| CA-1044 | Waiting for owner input: the 140 Years brief with its real gaps (10 to fix, 2 to check) |
| CA-1045 | Validating (stays there, to show the screen) |

New submissions move through the states on timers (about 4 s to "Waiting for owner input",
about 3 s from confirm to "Waiting for approval"). Every new brief is "read" as the 140 Years
sample, with the campaign values from the form. A brief link containing `not-shared` makes
Opus cancel the case ("couldn't open the brief").

To use a real API, copy `.env.example` to `.env.local` and set `VITE_API_BASE_URL`.

## Layout

```
contracts/            JSON schema + sample brief (copied from the project folder)
docs/API-CONTRACT.md  endpoints, case record, statuses, findings format
src/
  api/                CaseApi interface, HTTP client, mock (seed + timers), React hooks
  config/limits.ts    character limits and format rules (TBC limits live here)
  domain/             content/case/findings types, form model mapping, validation
  components/         app shell (drawer, header), shared chips/banners/activity list
  pages/              Dashboard, Cases, Submit a brief, Case detail
  pages/case/         stepper, confirm fields (step 3), review + PDF preview (step 5), side pane
  lib/time.ts         MYT formatting
```

## Notes

- All times are shown in Malaysia Time and labelled "MYT".
- Light and dark mode: the header button switches Light / Dark / Same as system (default). Colours are M3 tokens in `src/theme.ts`, exposed as CSS variables (`m3.primary` → `var(--m3-primary)`), so screens never hard-code a colour.
- Character limits marked TBC in the schema are placeholders until the AEM template limits
  are known. Change them in `src/config/limits.ts` and in the schema together.
- No sign-in in the demo. Opus, Jira, Google Drive and AEM are not connected.
