import type { SectionType } from '../domain/content';

/**
 * Character limits and format rules, in one place.
 *
 * Limits marked TBC are placeholders from contracts/campaign-page-request.schema.json
 * until the real AEM campaign page template limits are known. Change them here
 * (and in the schema) when they are confirmed.
 */
export const LIMITS = {
  campaignName: 120,
  pageTitle: 60,
  metaDescription: { min: 120, max: 160 },
  metaKeywords: 255,
  eyebrow: 40, // TBC
  sectionTitle: 80, // TBC
  /** Body limit per section type. TBC. */
  body: { hero: 300, textImage: 1000, ctaBanner: 300, form: 300 } satisfies Record<SectionType, number>,
  altText: 150,
  ctaText: 25, // TBC
  quickLinkTitle: 40, // TBC
  quickLinkDescription: 80, // TBC
  maxQuickLinks: 4,
  minSections: 1,
  maxSections: 20,
  /** Minimum length of a rejection reason in step 5. */
  rejectReasonMin: 5,
} as const;

/** How long Opus keeps the Off-Platform Task open for the owner's input (spec 02). */
export const OPUS_OWNER_INPUT_DEADLINE_MS = 24 * 60 * 60 * 1000;

/** How long Opus keeps the approval task open for the owner's decision (spec 03). */
export const OPUS_APPROVAL_DEADLINE_MS = 24 * 60 * 60 * 1000;

export const PATTERNS = {
  locale: /^[a-z]{2}-[A-Z]{2}$/,
  date: /^\d{4}-\d{2}-\d{2}$/,
  httpsUrl: /^https:\/\/[^\s/]+\.[^\s]+$/,
  damPath: /^\/content\/dam\/[A-Za-z0-9._\-/]+\.(jpg|jpeg|png|webp|mp4)$/,
  aspectRatio: /^\d+:\d+$/,
  /** UI format for sizes; mapped to the schema's {width, height}. */
  size: /^(\d+)x(\d+)$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  driveLink: /^https:\/\/(drive|docs)\.google\.com\/\S+$/,
  sectionId: /^S\d+$/,
  caseId: /^CA-\d+$/,
  jiraKey: /^[A-Z][A-Z0-9]+-\d+$/,
} as const;
