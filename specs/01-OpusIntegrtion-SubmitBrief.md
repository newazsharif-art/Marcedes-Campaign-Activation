# Spec 01 – Opus integration: Submit a brief

| | |
|---|---|
| Status | Implemented (including the 2026-12-07 case ID amendment, section 4.4) |
| Date | 2026-12-07 |
| Scope | Step 1 (Submit a brief), plus basic auth for the app and the API |
| Opus API | v1 Case API, https://developer.opus.com/api-reference/v1-case/case-introduction |

## 1. Goal

When the market team submits a brief, the app starts a real case in the Opus workflow instead of the simulated one. It stores the Opus case ID on our case so later steps can track it, and shows the case as **Waiting for AI validation**. The app and its API sit behind basic authentication, so only the team can start Opus cases.

## 2. Scope

**In scope**
- Calling Opus **Initiate Case** and **Execute Case** from the server when a brief is submitted, and **Cancel Case** if execute fails.
- The workflow ID as an environment variable, used by the whole application.
- Storing the Opus case ID on the case record in Redis, with a reverse lookup.
- A new case status, `waitingForAiValidation`, set right after submit.
- Renaming `ownerEmail` / `hubEmail` to `ownerJiraAccountId` / `hubJiraAccountId` everywhere.
- HTTP basic authentication for the pages and `/api/*`.

**Out of scope (later specs)**
- Moving a case on from Waiting for AI validation. Opus will call our app when it has a result; that inbound endpoint, how it is verified, and the status changes it makes come in the next spec. The app does **not** poll Opus. In this spec a real Opus case stays in Waiting for AI validation.
- Mapping Opus results to the content JSON and findings (see `prompts/opus-brief-validation-prompt.md`).
- Validating the Jira account ID values (decided: not needed for now; non-empty only).

## 3. Current behaviour

- `SubmitBriefPage` posts `{ briefLink, campaignName, ownerEmail, hubEmail }` to `POST /api/cases` (or to the in-browser mock when `VITE_API_BASE_URL` is empty).
- `createCaseService().submitBrief` (`src/workflow/caseService.ts`) validates the input, creates `CA-<n>` with status `submitted`, and simulates Opus: `submitted` → +1.2 s `validating` → +2.4 s `waitingForOwnerInput`.
- The two Jira fields were renamed only in the UI ("Product owner Jira", "Hub person Jira"); the data still calls them `ownerEmail` / `hubEmail`.
- No authentication on the pages or the API.

## 4. Opus API used

Base URL `https://operator.opus.com`. Every call sends the header `x-service-key: <OPUS_API_KEY>` and `Content-Type: application/json`.

### 4.1 Initiate Case

`POST /api/v1/case`

```json
{
  "workflowId": "<OPUS_WORKFLOW_ID>",
  "title": "CA-1046 · 140 Years of Innovation",
  "description": "Campaign page brief submitted from Campaign Activation."
}
```

Response `201`: `{ "caseId": "<OPUS_CASE_ID>" }`. Errors: `401` (bad key), `404` (workflow not found).

### 4.2 Execute Case

`POST /api/v1/case/{caseId}/execute`

```json
{
  "payload": {
    "workflow_input_0i3t46uum": {
      "value": "<briefLink>",
      "type": "str",
      "displayName": "Campaign Brief Document Link"
    },
    "workflow_input_ab0tjz2d9": {
      "value": "<ownerJiraAccountId>",
      "type": "str",
      "displayName": "Assignee Account ID - Draft"
    },
    "workflow_input_r6kb98vwy": {
      "value": "<hubJiraAccountId>",
      "type": "str",
      "displayName": "Assignee Account ID - Approved"
    },
    "workflow_input_34mff8nxb": {
      "value": "<id>",
      "type": "str",
      "displayName": "Case ID"
    }
  }
}
```

Response `201`: `{ "success": true, "caseId": "…", "message": "Job execution started" }`. If `success` is false or an `error` object is present, treat it as a failure. Errors: `401`, `404` (case not found). The run is asynchronous: the response only means the run has been queued. No `callbackUrl` is sent in this spec.

### 4.3 Cancel Case

`POST /api/v1/case/{caseId}/cancel`, no body. Used only to clean up when execute fails after a successful initiate (section 7.1). Check the request and response shape against the Opus Cancel Case page during implementation; it wasn't reviewed for this spec.

### 4.4 Field mapping

| Opus input | Display name | Form label | Field |
|---|---|---|---|
| `workflow_input_0i3t46uum` | Campaign Brief Document Link | Brief file link | `briefLink` |
| `workflow_input_ab0tjz2d9` | Assignee Account ID - Draft | Product owner Jira | `ownerJiraAccountId` |
| `workflow_input_r6kb98vwy` | Assignee Account ID - Approved | Hub person Jira | `hubJiraAccountId` |
| `workflow_input_34mff8nxb` | Case ID | (none, set by the app) | `id` (`CA-<n>`) |

Values are trimmed and sent as strings.

**Case ID (amendment, 2026-12-07).** `workflow_input_34mff8nxb` carries our case ID, for example `CA-1046`. The case number is reserved before Initiate (section 7, step 2), so the ID is known when Execute runs. Opus passes the value through the workflow to the Off-Platform Task, which sends it back to the app as `workflow_input_ugpipnbd1`. Spec 02 uses it to find the case: Opus's `execution_id` is **not** the Opus case ID, so the `ca:opus:*` index can't be used for that. Check the display name against the Opus workflow: it is a label only, and the variable name is what counts. The campaign name is not a workflow input; it goes into the Opus case title only.

The input variable names belong to the published workflow. They live in one constant (`server/opus/workflowInputs.ts`), not in environment variables. If the workflow's inputs change, that file changes too.

## 5. Configuration

New **server-only** environment variables. None of them may have a `VITE_` prefix, because these values must never reach the browser bundle.

| Variable | Required | Value |
|---|---|---|
| `OPUS_WORKFLOW_ID` | yes, for real Opus | `b142d75b-fb2b-4184-868d-42830d16ba55` |
| `OPUS_API_KEY` | yes, for real Opus | Opus service key (secret) |
| `OPUS_BASE_URL` | no | Defaults to `https://operator.opus.com` |
| `BASIC_AUTH_USER` | yes, on Vercel | Shared username for the team |
| `BASIC_AUTH_PASSWORD` | yes, on Vercel | Shared password (secret) |

- **Vercel:** set them in Project → Environment Variables for Production and Preview. Mark `OPUS_API_KEY` and `BASIC_AUTH_PASSWORD` as sensitive.
- **Local `npm run dev:api`:** put them in `.env.local`. It is already git-ignored.
- **`.env.example`:** add the names with empty values and a comment. Never commit the key or the password.
- One module reads the Opus values: `server/opus/config.ts` exports `getOpusConfig()`, which returns `{ baseUrl, apiKey, workflowId } | null`. Every other part of the application gets the workflow ID from there.

**Opus mode switch**
- `OPUS_API_KEY` and `OPUS_WORKFLOW_ID` both set: real Opus.
- Either one missing: the simulation keeps running as it does today, so local demos and tests need no key. The server logs once which mode it is in.
- The in-browser mock (`npm run dev` with no `VITE_API_BASE_URL`) always simulates. The browser never calls Opus.

**Basic auth switch**
- `BASIC_AUTH_USER` and `BASIC_AUTH_PASSWORD` both set: auth is on.
- Either one missing: auth is off and the server logs a warning once. This keeps local development and tests simple.

## 6. Data model changes

### 6.1 Rename the Jira fields

`ownerEmail` → `ownerJiraAccountId`, `hubEmail` → `hubJiraAccountId`, in data, API and code.

```ts
/** Fields entered on the step 1 form. */
export interface BriefSubmission {
  briefLink: string;
  campaignName: string;
  /** Jira account ID of the product owner. Draft ticket assignee in Opus. */
  ownerJiraAccountId: string;
  /** Jira account ID of the hub person. Assigned once the ticket is approved. */
  hubJiraAccountId: string;
  market?: string;
  locale?: string;
  goLive?: string;
}
```

| Place | Change |
|---|---|
| `src/domain/case.ts` | `BriefSubmission` as above. `JiraTicket.assignee` comment: Jira account ID, not email |
| `src/pages/SubmitBriefPage.tsx` | Field keys, empty and example values, validation messages |
| `src/workflow/caseService.ts` | `validateSubmission`, `submitBrief`, the approve and reject activity entries and `approval.by`, the ticket assignee |
| `src/workflow/seed.ts` | Seed cases use account-ID-style values (24 hex characters) instead of emails |
| `CasesPage`, `DashboardPage`, `CaseDetailPage`, `ReviewDecision`, `CaseSidePane`, `PdfPreview` | Read the new fields. Side pane labels become "Product owner (Jira)" and "Hub person (Jira)" |
| `mockApi.test.ts`, `server/handler.test.ts` | New field names |
| `docs/API-CONTRACT.md`, `FRONTEND-CONTEXT.md`, `README.md` | New field names |

**Stored data**
- The API accepts only the new names; posting `ownerEmail` gets a `422`.
- Existing records in Redis still have `ownerEmail` / `hubEmail`. When a record is read, the store maps the old fields to the new ones if the new ones are missing, drops the old ones, and saves the record on its next write. The demo reset (`POST /api/reset`) also clears them.
- The browser mock's localStorage data uses the same mapping when it loads.

Activity entries and approvals that name a person now show the account ID, for example "Approved by 61e5f95aeb1fb60071977049". Showing Jira display names is out of scope.

### 6.2 Opus case ID

```ts
export interface CaseRecord extends BriefSubmission {
  // …existing fields…
  /** Opus case ID from Initiate Case. Null for simulated and seed cases. */
  opusCaseId: string | null;
}
```

- Returned by `GET /api/cases` and `GET /api/cases/{id}`. It isn't secret, and the case side pane shows it for tracking.
- Older records without the field are read as `null`.

### 6.3 Redis (`server/redisStore.ts`)

- The Opus case ID is saved as part of the case JSON in `ca:case:<id>`.
- New reverse index `ca:opus:<opusCaseId>` → `CA-<n>`, written in the same pipeline as the case. Kept for tracking. Spec 02 finds the case by the case ID the dispatch returns in `workflow_input_ugpipnbd1` instead, because Opus's `execution_id` is not the Opus case ID.
- `CaseStore` gains `findByOpusCaseId(opusCaseId): Promise<StoredCase | null>`. The memory and localStorage stores implement it with a scan.
- `clear()` (demo reset) also deletes the `ca:opus:*` keys.

### 6.4 Status

New status `waitingForAiValidation`, label **Waiting for AI validation**. It replaces both `submitted` and `validating`: one status from submit until Opus returns its validation.

| Place | Change |
|---|---|
| `CaseStatus`, `STATUS_LABEL` (`src/domain/case.ts`) | Remove `submitted`, `validating`; add `waitingForAiValidation` |
| `STATUS_GROUPS.inProgress` | `['waitingForAiValidation', 'creatingPdfAndTicket']` |
| `ACTIVE_STATUSES` (`src/api/httpApi.ts`) | Same as above |
| `CaseStepper.tsx` | `waitingForAiValidation: 2` |
| `CaseDetailPage.tsx` banner | One banner: "Waiting for AI validation. Opus is reading the brief and checking it against the campaign page template. The product owner is notified when the fields are ready to confirm." |
| Seed data (`src/workflow/seed.ts`) | `CA-1045` and any `submitted` seed case become `waitingForAiValidation` |
| Stored records | A stored `submitted` or `validating` status is read as `waitingForAiValidation` |
| `mockApi.test.ts` | The "case in every status" list uses the new status |
| `docs/API-CONTRACT.md` | Status table updated |

Simulation keeps working with one step: `waitingForAiValidation` → +3.6 s → `waitingForOwnerInput`, or `cancelled` for a "not-shared" link.

## 7. Submit flow (real Opus)

`POST /api/cases` (behind basic auth, section 8) → `caseService.submitBrief(input)`:

1. Validate the input: Drive or Docs link, campaign name, and both Jira account IDs non-empty.
2. Reserve the case number: `id = CA-<n>` (`store.nextNumber()`).
3. **Initiate Case** with the workflow ID, title `"<id> · <campaignName>"` and the description above. Keep `caseId`.
4. **Execute Case** with that `caseId` and the payload from section 4.2, including `id` as `workflow_input_34mff8nxb`.
5. Save the case:
   - `status: 'waitingForAiValidation'`, `opusCaseId: <caseId>`, `pending: null` (no simulated step);
   - activity: `Market team – Submitted the brief.`, then `Opus – Started Opus case <caseId>. Waiting for AI validation.`
6. Return `201` with the case record. The UI goes to `/cases/<id>` as it does today.

The Opus calls go through an injected client, so the service stays storage- and transport-independent and testable:

```ts
// src/workflow/opusClient.ts (interface only; no Node APIs)
export interface OpusCaseInputs { caseId: string; briefLink: string; ownerJiraAccountId: string; hubJiraAccountId: string }
export interface OpusClient {
  initiateCase(input: { title: string; description: string }): Promise<{ caseId: string }>;
  executeCase(caseId: string, inputs: OpusCaseInputs): Promise<void>;
  cancelCase(caseId: string): Promise<void>;
}
// server/opus/httpOpusClient.ts implements it with fetch and maps the inputs to the workflow
// variables (server/opus/workflowInputs.ts); createCaseService(store, now, opus?: OpusClient | null)
```

`server/handler.ts` passes the HTTP client when `getOpusConfig()` returns a config, and `null` otherwise (simulation).

### 7.1 Errors

| Failure | What happens | Response to the UI |
|---|---|---|
| Initiate fails (network, timeout, `401`, `404`, `5xx`) | Nothing is saved. The case number is skipped. | `502` `{ "message": "Couldn't start the Opus workflow. Try again in a few minutes." }` |
| Execute fails after a successful initiate | Call **Cancel Case** on the Opus case. If the cancel fails too, log the orphan Opus case ID. Nothing is saved either way. | `502`, same message |
| Opus config missing | Simulation, no error | `201` |

- Each Opus call times out after 15 s (`AbortSignal.timeout`). There are no automatic retries, so a failed submit never creates two running Opus cases. The user can submit again.
- Server logs hold the HTTP status and the Opus case ID, never the API key or the request headers.
- The form already shows `submitError` in an Alert and re-enables the button, so the UI needs no change for this.

## 8. Basic authentication

One shared username and password for the team, checked with HTTP basic auth.

**Where it is checked**
- `server/auth.ts` exports `checkBasicAuth(request): Response | null`. It returns a `401` response with `WWW-Authenticate: Basic realm="Campaign Activation", charset="UTF-8"` when the credentials are missing or wrong, and `null` when they are correct or auth is off. Compare the values in constant time.
- **API:** `server/handler.ts` calls it first for every `/api/*` route, including `/api/reset`. Because the check lives in the shared handler, it covers both the Vercel functions and `npm run dev:api`.
- **Pages:** a Vercel Routing Middleware (`middleware.ts` at the project root) runs the same check for every path, so the browser asks for the login when the page first opens, not halfway through the first API call. After that, the browser sends the credentials on every same-origin request, including the app's `fetch` calls, and `src/api/httpApi.ts` needs no change.

**Excluded paths**
- None in this spec. The next spec's inbound Opus endpoint will be excluded from basic auth and verified its own way.

**Behaviour**
- A failed API call with `401` shows the existing error message in the UI. The user reloads the page to get the login prompt again.
- The browser mock (`npm run dev` without `VITE_API_BASE_URL`) has no server and no auth.

## 9. UI changes (Submit a brief)

- Labels stay "Product owner Jira" and "Hub person Jira".
- Placeholder becomes `Jira account ID`. The help text adds "Jira account ID, e.g. 61e5f95aeb1fb60071977049".
- The prefilled example values become the sample account IDs `61e5f95aeb1fb60071977049` and `6405bb460d9b61193c2623f5`, and the brief link becomes the sample brief `https://docs.google.com/document/d/1_0QPwnWDaVCc2Ls9vCTdBIQOrPcLn2L6/edit` (without the `ouid` and sharing query parameters).
- The submit button reads "Submitting…" while the request runs. Opus adds two network calls, so expect a few seconds.
- The intro text stays: "Submitting creates a case in the Opus workflow."

The case side pane shows "Opus case" with the `opusCaseId` (or "Simulated" when null).

## 10. Security

- `OPUS_API_KEY` exists only in server environment variables and in the `x-service-key` header of server-to-Opus requests. It is never sent to the browser, logged, or committed.
- `BASIC_AUTH_PASSWORD` exists only in server environment variables. Basic auth sends credentials on every request, which is acceptable only over HTTPS; Vercel serves HTTPS only.
- What leaves the app for Opus: the brief link, the two Jira account IDs and our case ID. That is the intended data flow.
- Basic auth is a single shared login, with no per-user accounts and no audit of who did what. Good enough for the demo team; replace it with real sign-in before wider use.

## 11. Tests

Unit tests with a fake `OpusClient` (in `src/workflow/caseService.test.ts` or alongside `mockApi.test.ts`):

1. **Real path:** submit calls `initiateCase` once with the title `"CA-<n> · <campaignName>"`, then `executeCase` once with exactly the four payload entries in section 4.2: variable names, `type: "str"`, display names, and trimmed values from `briefLink`, `ownerJiraAccountId` and `hubJiraAccountId`, plus `workflow_input_34mff8nxb` = the new case ID (`CA-<n>`).
2. The saved case has `status: 'waitingForAiValidation'`, `opusCaseId` from initiate and `pending: null`. Reading it later doesn't change its status.
3. `findByOpusCaseId(opusCaseId)` returns the case.
4. If initiate throws, the error is a `502` WorkflowError, `cancelCase` is not called, and no case is stored.
5. If execute throws, `cancelCase` is called with the Opus case ID, the error is a `502`, and no case is stored. If `cancelCase` also throws, the result is still a `502`.
6. **Simulation path (no client):** submit gives `waitingForAiValidation`, then `waitingForOwnerInput` after 3.6 s, and `opusCaseId` is null.
7. **Rename:** a stored record with `ownerEmail` / `hubEmail` is read back with `ownerJiraAccountId` / `hubJiraAccountId`. A submit with the old names gets a `422`.
8. `httpOpusClient`: with a stubbed `fetch`, the URLs, method, `x-service-key` header and body match section 4, and `success: false` throws.
9. **Basic auth** (`server/handler.test.ts`): with the variables set, a request with no header or a wrong password gets `401` with `WWW-Authenticate`, and correct credentials pass. With the variables unset, requests pass.

Existing tests are updated for the status change and the rename. `npx tsc -b` and `npx vitest run` pass.

## 12. Acceptance criteria

- [ ] With `OPUS_API_KEY` and `OPUS_WORKFLOW_ID` set, submitting a brief creates one Opus case in workflow `b142d75b-fb2b-4184-868d-42830d16ba55`. The Opus UI shows it with the three inputs filled from the form, and the case ID in `workflow_input_34mff8nxb`.
- [ ] The new case in our app shows **Waiting for AI validation** and the Opus case ID, and stays in that status after reloads.
- [ ] The Opus case ID is in Redis on `ca:case:<id>`, and `ca:opus:<opusCaseId>` points back to the case.
- [ ] If Opus is down or the key is wrong, the form shows "Couldn't start the Opus workflow…", no case is created, and the user can submit again.
- [ ] If execute fails, the Opus case that was initiated is cancelled in Opus.
- [ ] The workflow ID is read from `OPUS_WORKFLOW_ID` only, never hard-coded in the source.
- [ ] No `ownerEmail` or `hubEmail` remains in the source, the API or newly saved records.
- [ ] On Vercel, opening any page or calling any `/api/*` route without the login gets `401` and the browser's login prompt. With the login, everything works as before.
- [ ] The API key and the basic auth password appear in no browser bundle (`dist/`), log or commit.
- [ ] Without the Opus and auth variables, the app behaves as the demo does today, except for the new status name and field names.

## 13. Decisions

Answered 2026-12-07.

| Question | Decision |
|---|---|
| How does the app learn that Opus has finished? | Opus calls our app later; no polling. Specified in the next spec. |
| Validate the Jira account ID values? | Not for now. Non-empty only. |
| Auth on `/api/cases`? | Yes: basic authentication (section 8). |
| Cancel the Opus case when execute fails after initiate? | Yes (section 7.1). |
| Rename `ownerEmail` / `hubEmail`? | Yes: `ownerJiraAccountId` / `hubJiraAccountId` (section 6.1). |
| Send a `callbackUrl` on Execute Case? | No. Spec 01 sends no callback URL; how Opus calls the app is decided in a later spec. |
| Send our case ID to Opus? | Yes, as `workflow_input_34mff8nxb` (amendment, 2026-12-07; section 4.4). Needed by spec 02 to match the Off-Platform Task dispatch to the case. |
| Who owns the basic auth login? | The project owner owns the demo username and password, sets them in Vercel and shares them with the team directly. |

## 14. Open questions

None.
