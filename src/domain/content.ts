/**
 * Campaign page request: the content JSON Opus extracts from the brief and the
 * product owner confirms in step 3. Mirrors contracts/campaign-page-request.schema.json.
 */

export type SectionType = 'hero' | 'textImage' | 'ctaBanner' | 'form';
export type MediaType = 'image' | 'video';

export interface Size {
  width: number;
  height: number;
}

export interface Media {
  type: MediaType;
  assetId: string;
  /** Must start with /content/dam/ (images and hero video both live in AEM Assets). */
  damPath: string;
  altText: string | null;
  /** Exactly one of aspectRatio or dimensions is set. */
  aspectRatio: string | null;
  dimensions: { desktop: Size | null; mobile: Size | null } | null;
}

export interface Cta {
  text: string;
  url: string;
}

export interface QuickLink {
  title: string;
  description: string;
  url: string;
}

export interface Section {
  /** S1, S2, … Stable ID used in finding keys. */
  sectionId: string;
  type: SectionType;
  eyebrow: string | null;
  title: string;
  body: string | null;
  media: Media | null;
  /** For `form` sections this is the Submit button. */
  cta: Cta | null;
  /** Field labels, consent checkbox included. `form` sections only. */
  formFields: string[] | null;
  /** Live inside the form section (the AEM form component holds them). */
  quickLinks: QuickLink[] | null;
}

export interface CampaignPageRequest {
  schemaVersion: '1.0';
  templateId: 'aem-campaign-page';
  campaign: {
    name: string;
    market: string;
    /** Language-country, e.g. en-MY. */
    locale: string;
    /** YYYY-MM-DD */
    goLive: string;
  };
  page: {
    pageTitle: string;
    metaDescription: string;
    metaKeywords: string | null;
    robots: { index: boolean; follow: boolean };
  };
  /** 1–20 sections, dynamic. */
  sections: Section[];
}

export const SECTION_TYPE_LABEL: Record<SectionType, string> = {
  hero: 'Hero',
  textImage: 'Text with image',
  ctaBanner: 'CTA banner',
  form: 'Form',
};
