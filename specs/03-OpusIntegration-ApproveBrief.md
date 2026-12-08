# Spec 03 – Opus integration: Approve brief (off-platform task)

| | |
|---|---|
| Status | Implemented |
| Date | 2026-12-08 |
| Scope | Step 4 → 5 → 6: Opus hands the Draft Jira ticket to the app, the product owner approves or rejects, the app returns the decision to Opus |
| Opus docs | Off-Platform Task, https://developer.opus.com/tasks/off-platform-task.md |
| Depends on | Spec 02 (webhook secret, dispatch envelope parsing, callback client, lock) |

## 1. Goal

After the owner confirms the fields (spec 02), Opus builds the structured PDF and creates a Draft Jira ticket. The workflow then reaches a second **Off-Platform Task** node. Opus posts the ticket details to the app, and the case moves to **Waiting for approval**. The product owner opens the Jira ticket from the link, checks it, and clicks **Approve** or **Reject**. The app calls the Opus callback with the decision. When Opus accepts it, the case moves to **Live** (approved) or **Cancelled** (rejected).

## 2. Scope

**In scope**
- A new inbound endpoint `POST /api/opus/approval` for the approval task dispatch. Same protection as spec 02: no basic auth, `X-Opus-Webhook-Secret` header instead. `GET` is a reachability check.
- Parsing the dispatch: our case ID and the Jira ticket (key and `issueUrl`) (section 5).
- Storing the callback details on the case, server-side only, separate from the owner input task.
- `POST /api/cases/{id}/decision` for real Opus cases: validate, call the Opus callback, then save (section 7).
- Status changes: `creatingPdfAndTicket` → `waitingForApproval` on dispatch; `waitingForApproval` → `approved` (shown as **Live**) or `cancelled` once the callback succeeds.
- The label of `approved` changes from "Approved (ticket Open)" to **Live**, everywhere (all cases, not only Opus ones). The status value stays `approved`, so stored records need no migration.
- A 24-hour decision deadline, shown on the decision card and checked before the callback.
- A clean brief: Opus skips the owner input task and goes straight to approval (section 16).

**Out of scope**
- The PDF file. The dispatch doesn't carry it; the owner checks it on the Jira ticket. The app keeps showing its own preview of the confirmed content. `pdfUrl` stays null for Opus cases.
- Sending the reject reason to Opus. Decided: the callback carries only the approve/reject bool. The reason is required in the app and kept on the case.
- Opus reporting back after it updates Jira. Decided: the app sets Live / Cancelled as soon as Opus answers `200`.
- Simulated (no Opus config) and seed cases. They keep working as they do today.

## 3. Current behaviour

- A real Opus case stays in `creatingPdfAndTicket` after confirm (spec 02, section 2). Nothing moves it on.
- `decide` (simulated) sets `approved` with the ticket `Open` and assigned to the hub person, or `cancelled` with the ticket `Cancelled` and the reason. No Opus call.

## 4. Opus contract

Same Off-Platform Task contract as spec 02, section 4: dispatch with the workspace webhook header, `200` to confirm receipt, retries on 5xx and timeouts, single-use callback token, bare values in `output_data`, `401` once the token is spent or the execution is closed.

The approval task runs in the **same execution** as the owner input task, so its `execution_id` is very likely the same as spec 02's. The app therefore keeps the two tasks apart by which endpoint was called, never by `execution_id`.

### 4.1 Opus setup and variable names

| Setting | Value |
|---|---|
| Off-Platform Task webhook URL | `https://<app-domain>/api/opus/approval` |
| Webhook header | `X-Opus-Webhook-Secret: <OPUS_WEBHOOK_SECRET>` (the same workspace header as spec 02) |
| Task inputs | `workflow_input_99tma16bf` (str): our case ID `CA-<n>`; `workflow_input_4hul029tv` (json_string): the Jira node's output for the Draft ticket |
| Task output | `workflow_output_48sjcci9t` (bool) "Ticket Review Result": `true` approved, `false` rejected |
| Task deadline | 24 hours |

The names live in `APPROVAL_TASK` in `src/workflow/opusWorkflow.ts`.

The execution ID is not used to find the case: the case ID input names it, as in spec 02.

## 5. Dispatch body and mapping

```jsonc
{
  "execution_id": "…",
  "workflow_id": "<OPUS_WORKFLOW_ID>",
  "inputs": {
    "workflow_input_99tma16bf": { "type": "str", "value": "CA-1046" },
    "workflow_input_4hul029tv": {
      "type": "json_string",
      "value": "{\"summary\":\"140 Years of Innovation | Mercedes-Benz\",\"priority\":\"Lowest\",\"issueType\":\"\",\"description\":\"…\",\"issueKeyOrId\":\"OPUSDEMO-10\",\"assigneeAccountId\":\"61e5f95aeb1fb60071977049\",\"issueUrl\":\"https://growthops.atlassian.net/jira/browse/OPUSDEMO-10\"}"
    }
  },
  "callback": { "url": "https://operator.opus.com/v1/execution/callback/…", "token": "<secret>", "token_header": "X-Opus-Callback-Token" },
  "expected_output_schema": { "workflow_output_48sjcci9t": { "type": "bool", … } }
}
```

| Step | Rule |
|---|---|
| 1 | Envelope as spec 02: `workflow_id` = `OPUS_WORKFLOW_ID`, `execution_id` present, callback URL `https://` on the Opus host, token present, token header `^[A-Za-z0-9-]+$`. Otherwise `400`. (Shared code: `src/workflow/opusDispatch.ts`.) |
| 2 | `workflow_input_99tma16bf.value` matches `^CA-\d+$`. Otherwise `400` `The dispatch has no case ID.` |
| 3 | `workflow_input_4hul029tv.value` parses as a JSON object (an object value is also accepted). Otherwise `422`. |
| 4 | `issueUrl` is a valid `https://` URL. Otherwise `422` `The dispatch has no Jira ticket URL.` It becomes `jira.url`, the link the owner opens. |
| 5 | Jira key: `issueKeyOrId` if it matches `^[A-Z][A-Z0-9]+-\d+$` (it can be a numeric ID), else the `/browse/<KEY>` part of `issueUrl`. Neither: `422`. |
| 6 | `workflow_output_48sjcci9t` is declared in `expected_output_schema`. Otherwise `422` `The approval task does not declare the approved output.`, and the log lists the declared outputs. (A setup error: fail the step now rather than at decision time.) |
| 7 | `store.get(caseId)`: not found `404`; not a real Opus case (`opusCaseId` null) `409`. |

`summary`, `priority`, `issueType`, `description` and `assigneeAccountId` are not stored.

## 6. Inbound endpoint `POST /api/opus/approval`

Authentication, body limit (1 MB), logging and the `GET` reachability check are the same as spec 02, section 6, sharing one handler.

Case status:
- `creatingPdfAndTicket`: continue.
- `waitingForAiValidation` and no owner input task received (`opusTask` null): continue as **owner input skipped** (section 16).
- Already processed: the case has an approval task with this `execution_id` and the status is `waitingForApproval`, `approved` or `cancelled`: answer `200` and change nothing.
- Anything else: `409` `This case is not creating the PDF and ticket.`

On success:
- `jira = { key, status: 'Draft', url, assignee: null }`, `status: 'waitingForApproval'`, `pending: null`;
- `approvalTask` stored (same shape as spec 02's `OpusTask`), `approvalDeadline` = now + 24 h;
- activity: `Opus – Created Draft ticket <KEY>. Waiting for approval.`;
- answer `200` `{ "received": true, "caseId": "CA-<n>" }`.

## 7. Owner decides: `POST /api/cases/{id}/decision` (real Opus)

A case takes this path when it has `approvalTask` with a `callbackToken`. Others keep the simulated path.

1. Status must be `waitingForApproval` (else `409`, as today).
2. Validate the body as today: `approve`, or `reject` with a reason of at least 5 characters (`422`). Done before any Opus call.
3. Deadline passed: `409` `The 24-hour window for this decision has passed. Submit the brief again to start a new case.` No Opus call.
4. Lock `ca:lock:<id>` (30 s). Taken: `409` `This case is already being decided.`
5. Callback, 15 s timeout, no retry:
   ```json
   { "status": "success", "output_data": { "workflow_output_48sjcci9t": true } }
   ```
   `false` for reject. The reason is not sent.
6. On `200`, as the simulated path, plus the token is cleared and `callbackSentAt` set:
   - approve: `approved` (Live), ticket `Open`, assignee = hub person, `approval` set; activity `<owner> – Approved.` then `Opus – Received the approval. Opening <KEY> and assigning it to <hub>.`
   - reject: `cancelled`, ticket `Cancelled`, `cancellation = { by: 'owner', reason }`; activity `<owner> – Rejected. Reason: “…”` then `Opus – Received the rejection. Cancelling <KEY>.`
7. On failure nothing is saved:

| Callback result | Response | Message |
|---|---|---|
| Network error, timeout, `5xx`, `422` | `502` | `Couldn't send your decision to Opus. Try again in a few minutes.` |
| `401`, `404` | `409` | `Opus no longer accepts a decision for this case. Check the case in Opus.` |

## 8. Data model

- Storage-only: `approvalTask?: OpusTask | null` on `StoredCase`, stripped by `toRecord()` like `opusTask`.
- Public: `approvalDeadline: string | null` on `CaseRecord` (null for older, seed and simulated cases; `upgrade()` fills it).
- `OPUS_APPROVAL_DEADLINE_MS` (24 h) in `src/config/limits.ts`.
- No new Redis keys; the lock is shared with confirm (a case is never in both steps).

## 9. Configuration

No new variables. The endpoint uses `OPUS_WEBHOOK_SECRET` and the Opus config from specs 01–02.

## 10. UI changes

- `STATUS_LABEL.approved` = **Live**; the dashboard group and the stepper's last step say Live.
- Decision card (Waiting for approval):
  - an **Open <KEY> in Jira** button (new tab) at the top, so the owner checks the ticket before deciding;
  - "Decide by <date, time> MYT." when `approvalDeadline` is set; once passed, a red message and both buttons disabled;
  - buttons show "Approving…" / "Rejecting…" while the request runs; errors in the existing Alert;
  - reject helper text for Opus cases: "Kept on this case. Opus only receives that you rejected the ticket." (simulated keeps "Recorded on the Jira ticket as a comment.").
- Live banner: "Live. <KEY> is Open and assigned to <hub>." The sentence about a Jira comment is shown only for simulated cases.

## 11. Security

As spec 02: shared secret, constant-time compare, callback only to the Opus host over `https://`, token never returned or logged and cleared after use. The Jira URL from Opus is rendered as a link, so it must be `https://` (no `javascript:` URLs).

## 12. Tests

1. Dispatch (the real ticket value) for a real Opus case in `creatingPdfAndTicket`: `waitingForApproval`, Draft ticket `OPUSDEMO-10` with `issueUrl`, `approvalDeadline` = dispatch + 24 h, one activity entry. `GET` shows no `approvalTask` or token.
2. `issueKeyOrId` that isn't a key: the key comes from `issueUrl`.
3. Refused, nothing stored: no or bad case ID `400`, wrong workflow `400`, foreign callback host `400`, no ticket input or not JSON `422`, no or non-https `issueUrl` `422`, no key `422`, approved output not declared `422`, unknown case `404`, seed case `409`, case in `waitingForOwnerInput` `409`.
4. Repeat dispatch: `200`, no change, also after the decision.
5. Approve: one callback with `{ <approved>: true }` to the stored URL/header/token; status `approved`, ticket Open, assignee hub, token null.
6. Reject: callback `false`; status `cancelled`, reason kept, not sent.
7. Reject with a short reason: `422`, no callback.
8. Callback `503`: `502`, still `waitingForApproval`, token kept, retry works. `401`: `409`.
9. Two decisions at once: one callback.
10. After the deadline: `409`, no callback.
11. Simulated and seed cases decide as today.
12. Handler: `/api/opus/approval` needs the secret, not basic auth; `GET` reachability.

## 13. Acceptance criteria

- [ ] When Opus reaches the approval task, the case shows **Waiting for approval** with the Draft ticket and an **Open in Jira** link.
- [ ] Approve resumes the Opus execution with `true`; the case shows **Live**.
- [ ] Reject (with a reason) resumes it with `false`; the case shows **Cancelled** with the reason.
- [ ] If Opus is down, the owner sees the error and can try again.
- [ ] The decision is blocked after 24 hours.
- [ ] Without Opus config, the demo behaves as today (with the Live label).

## 14. Decisions

Answered 2026-12-08.

| Question | Decision |
|---|---|
| "Live" status | Relabel `approved` to Live. No new status value. |
| Endpoint | New URL `/api/opus/approval`. |
| Case ID input | `workflow_input_99tma16bf` (str). |
| Approved output | `workflow_output_48sjcci9t` (bool), display name "Ticket Review Result". |
| Jira ticket input | `workflow_input_4hul029tv` (json_string); the owner checks the ticket at its `issueUrl`. |
| PDF | Not in the dispatch. The owner checks it in Jira; the app keeps its own preview. |
| Deadline | 24 hours, for both Off-Platform Tasks. Set in the Opus configuration on 2026-12-08 (case 90992 had timed out in Campaign Brief Checker after the old 10-minute setting). |
| Clean brief | Opus will skip the owner input task when validation finds no issues (being built in Opus). The app accepts the approval dispatch from Waiting for AI validation (section 16). |
| Content on a skipped case | None. The owner reviews the ticket and its PDF only in Jira. |
| Simulated skip | No. The skip comes only from Opus; the simulation always goes through owner input. |
| Callback outputs | Bool only (approved). |
| Who sets Live / Cancelled | The app, when the callback gets `200`. |

## 15. Open questions

None.

## 16. Clean brief: owner input skipped

When validation finds nothing for the owner to fix, the Opus workflow skips **Campaign Brief Checker** (the owner input task, spec 02), builds the PDF, creates the Draft ticket and goes straight to **Campaign Jira Ticket Review**. The case is then still in **Waiting for AI validation** when the approval dispatch arrives.

When the owner input task does run for a clean brief, nothing changes: the confirm screen shows every field OK and the owner clicks **Confirm and submit**.

### 16.1 Dispatch

Same endpoint, inputs, output and checks as sections 4–6. The dispatch doesn't say that owner input was skipped; the app knows from the case.

| Case status | Result |
|---|---|
| `creatingPdfAndTicket` | Normal path (section 6). |
| `waitingForAiValidation`, `opusTask` null | **Skipped owner input**, below. |
| `waitingForOwnerInput` | `409`, unchanged. Opus asked the owner for input; an approval before the confirm is a workflow error. |
| Repeat of the same dispatch | `200`, no change. |

On success, as section 6, plus:
- `ownerInputSkipped: true`; `content` stays `null`, `findings` stays `{}`;
- `opusExecutionId` = the dispatch's `execution_id` (the owner input task sets it on the normal path);
- activity, one timestamp: `Opus – Found no issues in the brief. Skipped the owner check.`, then `Opus – Created Draft ticket <KEY>. Waiting for approval.`;
- log `[opus] Approval task for CA-<n> (owner input skipped).`

A later owner input dispatch for that case gets `409` (it is no longer waiting for AI validation).

### 16.2 Decision

Unchanged (section 7). The decision doesn't need content.

### 16.3 Data model

`CaseRecord.ownerInputSkipped: boolean`: `false` for existing, seed and simulated cases; `upgrade()` fills it. No new storage-only fields or Redis keys.

### 16.4 UI

- **Waiting for approval, no content:** the decision card as usual (Open in Jira, decide-by time, Approve, Reject). Its text says "Open the Draft ticket <KEY> in Jira and check it, including the attached PDF." In place of the PDF preview, an info banner: "Opus found no issues in the brief, so it skipped the owner check and created the ticket directly. Review the ticket and its PDF in Jira before you decide."
- **Live / Cancelled, no content:** the usual banners and buttons, no preview.
- **Stepper:** step 3 **Confirm fields** shows **Skipped** when `ownerInputSkipped` is true.

### 16.5 Tests

1. Real Opus case in `waitingForAiValidation`, no owner input task: the approval dispatch gives `waitingForApproval`, Draft ticket, `ownerInputSkipped: true`, `content: null`, `findings: {}`, `opusExecutionId` set, the two activity entries.
2. Same dispatch twice: one change.
3. Approve and reject on a skipped case: callback `true` / `false`, then `approved` / `cancelled`.
4. An owner input dispatch after the skip: `409`, no change.
5. Normal path: `ownerInputSkipped` stays `false`; older records read as `false`.
6. Stepper: step 3 is Skipped for a skipped case.

### 16.6 Acceptance criteria

- [ ] When Opus skips the owner check, the case moves from Waiting for AI validation to Waiting for approval, and the Opus run doesn't fail.
- [ ] The owner sees why there was no confirm step, reviews the ticket in Jira, and approves or rejects; the case becomes Live or Cancelled.
- [ ] Briefs that go through owner input behave as before.
