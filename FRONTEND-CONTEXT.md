# Campaign Activation – Frontend Build Context

Hand-off for a fresh session. Read this first; it records what has been decided so far. Do not re-open decisions listed here unless the user asks.

## 1. Goal of the next session

Build the **frontend only** for the Campaign Activation demo (workflow steps 1–6).

- No real integration yet. The Opus workflow integration is done **separately, by spec**.
- Build against a **mock data layer** behind an interface, so the Opus integration can replace it later without touching screens.
- Recommended stack (user has **not confirmed yet**, ask before starting): React + TypeScript + Vite + MUI (Material Design 3 look).
- Location (to confirm): new `frontend/` folder in `C:\Opus\Marcedes`. The folder is **not a git repository** yet; ask before running `git init`.
- Show all times in **Malaysia Time (MYT, UTC+8)** and label them "MYT".

## 2. Background

- **Client context:** campaign pages for a car brand's market websites. CMS is **Adobe AEM**; media lives in **AEM Assets (DAM)**. Tickets live in **Jira**.
- **Today's pain points:** briefs arrive as files; a vendor creates Jira tickets by hand; missing fields (meta tags, CTAs, page properties) reach the content authoring team ("hub"); poor QA leads to rework on time-bound campaigns.
- **Opus** is the AI agent/workflow that reads the brief, validates it against the campaign page template, and later QAs the built page. In the demo the workflow runs in the Opus app; the frontend is our own app.
- **Brief:** a Word document (.doc/.docx) stored in **Google Drive** for the demo (SharePoint in production). Format reference: `140 Years of Innovation – Page Briefing.pdf` (3 parts: SEO metadata page; S1–S10 page wireframe with link destinations; briefing page with project, market and go-live). Briefs contain **no images**, only placeholders pointing to DAM paths.
- **Brief → fields:** Python extracts the whole text from the Word file (paragraphs, tables, text boxes, hyperlinks), then an Opus agent node splits it into the JSON fields and reports findings.
- **Rules:** one campaign = one brief = one Jira ticket = one approver (demo). Forward-only workflow (no loops in the Opus flow).

## 3. Workflow, steps 1–6 (demo scope)

1. **Submit brief (frontend form).** Inputs: Google Drive link to the Word brief, campaign name, product owner Jira account ID, hub person Jira account ID. Submitting creates a case in Opus and starts the workflow (see `specs/01-OpusIntegrtion-SubmitBrief.md`). Opus hands the validated brief back through an Off-Platform Task, and the owner's confirm returns it to Opus (see `specs/02-OpusIntegration-OwnerInput.md`).
2. **Extract and validate (Opus).** Opus extracts fields and validates them against the template rules. If Opus **cannot open/read the file**, it moves the case to **Cancelled** with a reason (e.g. "Couldn't open the brief file. It isn't shared with the Opus service account."). No Jira ticket is created.
3. **Owner confirms fields (human review node 1, frontend).** Runs **every time**. The product owner gets a form prefilled with **all** extracted fields, Opus's findings highlighted, the source text from the brief and Opus's comment. Required fields and format rules are enforced in the form; submit is blocked until everything passes. There is **no separate re-validation step**.
4. **Structured PDF + Draft Jira ticket (Opus).** Opus generates a **structured brief PDF** from the confirmed values and creates a Jira ticket in **Draft**, **unassigned**, with the PDF **attached**. The original brief is **not** attached. Output: ticket URL.
5. **Owner approves or rejects (human review node 2, frontend).** The owner reviews the PDF/ticket (owner **has Jira access**). **No edits at this stage.** Reject requires a reason. Decision, actor and time are recorded on the ticket as a comment.
6. **Result.** Approved → ticket **Open**, assigned to the hub person (Jira notifies them). Rejected → ticket **Cancelled**, case ends.

**Resubmission:** "Submit a corrected brief" (after owner rejection) / "Submit the brief again" (after Opus cancel) opens the submit form **prefilled** for convenience. Submitting creates a **brand-new case with no link** to the cancelled one.

## 4. Statuses

**Case statuses (7)** — there is **no "Failed"** status.

| Status | When |
|---|---|
| Waiting for AI validation | Case created; Opus extracting and validating |
| Waiting for owner input | Step 3 form waiting for the owner |
| Creating PDF and ticket | Step 4 running |
| Waiting for approval | Step 5 waiting for the owner |
| Approved (ticket Open) | Approved in step 6 |
| Cancelled | Owner rejected in step 5, **or** Opus couldn't open the brief in step 2 |

Dashboard / filter groups: In progress (Waiting for AI validation, Creating PDF and ticket), Waiting for owner input, Waiting for approval, Approved, Cancelled.

**Jira statuses (3):** Draft (step 4), Open (approved), Cancelled (rejected).

**Field statuses (per finding):** found, missing, invalid, check. `check` = Opus asks the owner to look (e.g. hero desktop size "TBC", form labels still "to be confirmed"); it does **not** block submit.

## 5. Screens (from the agreed prototype)

Design: **Material Design 3**, **left navigation drawer**, Roboto, blue M3 scheme, rounded cards, pill buttons, filter chips, outlined text fields, status chips (blue = in progress, amber = waiting, green = approved, red = cancelled). Content uses the **full width** (cap ~1600px); long forms keep a narrower max width. Desktop first, must still work at phone width (drawer stacks on top).

- **Navigation drawer:** app name, "Submit a brief" extended FAB, Dashboard (with "N to do"), Cases (total count), example-data note.
- **Dashboard:** count tiles per status group (click → filtered cases), **Needs action** list (cases waiting for owner input/approval with "Confirm fields" / "Review and approve"), **Recent activity** across all cases.
- **Cases list:** search (case ID or campaign), **status filter chips with counts**, table (case, campaign, owner, status chip, last update in MYT, Open).
- **Submit a brief:** the step 1 form with validation (Drive link pattern, email format) and a note that unreadable files cancel the case.
- **Case detail page:** title + status chip, 6-step **stepper** (done/current/cancelled states), main column for the current step, and a **right supporting pane** with Jira ticket card (when it exists), Case details (case ID, brief link, owner, hub, market, go-live, submitted, Jira ticket) and **Activity** timeline (avatars: Opus, Market team, owner).
  - Validating / Creating: progress panel.
  - Confirm fields (step 3), **section-based** (see §6), as built in the prototype:
    - Amber banner: "Opus flagged N fields in the brief and asks you to check M more."
    - **Sticky summary bar**: "10 sections · N fields need a fix", **Jump to next issue** (expands the section, scrolls to and focuses the first invalid field), Expand all, Collapse all.
    - **Campaign and page** card: campaign name, market, locale, go-live date (date input), page title, meta description (textarea, 120–160 counter), meta keywords, two checkboxes for robots index/follow. Card chip shows "OK" or "N issues".
    - **One collapsible card per section**, header = section ID chip, type label (Hero / Text with image / CTA banner / Form), title, status chip ("N issues" red, "Please check" blue, "OK" green), chevron. Sections with issues or checks start **expanded**, clean ones collapsed.
    - Fields by type: eyebrow, title, body (textarea, limit by type); **Media** group for hero/textImage (read-only line "Image/Video · asset ID · file uploaded to DAM before launch", DAM path, alt text, aspect ratio, desktop size, mobile size as `WxH` text — the UI maps sizes to the schema's `dimensions` object); **Button** group (label + link; required for ctaBanner and form, where it is the **Submit** button); for `form`: **Form fields** (one input per label) and **Quick links** (title, description, link each).
    - Each input shows a live message (error in red, otherwise a character counter or hint). An **Opus finding panel** appears under a field **only when Opus has a finding** for it: status chip, "From the brief: …" source text, Opus comment.
    - Bottom bar: issue count + **Confirm and submit** (disabled until zero issues). Findings with status `check` do **not** block submit.
  - Review (step 5): **Your decision** card at the top (Approve / Reject with required reason), then the structured PDF preview generated from the confirmed content: header (campaign name, case, market, locale, go-live, owner), **SEO and page metadata** table, then **Page sections (N)**, one block per section (ID · type, eyebrow, title, body, media line with DAM path and size, alt text, button → link, form fields, quick links).
  - Approved / Cancelled by owner / Cancelled by Opus: result banner + next action.

Prototype (clickable, Material version, **section-based confirm screen and PDF**; demo case CA-1044 uses the 140 Years brief with its real gaps): https://claude.ai/artifact/S95jkA3W6wqLJyPE2cjWBm (private; open with the Artifact read action — its `project/Main.dc.html` holds all screens and the mock logic, including the validation rules in `validateContent()`).
Full workflow diagram (steps 1–14, beyond demo): https://claude.ai/artifact/SNwAEaKewKzCJz4iMsgWdP

## 6. Data format (final)

Files in `C:\Opus\Marcedes`:
- `campaign-page-request.schema.json` — JSON Schema (draft 2020-12), the validation rules.
- `campaign-page-request-final-sample.json` — the 140 Years brief as Opus would extract it, **with its real gaps** (use as mock data).
- `campaign-page-request-slim-sample-10-sections (1).json` — the user's earlier input format (reference only).

Shape: `schemaVersion`, `templateId`, `campaign {name, market, locale, goLive}`, `page {pageTitle, metaDescription, metaKeywords, robots{index,follow}}`, `sections[]`.

Each section: `sectionId` (S1…), `type`, `eyebrow`, `title`, `body`, `media`, `cta`, `formFields`, `quickLinks` (unused keys are `null`; number of sections is **dynamic**, 1–20).

Decisions baked in:
- Section types: `hero`, `textImage`, `ctaBanner`, `form`.
- `media`: `type` (image|video), `assetId`, `damPath` (must start `/content/dam/`; images **and** hero video come from DAM), `altText` (**required**), and **either** `aspectRatio` **or** `dimensions` `{desktop:{width,height}|null, mobile:{...}|null}`, never both.
- `form` sections: `formFields` is a **list of field labels** (consent checkbox included; the labels in the sample are the real ones for the demo); the submit button is the section's `cta`; `quickLinks` live **inside** the form section (AEM form component includes them).
- `campaign` has both `market` and `locale` (e.g. `en-MY`).

Rules per type: hero = media required, no form/quick links; textImage = image + body required; ctaBanner = cta required, no media, body ≤ 300; form = formFields + cta (submit) required, no media. Page: title ≤ 60, meta description 120–160, links must be `https://`. Character limits marked **TBC** in the schema are placeholders until the AEM template limits are known — keep them in one config.

Judgement checks Opus makes (not in the schema): meta description repeating the title, hero "desktop TBC" size, ambiguous/missing CTA link, over-long content for the component.

Expected findings for the sample (10 blocking + 2 checks): meta description too short and repeats the title; alt text missing on all **7** media items (S1, S2, S4–S8); S3 ctaBanner body too long (~430 chars > 300); S8 has both aspectRatio and dimensions; check: S1 hero desktop size "TBC"; check: S10 form field labels still "to be confirmed".

## 7. Contracts to define first (frontend side)

The Opus integration spec will map to these, so write them before the screens:

- **Findings format** (proposal): `{ path: "sections[7].media.altText", status: "found|missing|invalid|check", source: "text quoted from the brief", comment: "Opus explanation" }`, kept **separate** from the content JSON. (The prototype keys findings by section ID instead, e.g. `S8.media.altText`, `page.metaDescription`, `S10.quickLinks.1.url`; either works as long as both sides agree. Section-ID keys stay stable if sections are reordered.)
- **Frontend API contract** (proposal, implemented by the mock now):
  - `POST /cases` (submit form) → case
  - `GET /cases`, `GET /cases/{id}` (incl. status, activity, content JSON, findings, Jira key/status/url, pdf url)
  - `POST /cases/{id}/confirm` (confirmed content JSON) — step 3
  - `POST /cases/{id}/decision` `{ decision: "approve"|"reject", reason? }` — step 5
- **Case record** (not part of the content JSON): id, status, owner/hub Jira account IDs, Opus case ID, brief link, timestamps, activity[], jira {key,status,url,assignee}, pdfUrl, cancel reason/by.
- **Mock layer:** seed cases in every status from the sample JSON; simulate status progression with timers; a link containing `not-shared` makes the mock cancel the case as "Opus couldn't open the brief".

## 8. Out of scope for this build

Opus/Jira/Google Drive/AEM integration, real sign-in and permissions (demo: no auth), email sending, reminders/deadlines, global (multi-market parent ticket) campaigns, workflow steps 7–14 (build, Opus QA, defect cycle, human QA, publish, close).

## 9. Open items

- Confirm stack, folder and git (see §1).
- Real character limits from the AEM template (schema has TBC placeholders).
- Who emails the product owner (Opus or frontend) — not needed for the mock.
- Whether Opus should flag form field labels still marked "(to be confirmed)".
