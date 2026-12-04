# Campaign Activation – frontend API contract

The frontend talks only to this API. Today it is implemented by the in-browser mock
(`src/api/mock/mockApi.ts`). The Opus integration implements the same endpoints, and the
frontend switches to them by setting `VITE_API_BASE_URL` (client: `src/api/httpApi.ts`).

TypeScript source of truth: `src/domain/case.ts`, `src/domain/content.ts`, `src/domain/findings.ts`.
Content JSON schema: `contracts/campaign-page-request.schema.json`.

All timestamps are ISO 8601 in UTC (`2026-12-03T02:05:00.000Z`). The UI shows them in MYT (UTC+8).
Dates without a time (`goLive`) are `YYYY-MM-DD`. No auth in the demo.

## Endpoints

| Method | Path | Body | Returns | Step |
|---|---|---|---|---|
| `POST` | `/cases` | `BriefSubmission` | `CaseRecord` (status `submitted`) | 1 |
| `GET` | `/cases` | – | `CaseSummary[]` | – |
| `GET` | `/cases/{id}` | – | `CaseRecord` | – |
| `POST` | `/cases/{id}/confirm` | `{ "content": CampaignPageRequest }` | `CaseRecord` (status `creatingPdfAndTicket`) | 3 |
| `POST` | `/cases/{id}/decision` | `{ "decision": "approve" }` or `{ "decision": "reject", "reason": "…" }` | `CaseRecord` | 5 |
| `POST` | `/reset` | `{}` | `{ "ok": true }` | demo only: restores the seed cases (optional for the Opus integration) |

The demo implementation of these endpoints is `server/handler.ts` (Vercel Functions under `/api`, data in Redis).

Errors: non-2xx with `{ "message": "…" }`. The UI shows `message`.
`400` body is not JSON · `404` unknown case · `409` case is not in the state the call needs · `422` content or reason fails validation.

The frontend reloads `GET /cases` / `GET /cases/{id}` right after its own changes, every 3 s while a case is Submitted / Validating / Creating PDF and ticket (changed in the last 2 min), otherwise every 20 s, and only while the page is visible (the in-browser mock pushes changes instead).

## BriefSubmission (step 1)

```json
{
  "briefLink": "https://drive.google.com/file/d/…/view",
  "campaignName": "140 Years of Innovation",
  "ownerEmail": "product.owner@example.com",
  "hubEmail": "hub.author@example.com",
  "market": "Malaysia",
  "locale": "en-MY",
  "goLive": "2026-12-24"
}
```
`market`, `locale`, `goLive` are optional. The frontend checks the Drive link pattern
(`https://drive.google.com/…` or `https://docs.google.com/…`), the email format and the locale format.

## CaseRecord

```jsonc
{
  "id": "CA-1044",
  "status": "waitingForOwnerInput",   // see statuses
  "briefLink": "…", "campaignName": "…", "ownerEmail": "…", "hubEmail": "…",
  "market": "Malaysia", "locale": "en-MY", "goLive": "2026-12-24",
  "createdAt": "…", "updatedAt": "…",
  "activity": [ { "at": "…", "actor": "Opus", "text": "Started extracting and validating the brief." } ],
  "content": { /* CampaignPageRequest, null until extracted or if Opus cancelled */ },
  "findings": { /* see Findings */ },
  "jira": { "key": "CAMP-219", "status": "Draft", "url": "https://…/browse/CAMP-219", "assignee": null },
  "pdfUrl": "https://…/structured-brief-CA-1044.pdf",
  "approval": { "by": "product.owner@example.com", "at": "…" },          // or null
  "cancellation": { "by": "opus" | "owner", "reason": "…", "at": "…" }  // or null
}
```

- `activity[].actor` is `"Opus"`, `"Market team"` (the submitter) or a person's email.
- `content` holds the extracted values while the case waits for the owner, and the
  owner-confirmed values from step 3 on. The PDF preview is rendered from it.
- `CaseSummary` (from `GET /cases`) is the same without `content` and `findings`.

### Statuses (7, no "Failed")

| `status` | Label | Jira |
|---|---|---|
| `submitted` | Submitted | – |
| `validating` | Validating | – |
| `waitingForOwnerInput` | Waiting for owner input | – |
| `creatingPdfAndTicket` | Creating PDF and ticket | – |
| `waitingForApproval` | Waiting for approval | `Draft`, unassigned |
| `approved` | Approved (ticket Open) | `Open`, assigned to hub |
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
