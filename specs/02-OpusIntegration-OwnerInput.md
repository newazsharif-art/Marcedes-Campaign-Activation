# Spec 02 – Opus integration: Owner input (off-platform task)

| | |
|---|---|
| Status | Implemented |
| Date | 2026-12-07 |
| Scope | Step 2 → 3 → 4: Opus hands the validated brief to the app, the owner fixes it, the app returns it to Opus |
| Opus docs | Off-Platform Task, https://developer.opus.com/tasks/off-platform-task.md |
| Depends on | Spec 01 (`opusCaseId`, `ca:opus:*` index, basic auth, `getOpusConfig()`) |

## 1. Goal

When Opus has extracted and validated the brief, the workflow reaches an **Off-Platform Task** node. Opus posts the result to our app. The app stores the content JSON and findings on the case and moves it to **Waiting for owner input**. The product owner fixes the flagged fields on the confirm screen and clicks **Confirm and submit**. The app then calls the Opus callback with the confirmed content, the workflow resumes, and the case moves to **Creating PDF and ticket**.

## 2. Scope

**In scope**
- A new inbound endpoint `POST /api/opus/owner-input` that receives the Off-Platform Task dispatch. It is excluded from basic auth and checked with a shared secret header instead.
- Parsing the dispatch body and mapping it to `content`, `findings` and the case fields (section 5).
- Storing the callback details (URL, token, header name) on the case, server-side only.
- Changing `POST /api/cases/{id}/confirm` for real Opus cases: validate, then call the Opus callback, then save (section 7).
- Status changes: `waitingForAiValidation` → `waitingForOwnerInput` on dispatch, and `waitingForOwnerInput` → `creatingPdfAndTicket` once the callback succeeds.
- A change to spec 01's submit: Execute Case also sends our case ID (`CA-<n>`) as the new workflow input `workflow_input_34mff8nxb`, so the dispatch can name our case (section 5.1).
- The 24-hour Opus deadline for owner input: shown on the confirm screen and checked before the callback (section 7.1).

**Out of scope (later specs)**
- Moving a case on from Creating PDF and ticket: Opus reporting the Draft ticket and PDF, and the approve/reject decision going back to Opus. In this spec a real Opus case stays in Creating PDF and ticket after confirm.
- Changes to the confirm screen layout. It already renders `content` and `findings` in this shape.
- Simulated (no Opus config) and seed cases. They keep working as they do today.
- `outcome: "cancel"` and callbacks with `status: "failed"`. Decided: in this demo the workflow never routes a cancel to this task, and the app never fails the step. A dispatch whose outcome isn't `"ok"` is rejected with `422` (section 5.2).

## 3. Current behaviour

- With real Opus (spec 01), a submitted case stays in `waitingForAiValidation` with `opusCaseId` set, and nothing ever moves it on.
- `confirmFields` validates the content with `validateForm(toFormModel(content))`, saves it, sets `creatingPdfAndTicket` and schedules the simulated `createTicket` step.
- Every `/api/*` route and every page is behind basic auth (`server/auth.ts`, `middleware.ts`).

## 4. Opus Off-Platform Task contract

From the Opus docs (link above):

- **Dispatch:** Opus posts JSON to the webhook URL configured on the task, with the **webhook headers** configured for the workspace. It expects a `200` within the dispatch timeout (15 s by default). The `200` only confirms receipt. On a network error or `408`, `425`, `429`, `500`, `502`, `503` or `504`, Opus retries up to 3 times with backoff. Any other `4xx` fails the step at once.
- Opus does **not** send the callback details again. The app must store `execution_id` and the whole `callback` block when the dispatch arrives.
- **Callback:** `POST <callback.url>` with header `<callback.token_header>: <callback.token>` and `Content-Type: application/json`:
  ```json
  { "status": "success", "output_data": { "<variable_name>": <bare value>, … } }
  ```
  - Values are **bare** (a string, a boolean, null). Never wrap them as `{ "value": …, "type": … }`. Opus applies the types from `expected_output_schema`.
  - Every key in `output_data` must be a declared output. An undeclared key gets `422`, and the token is not spent.
  - Opus also accepts `{ "status": "failed", "error": "<message>" }` to fail the step. The app doesn't use it in this demo.
- **Callback responses:** `200` accepted, and the workflow resumes. `401` means the token is wrong or already used, or the execution no longer accepts callbacks. `404` means no such execution. `422` means an undeclared output.
- The token is **single-use**: after one successful callback, any replay gets `401`. The step doesn't time out while the owner works, but the execution has a deadline: **24 hours** from the dispatch in this workflow. A callback after that deadline gets `401`.

### 4.1 Opus setup (done once in the Opus workflow, by the project owner)

| Setting | Value |
|---|---|
| Off-Platform Task webhook URL | `https://<app-domain>/api/opus/owner-input` |
| Webhook header | `X-Opus-Webhook-Secret: <OPUS_WEBHOOK_SECRET>` |
| Workflow input (new) | `workflow_input_34mff8nxb` (str), our case ID `CA-<n>`, sent by Execute Case on submit |
| Task inputs | `workflow_input_linn6vjjn` (json_string), the output of the validation agent node, **and** `workflow_input_zp9942a8k` (str), the case ID from the workflow input `workflow_input_34mff8nxb`, passed through unchanged |
| Task deadline | 24 hours |
| Task outputs | the three outputs in section 7.2 |

Webhook headers are set per workspace, and Opus never shows their values again once saved. Keep the secret in a password manager as well as in Vercel.

## 5. Dispatch body and mapping

Sample body: the real dispatch for execution `9c8096bc-…`, saved as `contracts/opus-owner-input-dispatch.sample.json` with the callback token replaced by `REDACTED` and the case ID input added. Shape:

```jsonc
{
  "execution_id": "9c8096bc-8859-4d23-8628-3be4658d7f49",
  "workflow_id": "b142d75b-fb2b-4184-868d-42830d16ba55",
  "workflow_name": "Mercedes Campaign Activation",
  "inputs": {
    "workflow_input_zp9942a8k": { "type": "str", "value": "CA-1046" },   // added by this spec; not in the original sample
    "workflow_input_linn6vjjn": {
      "type": "json_string",
      "value": "{\"outcome\":\"ok\",\"content\":{…},\"findings\":{…},\"summary\":{\"blocking\":1,\"checks\":14}}"
    }
  },
  "callback": {
    "url": "https://operator.opus.com/v1/execution/callback/9c8096bc-…",
    "token": "<secret, single-use>",
    "token_header": "X-Opus-Callback-Token"
  },
  "expected_output_schema": {
    "workflow_output_kmqc8zx1s": { "type": "json_string", "display_name": "Verified Campaign Brief JSON", "is_nullable": true },
    "workflow_output_vgm5txk1m": { "type": "bool", "display_name": "Review Status", "is_nullable": true },
    "workflow_output_r835jdkp7": { "type": "str", "display_name": "JIRA Assignee Account ID", "is_nullable": true }
  }
}
```

`inputs.workflow_input_linn6vjjn.value` is a **JSON string**. Parsed, it is the validation agent's output from `prompts/opus-brief-validation-prompt.md`:
`{ "outcome": "ok", "content": CampaignPageRequest, "findings": Findings, "summary": {…} }`. The prompt can also return `{ "outcome": "cancel", … }`, but the workflow doesn't route that to this task in the demo.

### 5.1 Finding the case

`execution_id` is **not** the Opus case ID from spec 01, so it can't be used for the lookup. Instead, our case ID travels through the workflow:

1. **On submit (change to spec 01):** Execute Case sends a fourth input:
   ```json
   "workflow_input_34mff8nxb": { "value": "CA-1046", "type": "str", "displayName": "Case ID" }
   ```
   The case number is already reserved before Initiate (spec 01, section 7, step 2), so the ID is known. Add `caseId` to `OpusCaseInputs` and to `WORKFLOW_INPUTS` in `server/opus/workflowInputs.ts`. Check the display name against the Opus workflow: it is a label only, and the variable name is what counts.
2. **On dispatch:** the Off-Platform Task passes the value back in `inputs.workflow_input_zp9942a8k.value`. The task's input has its own variable name. If that input is missing or empty, the app falls back to `inputs.workflow_input_34mff8nxb.value`. (Changed 2026-12-07 after the first real dispatch: it had no `workflow_input_34mff8nxb` and was refused with `400`.)

| Step | Rule |
|---|---|
| 1 | `workflow_id` must equal `OPUS_WORKFLOW_ID`. Otherwise `400`. |
| 2 | `inputs.workflow_input_zp9942a8k.value`, or failing that `inputs.workflow_input_34mff8nxb.value`, must be a string matching `^CA-\d+$`. Otherwise `400` `{ "message": "The dispatch has no case ID." }`. When a dispatch is refused, the app logs the input variable names and value types it received, never the values. |
| 3 | `store.get(caseId)`. Not found: `404` `{ "message": "No case CA-<n>." }`. Opus fails the step. Nothing is stored. |
| 4 | The case must be a real Opus case (`opusCaseId` not null). Seed and simulated cases: `409`. |

`execution_id` is still stored (`opusTask.executionId`). It identifies a repeat of the same dispatch (section 6.2) and shows in the side pane. The `ca:opus:<id>` index from spec 01 stays, but this spec doesn't use it.

### 5.2 Field mapping

| Dispatch | Case field | Rule |
|---|---|---|
| `execution_id` | `opusTask.executionId` | String, required |
| `callback.url` | `opusTask.callbackUrl` | Must be `https://` on the host of `OPUS_BASE_URL` (`operator.opus.com`). Otherwise `400`. This stops a forged dispatch from making the server post to another site. |
| `callback.token` | `opusTask.callbackToken` | Non-empty string. **Secret** (section 9). |
| `callback.token_header` | `opusTask.callbackTokenHeader` | Defaults to `X-Opus-Callback-Token`. Must match `^[A-Za-z0-9-]+$`. |
| `expected_output_schema` keys | `opusTask.outputNames` | Kept so the callback sends only declared keys (section 7.2). |
| `inputs.workflow_input_zp9942a8k.value` (fallback `workflow_input_34mff8nxb`) | finds the case (5.1) | Not stored again; it is the case `id` |
| value `.outcome` | must be `"ok"` | Anything else: `422` `{ "message": "Opus did not return content for the owner." }`. Log it; the case stays in Waiting for AI validation. |
| value `.content` | `content` | Must pass the structure check in 5.3 |
| value `.findings` | `findings` | Cleaned as in 5.3 |
| value `.content.campaign.market` / `.locale` / `.goLive` | `market` / `locale` / `goLive` | Fill the case fields so the side pane shows them. The form no longer sends them (spec 01). |
| value `.content.campaign.name` | stays in `content` only | `campaignName` keeps the name the market team typed. If they differ, Opus reports it as a finding (as in the sample). |
| value `.summary` | not stored | The app counts findings itself with `countFindings`. The sample shows why: its summary says 1 blocking and 14 checks, but the findings hold 1 `invalid`, 1 `missing` and 15 `check`. |

The input variable names (`workflow_input_linn6vjjn`, `workflow_input_zp9942a8k`, `workflow_input_34mff8nxb`) and the three output names live in `src/workflow/opusWorkflow.ts`, not in environment variables. The Execute Case inputs stay in `server/opus/workflowInputs.ts`.

### 5.3 Structure check and cleaning

The content arrives **with gaps on purpose**. The owner fixes them in step 3, so the dispatch is **not** run through `validateForm`. Instead:

- **Content:** `toFormModel(content)` must not throw. In addition, `sections` is an array of 1–20 items, each with a unique non-empty `sectionId` and a `type` in `hero | textImage | ctaBanner | form`. Otherwise `422` `{ "message": "The Opus content is not in the expected format." }`.
- **Findings:** keep only entries whose value is an object with `status` in `found | missing | invalid | check` and string `source` and `comment`. Drop any other entry and log its key. A finding on a path the form doesn't show (the sample's `S7.cta.text` on a null `cta`) is kept. The confirm screen shows it under the matching field when there is one. Section 10 covers findings that match no field.

## 6. Inbound endpoint `POST /api/opus/owner-input`

### 6.1 Authentication

- **Excluded from basic auth**, in both `server/handler.ts` and `middleware.ts`. Opus can't do the basic auth challenge. It can only send the fixed webhook header.
- The request must carry `X-Opus-Webhook-Secret` equal to `OPUS_WEBHOOK_SECRET`, compared in constant time, reusing the helper in `server/auth.ts`. A missing or wrong header gets `401` with no detail.
- `OPUS_WEBHOOK_SECRET` not set: the endpoint answers `503` `{ "message": "Opus webhook is not configured." }` and logs it. It is never open without a secret.
- The other checks (workflow ID, known execution, callback host, case status) add defence in depth. They don't replace the secret.

### 6.2 Request handling

1. Check the secret (6.1). Read the JSON body, at most 1 MB. A body that isn't JSON or is too large gets `400`.
2. Validate the top level and find the case (5.1). Parse the input value (`JSON.parse`). A string that doesn't parse gets `422`.
3. Check the case status:
   - `waitingForAiValidation`: continue.
   - Already processed this `execution_id` (`opusTask.executionId` matches and the status is `waitingForOwnerInput` or later): answer `200` again and change nothing. Opus retries on 5xx and timeouts, so the same dispatch can arrive twice.
   - Anything else: `409` `{ "message": "This case is not waiting for AI validation." }`.
4. Apply 6.3, save, and answer `200` `{ "received": true, "caseId": "CA-<n>" }`.

The work is a few Redis calls, well inside the 15 s dispatch timeout. Nothing calls Opus during the dispatch.

### 6.3 `outcome: "ok"`

- `content`, `findings`, `market`, `locale`, `goLive` and `opusTask` as in 5.2.
- `status: 'waitingForOwnerInput'`, `pending: null`.
- Activity: `Opus – Extracted <n> sections. Flagged <flagged> fields and <checks> to check. Waiting for the product owner to confirm.` This is the same text as the simulation, counted with `countFindings`.

For the sample: 10 sections, flagged 2 (`page.metaDescription` invalid, `S7.cta.text` missing), 15 to check.

## 7. Owner confirms: `POST /api/cases/{id}/confirm` (real Opus)

A case is "real Opus" for this step when it has `opusTask` with a `callbackToken`. Seed and simulated cases keep today's path: save, then simulated `createTicket`.

### 7.1 Flow

1. Load the case. Status must be `waitingForOwnerInput` (else `409`, as today).
2. **Deadline:** if `now > opusTask.deadlineAt`, answer `409` `{ "message": "The 24-hour window for this case has passed. Submit the brief again to start a new case." }` without calling Opus. A late callback would only get `401`.
3. Validate the content with `validateForm(toFormModel(content))`, as today (`422` with the count). Findings with status `check` never block. The form rules decide, not the findings.
4. Take a short lock so that a double click can't send two callbacks: Redis `SET ca:lock:<id> 1 NX EX 30`. If it's taken: `409` `{ "message": "This case is already being submitted." }`. (Memory and localStorage stores: an in-process flag.)
5. **Call the Opus callback** (7.2). Timeout 15 s, no automatic retry.
6. On `200`:
   - `content` = the confirmed content, `status: 'creatingPdfAndTicket'`, `pending: null` (no simulated step);
   - clear `opusTask.callbackToken` (spent), set `opusTask.callbackSentAt`;
   - activity: `<ownerJiraAccountId> – Confirmed the fields and submitted them.`, then `Opus – Received the confirmed fields. Creating the structured PDF and the Draft ticket.`;
   - save, release the lock, return `200` with the case.
7. On failure, nothing is saved and the case stays in Waiting for owner input with the owner's edits still in the browser form:

| Callback result | Response to the UI | Notes |
|---|---|---|
| Network error, timeout, `5xx` | `502` `{ "message": "Couldn't send the confirmed fields to Opus. Try again in a few minutes." }` | The owner can submit again. The token is not spent. |
| `422` (undeclared output) | `502`, same message | A setup bug: log the response body. |
| `401` (token spent or execution closed) | `409` `{ "message": "Opus no longer accepts input for this case. Submit the brief again to start a new case." }` | Log it. If the cause is a lost response to a successful callback, see the note below. |
| `404` | `409`, same as `401` | |

**Lost response.** If Opus accepts the callback but our server never sees the `200` (a timeout after delivery), a retry gets `401`. The case then can't tell whether Opus resumed. For the demo, show the `409` message and check the case in the Opus UI. Making this case self-healing is out of scope.

### 7.2 Callback body

```json
{
  "status": "success",
  "output_data": {
    "workflow_output_kmqc8zx1s": "<JSON.stringify(confirmed CampaignPageRequest)>",
    "workflow_output_vgm5txk1m": true,
    "workflow_output_r835jdkp7": "<ownerJiraAccountId>"
  }
}
```

| Output | Type | Value |
|---|---|---|
| `workflow_output_kmqc8zx1s` Verified Campaign Brief JSON | json_string | The confirmed content JSON as a **string** (`JSON.stringify`, no findings, no summary) |
| `workflow_output_vgm5txk1m` Review Status | bool | `true`: the owner completed the review |
| `workflow_output_r835jdkp7` JIRA Assignee Account ID | str | `ownerJiraAccountId` of the case (the user assigned to the checking task) |

- Header: `<opusTask.callbackTokenHeader>: <opusTask.callbackToken>`, plus `Content-Type: application/json`. No `x-service-key`; the callback uses only its own token.
- Send only keys that are in `opusTask.outputNames`. If one of the three is missing from the stored schema, log a warning and leave it out, so the callback doesn't get `422`.

### 7.3 Code shape

```ts
// src/workflow/opusClient.ts (interface only, as in spec 01)
export interface OpusCallback { url: string; tokenHeader: string; token: string }
export type OpusCallbackResult = { ok: true } | { ok: false; status: number | null; reason: string };
export interface OpusClient {
  // …spec 01 methods…
  /** POST to an Off-Platform Task callback. Never throws for HTTP errors; returns the status. */
  sendCallback(cb: OpusCallback, body: { status: 'success'; output_data: Record<string, unknown> }): Promise<OpusCallbackResult>;
}

// src/workflow/caseService.ts
receiveOwnerInputTask(dispatch: unknown): Promise<{ caseId: string; changed: boolean }>; // section 6
// confirmFields(id, content) gains the real Opus branch in section 7.1
```

The dispatch parsing and mapping (section 5) live in a pure module, `src/workflow/opusOwnerInput.ts`, so they can be tested without HTTP. The Opus variable names come from `server/opus/workflowInputs.ts`. Pass them in, or move the constants to `src/workflow/` so the service can import them without Node APIs.

## 8. Data model and storage

```ts
/** Off-Platform Task details from the Opus dispatch (spec 02). Stored server-side only. */
export interface OpusTask {
  executionId: string;
  callbackUrl: string;
  callbackTokenHeader: string;
  /** Single-use secret. Null once the callback has succeeded. Never sent to the browser. */
  callbackToken: string | null;
  outputNames: string[];
  receivedAt: string;
  /** receivedAt + 24 h: the Opus execution deadline. */
  deadlineAt: string;
  callbackSentAt: string | null;
}

export interface StoredCase extends CaseRecord {
  pending?: …;
  opusTask?: OpusTask | null;   // storage-only, like `pending`
}
```

- `opusTask` is **storage-only**. `toRecord()` strips it with `pending`, so `GET /api/cases` and `GET /api/cases/{id}` never return the token or the callback URL.
- `CaseRecord` gains two public fields, both `null` on older, seed and simulated records:
  - `opusExecutionId: string | null`, shown in the side pane as "Opus execution";
  - `ownerInputDeadline: string | null`, the ISO time from `opusTask.deadlineAt`, shown on the confirm screen.
- The 24 hours is one constant, `OPUS_OWNER_INPUT_DEADLINE_MS` in `src/config/limits.ts`, next to the other limits.
- Redis: no new keys except the lock `ca:lock:<id>` (TTL 30 s). `clear()` also deletes `ca:lock:*`.

## 9. Configuration

| Variable | Required | Value |
|---|---|---|
| `OPUS_WEBHOOK_SECRET` | yes, for the dispatch endpoint | Random secret, at least 32 characters (e.g. `openssl rand -base64 32`). The same value goes in the Opus workspace webhook header `X-Opus-Webhook-Secret`. |

- Server-only, no `VITE_` prefix. Mark it sensitive in Vercel (Production and Preview). Add the name to `.env.example` with an empty value and a comment.
- Read in `server/opus/config.ts` next to the others.
- The callback needs no new variable. Its URL and token come from the dispatch.

## 10. UI changes

- No new screen. The confirm screen already shows `content` with findings under the fields.
- **Findings with no field.** A finding whose key matches no rendered field (sample: `S7.cta.text` when S7 has no button) is listed at the top of its section card under "Other Opus notes", with the same finding panel. Page-level keys go on the Campaign and page card. Without this, the owner would never see the S7 note.
- Confirm button: shows "Submitting…" while the request runs (it now includes an Opus call). On `502` / `409`, show the message in the existing Alert and keep the form as it is.
- Banner for Creating PDF and ticket (real Opus): "Opus is creating the structured PDF and the Draft Jira ticket." The existing text is fine if it already says this.
- Side pane: "Opus execution" with `opusExecutionId` when set.
- **Deadline:** when `ownerInputDeadline` is set, the confirm screen's amber banner adds "Confirm by <date, time> MYT. After that, Opus closes this case." Once the deadline has passed, the banner turns red and says "The 24-hour window has passed. Submit the brief again to start a new case.", the Confirm button is disabled, and the "Submit the brief again" action opens the prefilled form.

## 11. Security

- The dispatch endpoint is the app's only unauthenticated-by-login route. The shared secret header protects it (constant-time compare, `503` when not configured). It never returns case data, only `{ received, caseId }`.
- **The callback token is a secret.** It is stored only in Redis inside `opusTask`, never returned by the API, never logged (log the execution ID instead), and cleared after the callback succeeds.
- **No SSRF:** the server posts only to a callback URL on the configured Opus host, over `https://`.
- The content and findings from Opus are data. The UI renders them as text (React escaping), never as HTML.
- The sample in `contracts/` has the callback token replaced. Don't commit real tokens. The token in the original sample was single-use, but treat any token as live.
- Body size is capped at 1 MB (Vercel's own limit is 4.5 MB).

## 12. Tests

With a fake `OpusClient` and the sample dispatch (`contracts/opus-owner-input-dispatch.sample.json`):

1. **Submit (spec 01 change):** Execute Case gets four inputs, including `workflow_input_34mff8nxb` = the new case ID.
2. **Mapping:** the sample, with `workflow_input_zp9942a8k` set to a real Opus case in `waitingForAiValidation`, gives `waitingForOwnerInput`, 10 sections, 17 findings, `market` Malaysia, `locale` en-MY, `goLive` 2026-12-24, and an activity entry saying "Flagged 2 fields and 15 to check".
3. `GET` the case: no `opusTask`, no token anywhere in the JSON. `opusExecutionId` is set, and `ownerInputDeadline` is the dispatch time plus 24 h.
4. **Auth:** no secret or a wrong secret gets `401`. A secret not configured gets `503`. Basic auth is **not** required on this route even when it is on.
5. A missing or malformed case ID gets `400`. An unknown case ID gets `404`. A seed or simulated case gets `409`. An `outcome` other than `ok` gets `422`. Wrong `workflow_id` gets `400`. A callback URL on another host gets `400`. An input value that isn't JSON gets `422`. Content without `sections` gets `422`. Nothing is stored in any of these cases.
6. **Idempotent:** the same dispatch twice gets `200` both times, and the case changes once (one activity entry).
7. A dispatch for a case in `creatingPdfAndTicket` with a different execution ID gets `409`.
8. **Confirm, real Opus:** a valid confirm calls `sendCallback` once with the stored URL, header and token, and the body from 7.2 (content as a string equal to `JSON.stringify(content)`, `true`, the owner ID). Then the status is `creatingPdfAndTicket`, the token is null, and there is no `pending` step.
9. Confirm with invalid content gets `422`, and `sendCallback` is not called.
10. Callback fails with `503` or a timeout: `502`, the status stays `waitingForOwnerInput`, the token is kept, and a second confirm calls the callback again. Callback `401`: `409`.
11. Two confirms at once: one callback, one `409`.
12. **Deadline:** confirming after `deadlineAt` gets `409`, and `sendCallback` is not called.
13. **Simulated / seed cases:** confirm works as today, with no callback.
14. `httpOpusClient.sendCallback`: with a stubbed `fetch`, the URL, method, token header and body match 7.2, and there is no `x-service-key` header.

`npx tsc -b` and `npx vitest run` pass.

### Manual check (local)

```bash
# npm run dev:api with .env.local: OPUS_API_KEY, OPUS_WORKFLOW_ID, OPUS_WEBHOOK_SECRET=dev-secret.
# The endpoint needs the Opus config (else 503). Submit a brief first (a real Opus case) and note its case ID
curl -X POST http://localhost:5173/api/opus/owner-input \
  -H "Content-Type: application/json" -H "X-Opus-Webhook-Secret: dev-secret" \
  --data @contracts/opus-owner-input-dispatch.sample.json   # with inputs.workflow_input_zp9942a8k.value set to that case ID
```

## 13. Acceptance criteria

- [ ] Submitting a brief sends the case ID to Opus as `workflow_input_34mff8nxb`. The Opus UI shows it on the case.
- [ ] When the Opus workflow reaches the Off-Platform Task, the case shows **Waiting for owner input** within a few seconds, with the extracted fields and Opus's findings on the confirm screen.
- [ ] For the sample brief, the confirm screen flags the meta description, shows the S7 button note, and shows the 15 checks.
- [ ] The owner can't submit until the form rules pass. Checks never block.
- [ ] After **Confirm and submit**, the Opus execution resumes with the confirmed content JSON, review status `true` and the owner's Jira account ID. The case shows **Creating PDF and ticket**.
- [ ] If Opus is down at confirm time, the owner sees "Couldn't send the confirmed fields to Opus…", keeps their edits, and can try again.
- [ ] The dispatch endpoint rejects calls without the secret, and works without the basic auth login.
- [ ] The callback token and webhook secret appear in no API response, browser bundle, log or commit.
- [ ] The confirm screen shows the confirm-by time in MYT. After 24 hours it blocks submit and offers "Submit the brief again".
- [ ] Without Opus config, the demo behaves as today.

## 14. Decisions

Answered 2026-12-07.

| Question | Decision |
|---|---|
| How does Opus authenticate to the app? | Workspace webhook header `X-Opus-Webhook-Secret` = `OPUS_WEBHOOK_SECRET` (section 6.1). |
| Which case does a dispatch belong to? | `execution_id` is not the Opus case ID. Our case ID is sent on submit as `workflow_input_34mff8nxb` and returned in the dispatch as `workflow_input_zp9942a8k` (section 5.1). |
| Cancel outcome / failed callback | Not in this demo. The workflow doesn't route a cancel here, and the app never sends `status: "failed"`. A non-`ok` outcome gets `422`. |
| What is "JIRA Assignee Account ID"? | The product owner, `ownerJiraAccountId`. |
| Verified Campaign Brief JSON | The confirmed content JSON only, without findings or summary. |
| Execution deadline | 24 hours from the dispatch. Shown on the confirm screen and checked before the callback. |
| Order on confirm: save first or call Opus first? | Call Opus first and save only after its `200`. |
| Opus `summary` counts | Ignored. The app counts the findings itself. |

## 15. Open questions

None. Check the display name of `workflow_input_34mff8nxb` against the Opus workflow during implementation (section 5.1).
