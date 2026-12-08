# Campaign Activation – frontend API contract

The frontend talks only to this API. Today it is implemented by the in-browser mock
(`src/api/mock/mockApi.ts`). The Opus integration implements the same endpoints, and the
frontend switches to them by setting `VITE_API_BASE_URL` (client: `src/api/httpApi.ts`).

TypeScript source of truth: `src/domain/case.ts`, `src/domain/content.ts`, `src/domain/findings.ts`.
Content JSON schema: `contracts/campaign-page-request.schema.json`.

All timestamps are ISO 8601 in UTC (`2026-12-03T02:05:00.000Z`). The UI shows them in MYT (UTC+8).
Dates without a time (`goLive`) are `YYYY-MM-DD`.

Auth: HTTP basic authentication on every page and every `/api/*` route when `BASIC_AUTH_USER` and
`BASIC_AUTH_PASSWORD` are set on the server (`server/auth.ts`). Without the login: `401` with
`WWW-Authenticate: Basic`. The browser sends the login on every same-origin request once given.

## Endpoints

| Method | Path | Body | Returns | Step |
|---|---|---|---|---|
| `POST` | `/cases` | `BriefSubmission` | `CaseRecord` (status `waitingForAiValidation`) | 1 |
| `GET` | `/cases` | – | `CaseSummary[]` | – |
| `GET` | `/cases/{id}` | – | `CaseRecord` | – |
| `POST` | `/cases/{id}/confirm` | `{ "content": CampaignPageRequest }` | `CaseRecord` (status `creatingPdfAndTicket`) | 3 |
| `POST` | `/cases/{id}/decision` | `{ "decision": "approve" }` or `{ "decision": "reject", "reason": "…" }` | `CaseRecord` | 5 |
| `POST` | `/opus/owner-input` | Opus Off-Platform Task dispatch | `{ "received": true, "caseId": "CA-…" }` | 2 → 3, called by Opus only (spec 02) |
| `POST` | `/opus/approval` | Opus Off-Platform Task dispatch | `{ "received": true, "caseId": "CA-…" }` | 4 → 5, called by Opus only (spec 03) |
| `POST` | `/reset` | `{}` | `{ "ok": true }` | demo only: restores the seed cases (optional for the Opus integration) |

The demo implementation of these endpoints is `server/handler.ts` (Vercel Functions under `/api`, data in Redis).

Errors: non-2xx with `{ "message": "…" }`. The UI shows `message`.
`400` body is not JSON · `401` login missing or wrong · `404` unknown case · `409` case is not in the state the call needs (on `/confirm` and `/decision` also: Opus no longer accepts input, or the 24-hour window has passed) · `422` content or reason fails validation · `502` Opus could not start the case (`POST /cases`) or could not take the confirmed fields (`/confirm`) or the decision (`/decision`); nothing is saved.

## Opus (spec 01)

With `OPUS_API_KEY` and `OPUS_WORKFLOW_ID` set on the server, `POST /cases` starts a real Opus case
(Case API: Initiate, then Execute with the brief link and the two Jira account IDs; Cancel if Execute
fails) and saves its ID as `opusCaseId`. The case then stays in `waitingForAiValidation` until Opus
calls the app back (a later spec). Without them, the Opus steps are simulated. See
`specs/01-OpusIntegrtion-SubmitBrief.md`.

Execute Case also sends our case ID as `workflow_input_34mff8nxb`. The Off-Platform Task dispatch
carries it back as the string input `workflow_input_ugpipnbd1`. When the workflow reaches its
Off-Platform Task, Opus posts the validated brief to `POST /api/opus/owner-input`. That route skips
basic auth and needs the header `X-Opus-Webhook-Secret` = `OPUS_WEBHOOK_SECRET`
(`503` if not configured). The case moves to `waitingForOwnerInput` with `content` and `findings`
from Opus. For such a case, `POST /cases/{id}/confirm` first sends the confirmed content to the Opus
callback, then saves and moves to `creatingPdfAndTicket`. The callback URL and token are stored
server-side only and never returned. Sample dispatch: `contracts/opus-owner-input-dispatch.sample.json`.
See `specs/02-OpusIntegration-OwnerInput.md`.

When the workflow reaches its approval Off-Platform Task, Opus posts our case ID
(`workflow_input_99tma16bf`) and the Draft Jira ticket (`workflow_input_4hul029tv`, the Jira node's
JSON with `issueKeyOrId` and `issueUrl`) to `POST /api/opus/approval`, with the same webhook header. The case moves
from `creatingPdfAndTicket` to `waitingForApproval` with `jira` set (`Draft`). For such a case,
`POST /cases/{id}/decision` first sends the decision to the Opus callback as one bool, output
`workflow_output_48sjcci9t` (approved
`true`, rejected `false`; the reason stays in the app), then saves: `approved` (shown as Live) or
`cancelled`. For a clean brief Opus may skip the owner input task: the approval dispatch then
arrives while the case is still in `waitingForAiValidation`, and the case moves straight to
`waitingForApproval` with `ownerInputSkipped: true` and no `content` (the owner reviews the ticket in
Jira). See `specs/03-OpusIntegration-ApproveBrief.md`, sections 6 and 16.

The frontend reloads `GET /cases` / `GET /cases/{id}` right after its own changes, every 3 s while a case is Waiting for AI validation / Creating PDF and ticket (changed in the last 2 min), otherwise every 20 s, and only while the page is visible (the in-browser mock pushes changes instead).

## BriefSubmission (step 1)

```json
{
  "briefLink": "https://docs.google.com/document/d/…/edit",
  "campaignName": "140 Years of Innovation",
  "ownerJiraAccountId": "61e5f95aeb1fb60071977049",
  "hubJiraAccountId": "6405bb460d9b61193c2623f5"
}
```
`ownerJiraAccountId` and `hubJiraAccountId` are Jira account IDs; they only need to be non-empty.
`market`, `locale`, `goLive` are optional and no longer sent by the form (Opus reads them from the
brief). The server checks the Drive link pattern (`https://drive.google.com/…` or
`https://docs.google.com/…`), the campaign name and the two account IDs. The old names
`ownerEmail` / `hubEmail` are not accepted.

## CaseRecord

```jsonc
{
  "id": "CA-1044",
  "status": "waitingForOwnerInput",   // see statuses
  "opusCaseId": "…",                 // Opus case ID, null for simulated and seed cases
  "opusExecutionId": "…",            // Opus Off-Platform Task execution, null until Opus asks for owner input
  "ownerInputDeadline": "…",         // ISO time; Opus stops accepting the owner's input after it (24 h), or null
  "approvalDeadline": "…",           // ISO time; Opus stops accepting the approve/reject decision after it (24 h), or null
  "ownerInputSkipped": false,        // true when Opus found no issues and skipped owner input (no content)
  "briefLink": "…", "campaignName": "…", "ownerJiraAccountId": "…", "hubJiraAccountId": "…",
  "market": "Malaysia", "locale": "en-MY", "goLive": "2026-12-24",
  "createdAt": "…", "updatedAt": "…",
  "activity": [ { "at": "…", "actor": "Opus", "text": "Started extracting and validating the brief." } ],
  "content": { /* CampaignPageRequest, null until extracted or if Opus cancelled */ },
  "findings": { /* see Findings */ },
  "jira": { "key": "CAMP-219", "status": "Draft", "url": "https://…/browse/CAMP-219", "assignee": null },
  "pdfUrl": "https://…/structured-brief-CA-1044.pdf",
  "approval": { "by": "61e5f95aeb1fb60071977049", "at": "…" },          // or null
  "cancellation": { "by": "opus" | "owner", "reason": "…", "at": "…" }  // or null
}
```

- `activity[].actor` is `"Opus"`, `"Market team"` (the submitter) or a person's Jira account ID.
- `content` holds the extracted values while the case waits for the owner, and the
  owner-confirmed values from step 3 on. The PDF preview is rendered from it.
- `CaseSummary` (from `GET /cases`) is the same without `content` and `findings`.

### Statuses (6, no "Failed")

| `status` | Label | Jira |
|---|---|---|
| `waitingForAiValidation` | Waiting for AI validation | – |
| `waitingForOwnerInput` | Waiting for owner input | – |
| `creatingPdfAndTicket` | Creating PDF and ticket | – |
| `waitingForApproval` | Waiting for approval | `Draft`, unassigned |
| `approved` | Live | `Open`, assigned to hub |
| `cancelled` | Cancelled | `Cancelled` if owner rejected; no ticket if Opus cancelled |

`cancellation.by` tells the two cancel cases apart: `opus` = couldn't open the brief in step 2,
`owner` = rejected in step 5.

## Findings

Kept separate from the content JSON. An object keyed by **section-ID path**:

```json
{
  "page.metaDescription": { "status": "invalid", "source": "Page 1: “140 Years of Innovation | Mercedes-Benz Malaysia”", "comment": "48 characters and repeats the page title. The template needs 120 to 160." },
  "S8.media.altText":     { "status": "missing", "source": "Not in the brief", "comment": "The brief has no alt text. …" },
  "S1.media.dimensions.desktop": { "status": "check", "source": "Wireframe S1: “mobile 1080x1080, desktop TBC”", "comment": "…" },
  "S10.formFields.0":     { "status": "check", "source": "Wireframe S10", "comment": "…" }
}
```

Key = first segment `campaign`, `page` or a `sectionId` (`S1`…), then the property path inside
that object as in the content JSON, array items by zero-based index
(`S10.quickLinks.1.url`, `S10.formFields.0`, `page.robots.index`). Keys stay valid if sections are reordered.

| `status` | Meaning | Blocks submit? |
|---|---|---|
| `found` | Extracted fine (optional to report) | no |
| `missing` | Required value not in the brief | yes, until the owner fills it |
| `invalid` | Present but breaks a rule | yes, until fixed |
| `check` | Opus asks the owner to look (e.g. size "TBC", labels "to be confirmed") | **no** |

The frontend does not trust findings for blocking: it re-runs the schema rules
(`src/domain/validate.ts`) on every keystroke. A finding only adds the panel with
"From the brief: …" and Opus's comment under the field.

## Content JSON (CampaignPageRequest)

See `contracts/campaign-page-request.schema.json` and the sample
`contracts/campaign-page-request-final-sample.json`. The confirm screen edits sizes as
`WxH` text and maps them back to `dimensions: { desktop: {width,height}|null, mobile: … }`;
what is sent to `/confirm` always matches the schema (covered by `src/domain/validate.test.ts`).
