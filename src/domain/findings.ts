/**
 * Opus findings, kept separate from the content JSON.
 *
 * Keys are section-ID paths into the content JSON, so they stay stable if
 * sections are reordered:
 *   page.metaDescription
 *   campaign.goLive
 *   S8.media.altText
 *   S1.media.dimensions.desktop
 *   S10.formFields.0
 *   S10.quickLinks.1.url
 *
 * The first segment is `campaign`, `page` or a sectionId; the rest is the
 * property path inside that object (array items by zero-based index).
 */

export type FindingStatus = 'found' | 'missing' | 'invalid' | 'check';

export interface Finding {
  status: FindingStatus;
  /** Text quoted from the brief (or "Not in the brief"). */
  source: string;
  /** Opus's explanation for the owner. */
  comment: string;
}

export type Findings = Record<string, Finding>;

/** `missing` and `invalid` are flagged problems; `check` asks the owner to look and never blocks submit. */
export function countFindings(findings: Findings) {
  let flagged = 0;
  let checks = 0;
  for (const f of Object.values(findings)) {
    if (f.status === 'missing' || f.status === 'invalid') flagged += 1;
    if (f.status === 'check') checks += 1;
  }
  return { flagged, checks };
}
