import sample from '../../contracts/campaign-page-request-final-sample.json' with { type: 'json' };
import type { ActivityEntry, CaseRecord } from '../domain/case';
import type { CampaignPageRequest } from '../domain/content';
import type { Findings } from '../domain/findings';

/** The 140 Years brief as Opus extracts it, with its real gaps. */
export function sampleContent(): CampaignPageRequest {
  return structuredClone(sample as CampaignPageRequest);
}

/** Findings Opus reports for the sample: 10 blocking + 2 checks. */
export function sampleFindings(): Findings {
  const alt = {
    status: 'missing',
    source: 'Not in the brief',
    comment: 'The brief has no alt text. Describe the image or video in up to 150 characters.',
  } as const;
  return {
    'page.metaDescription': {
      status: 'invalid',
      source: 'Page 1: “140 Years of Innovation | Mercedes-Benz Malaysia”',
      comment: '48 characters and repeats the page title. The template needs 120 to 160.',
    },
    'S1.media.altText': { ...alt },
    'S2.media.altText': { ...alt },
    'S4.media.altText': { ...alt },
    'S5.media.altText': { ...alt },
    'S6.media.altText': { ...alt },
    'S7.media.altText': { ...alt },
    'S8.media.altText': { ...alt },
    'S1.media.dimensions.desktop': {
      status: 'check',
      source: 'Wireframe S1: “mobile 1080x1080, desktop TBC”',
      comment: 'The desktop size is still to be confirmed. Add it, or use an aspect ratio instead of sizes.',
    },
    'S3.body': {
      status: 'invalid',
      source: 'Wireframe S3, two paragraphs',
      comment: 'About 430 characters. A CTA banner allows up to 300. Shorten it or change the section type.',
    },
    'S8.media.aspectRatio': {
      status: 'invalid',
      source: 'Wireframe S8: “IMG-08 · 1080x1080, 4:3 crop”',
      comment: 'The brief gives both an aspect ratio and dimensions. Keep one.',
    },
    'S10.formFields.0': {
      status: 'check',
      source: 'Wireframe S10',
      comment: 'The form field labels are still marked “to be confirmed” in the brief.',
    },
  };
}

/** A clean 3-section brief for the seed cases that are past step 3. */
export function cleanContent(name: string, market: string, locale: string, goLive: string, slug: string): CampaignPageRequest {
  return {
    schemaVersion: '1.0',
    templateId: 'aem-campaign-page',
    campaign: { name, market, locale, goLive },
    page: {
      pageTitle: `${name} | Offers`,
      metaDescription:
        "Discover this season's offers, book a test drive at a showroom near you and meet our product experts. Limited time only, terms apply.",
      metaKeywords: name,
      robots: { index: true, follow: true },
    },
    sections: [
      {
        sectionId: 'S1',
        type: 'hero',
        eyebrow: null,
        title: `${name}.`,
        body: 'Limited-time offers across our range, this season only.',
        media: {
          type: 'video',
          assetId: 'VIDEO-01',
          damPath: `/content/dam/campaigns/${slug}/hero.mp4`,
          altText: 'Short film of the latest models driving along a coastal road',
          aspectRatio: '16:9',
          dimensions: null,
        },
        cta: null,
        formFields: null,
        quickLinks: null,
      },
      {
        sectionId: 'S2',
        type: 'textImage',
        eyebrow: 'THIS SEASON',
        title: 'Find the right car for you.',
        body: 'Visit a showroom near you during this campaign. Book online, meet our product experts and explore the latest offers.',
        media: {
          type: 'image',
          assetId: 'IMG-02',
          damPath: `/content/dam/campaigns/${slug}/img-02.jpg`,
          altText: 'Customer talking with a product expert in a showroom',
          aspectRatio: '4:3',
          dimensions: null,
        },
        cta: { text: 'Find out more', url: `https://www.example.com/${slug}` },
        formFields: null,
        quickLinks: null,
      },
      {
        sectionId: 'S3',
        type: 'ctaBanner',
        eyebrow: null,
        title: 'Book your test drive today.',
        body: 'Choose a showroom and a time that suits you.',
        media: null,
        cta: { text: 'Book a test drive', url: 'https://www.example.com/test-drive' },
        formFields: null,
        quickLinks: null,
      },
    ],
  };
}

export const OPUS = 'Opus';
export const MARKET_TEAM = 'Market team';
export const CANNOT_OPEN_REASON = "Couldn't open the brief file. It isn't shared with the Opus service account.";

export function jiraKeyFor(caseNumber: number) {
  return `CAMP-${caseNumber - 825}`;
}

export function jiraUrl(key: string) {
  return `https://jira.example.com/browse/${key}`;
}

export function pdfUrlFor(caseId: string) {
  return `https://files.example.com/opus/structured-brief-${caseId}.pdf`;
}

/** Example Jira account IDs for the seed cases (24 hex characters, like real ones). */
const OWNER_ID: Record<string, string> = {
  sg: '61e5f95aeb1fb60071970001',
  kr: '61e5f95aeb1fb60071970002',
  my: '61e5f95aeb1fb60071970003',
  th: '61e5f95aeb1fb60071970004',
};
const HUB_ID: Record<string, string> = {
  sg: '6405bb460d9b61193c260001',
  kr: '6405bb460d9b61193c260002',
  my: '6405bb460d9b61193c260003',
  th: '6405bb460d9b61193c260004',
};

/** Seed cases, one or more in every status, with timestamps relative to `now`. */
export function seedCases(now = Date.now()): CaseRecord[] {
  const at = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();
  const ev = (minAgo: number, actor: string, text: string): ActivityEntry => ({ at: at(minAgo), actor, text });

  const base = (
    num: number,
    name: string,
    market: string,
    locale: string,
    goLive: string,
    cc: string,
    activity: ActivityEntry[],
  ): CaseRecord => ({
    id: `CA-${num}`,
    briefLink: `https://drive.google.com/file/d/EXAMPLE-${num}/view`,
    campaignName: name,
    ownerJiraAccountId: OWNER_ID[cc],
    hubJiraAccountId: HUB_ID[cc],
    market,
    locale,
    goLive,
    status: 'waitingForAiValidation',
    opusCaseId: null,
    opusExecutionId: null,
    ownerInputDeadline: null,
    approvalDeadline: null,
    ownerInputSkipped: false,
    createdAt: activity[0].at,
    updatedAt: activity[activity.length - 1].at,
    activity,
    content: null,
    findings: {},
    jira: null,
    pdfUrl: null,
    approval: null,
    cancellation: null,
  });

  const ticket = (num: number, status: 'Draft' | 'Open' | 'Cancelled', assignee: string | null) => {
    const key = jiraKeyFor(num);
    return { key, status, url: jiraUrl(key), assignee };
  };

  const c1040 = base(1040, 'Owners Event Invite', 'Singapore', 'en-SG', '2027-01-20', 'sg', [
    ev(2900, MARKET_TEAM, 'Submitted the brief.'),
    ev(2899, OPUS, "Couldn't open the brief file. Cancelled the case."),
  ]);
  c1040.status = 'cancelled';
  c1040.cancellation = { by: 'opus', reason: CANNOT_OPEN_REASON, at: at(2899) };

  const kr = OWNER_ID.kr;
  const c1041 = base(1041, 'Autumn Test Drive Days', 'Korea', 'ko-KR', '2026-12-12', 'kr', [
    ev(1900, MARKET_TEAM, 'Submitted the brief.'),
    ev(1899, OPUS, 'Started extracting and validating the brief.'),
    ev(1896, OPUS, 'Flagged 1 field. Waiting for the product owner to confirm.'),
    ev(1760, kr, 'Confirmed the fields and submitted them.'),
    ev(1757, OPUS, 'Created Draft ticket CAMP-216 with the structured PDF attached. Waiting for approval.'),
    ev(1700, kr, 'Rejected. CAMP-216 was cancelled. Reason: “The CTA link points to last year\'s offer page.”'),
  ]);
  Object.assign(c1041, {
    status: 'cancelled',
    content: cleanContent('Autumn Test Drive Days', 'Korea', 'ko-KR', '2026-12-12', 'autumn-test-drive-days'),
    jira: ticket(1041, 'Cancelled', null),
    pdfUrl: pdfUrlFor('CA-1041'),
    cancellation: { by: 'owner', reason: "The CTA link points to last year's offer page.", at: at(1700) },
  });

  const sg = OWNER_ID.sg;
  const c1042 = base(1042, 'Summer Service Campaign', 'Singapore', 'en-SG', '2027-01-08', 'sg', [
    ev(1500, MARKET_TEAM, 'Submitted the brief.'),
    ev(1499, OPUS, 'Started extracting and validating the brief.'),
    ev(1496, OPUS, 'Flagged 1 field. Waiting for the product owner to confirm.'),
    ev(1400, sg, 'Confirmed the fields and submitted them.'),
    ev(1396, OPUS, 'Created Draft ticket CAMP-217 with the structured PDF attached. Waiting for approval.'),
    ev(1380, sg, `Approved. CAMP-217 is Open and assigned to ${HUB_ID.sg}.`),
  ]);
  Object.assign(c1042, {
    status: 'approved',
    content: cleanContent('Summer Service Campaign', 'Singapore', 'en-SG', '2027-01-08', 'summer-service-campaign'),
    jira: ticket(1042, 'Open', HUB_ID.sg),
    pdfUrl: pdfUrlFor('CA-1042'),
    approval: { by: sg, at: at(1380) },
  });

  const my = OWNER_ID.my;
  const c1043 = base(1043, 'Year-End Offers', 'Malaysia', 'en-MY', '2026-12-20', 'my', [
    ev(300, MARKET_TEAM, 'Submitted the brief.'),
    ev(299, OPUS, 'Started extracting and validating the brief.'),
    ev(296, OPUS, 'Flagged 2 fields. Waiting for the product owner to confirm.'),
    ev(140, my, 'Confirmed the fields and submitted them.'),
    ev(136, OPUS, 'Created Draft ticket CAMP-218 with the structured PDF attached. Waiting for approval.'),
  ]);
  Object.assign(c1043, {
    status: 'waitingForApproval',
    content: cleanContent('Year-End Offers', 'Malaysia', 'en-MY', '2026-12-20', 'year-end-offers'),
    jira: ticket(1043, 'Draft', null),
    pdfUrl: pdfUrlFor('CA-1043'),
  });

  const c1044 = base(1044, '140 Years of Innovation', 'Malaysia', 'en-MY', '2026-12-24', 'my', [
    ev(52, MARKET_TEAM, 'Submitted the brief.'),
    ev(51, OPUS, 'Started extracting and validating the brief.'),
    ev(47, OPUS, 'Extracted 10 sections. Flagged 10 fields and 2 to check. Waiting for the product owner to confirm.'),
  ]);
  Object.assign(c1044, {
    status: 'waitingForOwnerInput',
    ownerJiraAccountId: '61e5f95aeb1fb60071977049',
    hubJiraAccountId: '6405bb460d9b61193c2623f5',
    content: sampleContent(),
    findings: sampleFindings(),
  });

  const c1045 = base(1045, 'New Model Preview', 'Thailand', 'th-TH', '2027-02-10', 'th', [
    ev(4, MARKET_TEAM, 'Submitted the brief.'),
    ev(4, OPUS, 'Started extracting and validating the brief.'),
  ]);

  return [c1040, c1041, c1042, c1043, c1044, c1045];
}
