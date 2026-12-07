import { PATTERNS } from '../config/limits.js';
import type { CampaignPageRequest, MediaType, QuickLink, Section, SectionType, Size } from './content';

/**
 * Editable form model for the step 3 confirm screen. Same shape as the content
 * JSON, but every text value is a string (null becomes '') and sizes are `WxH`
 * text, so a finding key such as `S1.media.dimensions.desktop` points at the
 * same place in both.
 */
export interface FormMedia {
  type: MediaType;
  assetId: string;
  damPath: string;
  altText: string;
  aspectRatio: string;
  dimensions: { desktop: string; mobile: string };
  /** True when Opus found no media for a type that needs it, so the owner must enter the asset ID. */
  assetIdEditable: boolean;
}

export interface FormSection {
  sectionId: string;
  type: SectionType;
  eyebrow: string;
  title: string;
  body: string;
  media: FormMedia | null;
  cta: { text: string; url: string };
  formFields: string[] | null;
  quickLinks: QuickLink[] | null;
}

export interface FormModel {
  campaign: { name: string; market: string; locale: string; goLive: string };
  page: {
    pageTitle: string;
    metaDescription: string;
    metaKeywords: string;
    robots: { index: boolean; follow: boolean };
  };
  sections: FormSection[];
}

const s = (v: string | null | undefined) => v ?? '';
const sizeToText = (v: Size | null | undefined) => (v ? `${v.width}x${v.height}` : '');

export function sectionNeedsMedia(type: SectionType) {
  return type === 'hero' || type === 'textImage';
}

export function toFormModel(content: CampaignPageRequest): FormModel {
  return {
    campaign: {
      name: s(content.campaign.name),
      market: s(content.campaign.market),
      locale: s(content.campaign.locale),
      goLive: s(content.campaign.goLive),
    },
    page: {
      pageTitle: s(content.page.pageTitle),
      metaDescription: s(content.page.metaDescription),
      metaKeywords: s(content.page.metaKeywords),
      robots: { ...content.page.robots },
    },
    sections: content.sections.map((sec): FormSection => {
      let media: FormMedia | null = null;
      // Only hero and textImage carry media; the schema requires null for the other types.
      if (sec.media && sectionNeedsMedia(sec.type)) {
        media = {
          type: sec.media.type,
          assetId: s(sec.media.assetId),
          damPath: s(sec.media.damPath),
          altText: s(sec.media.altText),
          aspectRatio: s(sec.media.aspectRatio),
          dimensions: {
            desktop: sizeToText(sec.media.dimensions?.desktop),
            mobile: sizeToText(sec.media.dimensions?.mobile),
          },
          assetIdEditable: !sec.media.assetId,
        };
      } else if (sectionNeedsMedia(sec.type)) {
        media = {
          type: 'image',
          assetId: '',
          damPath: '',
          altText: '',
          aspectRatio: '',
          dimensions: { desktop: '', mobile: '' },
          assetIdEditable: true,
        };
      }
      return {
        sectionId: sec.sectionId,
        type: sec.type,
        eyebrow: s(sec.eyebrow),
        title: s(sec.title),
        body: s(sec.body),
        media,
        cta: { text: s(sec.cta?.text), url: s(sec.cta?.url) },
        formFields: sec.type === 'form' ? (sec.formFields ?? ['']).map(s) : null,
        quickLinks: sec.type === 'form' && sec.quickLinks ? sec.quickLinks.map((q) => ({ title: s(q.title), description: s(q.description), url: s(q.url) })) : null,
      };
    }),
  };
}

const t = (v: string) => v.trim();
const orNull = (v: string) => (t(v) ? t(v) : null);

function textToSize(v: string): Size | null {
  const m = PATTERNS.size.exec(t(v));
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}

/** Converts the (validated) form model back to the content JSON. */
export function toContent(form: FormModel): CampaignPageRequest {
  return {
    schemaVersion: '1.0',
    templateId: 'aem-campaign-page',
    campaign: {
      name: t(form.campaign.name),
      market: t(form.campaign.market),
      locale: t(form.campaign.locale),
      goLive: t(form.campaign.goLive),
    },
    page: {
      pageTitle: t(form.page.pageTitle),
      metaDescription: t(form.page.metaDescription),
      metaKeywords: orNull(form.page.metaKeywords),
      robots: { ...form.page.robots },
    },
    sections: form.sections.map((sec): Section => {
      const md = sec.media;
      const aspectRatio = md ? orNull(md.aspectRatio) : null;
      const desktop = md ? textToSize(md.dimensions.desktop) : null;
      const mobile = md ? textToSize(md.dimensions.mobile) : null;
      const isForm = sec.type === 'form';
      return {
        sectionId: sec.sectionId,
        type: sec.type,
        eyebrow: orNull(sec.eyebrow),
        title: t(sec.title),
        body: orNull(sec.body),
        media: md
          ? {
              type: md.type,
              assetId: t(md.assetId),
              damPath: t(md.damPath),
              altText: t(md.altText),
              aspectRatio,
              dimensions: aspectRatio || (!desktop && !mobile) ? null : { desktop, mobile },
            }
          : null,
        cta: t(sec.cta.text) || t(sec.cta.url) ? { text: t(sec.cta.text), url: t(sec.cta.url) } : null,
        formFields: isForm ? (sec.formFields ?? []).map(t) : null,
        quickLinks:
          isForm && sec.quickLinks && sec.quickLinks.length
            ? sec.quickLinks.map((q) => ({ title: t(q.title), description: t(q.description), url: t(q.url) }))
            : null,
      };
    }),
  };
}

/**
 * Immutable update by finding key, e.g. `page.metaDescription`,
 * `S8.media.altText`, `S10.quickLinks.1.url`.
 */
export function setByKey(form: FormModel, key: string, value: unknown): FormModel {
  const [head, ...rest] = key.split('.');
  if (head === 'campaign' || head === 'page') {
    return setIn(form, [head, ...rest], value) as FormModel;
  }
  const idx = form.sections.findIndex((x) => x.sectionId === head);
  if (idx < 0) return form;
  return setIn(form, ['sections', String(idx), ...rest], value) as FormModel;
}

export function getByKey(form: FormModel, key: string): unknown {
  const [head, ...rest] = key.split('.');
  let cur: unknown =
    head === 'campaign' || head === 'page' ? (form as unknown as Record<string, unknown>)[head] : form.sections.find((x) => x.sectionId === head);
  for (const p of rest) {
    if (cur == null) return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

function setIn(obj: unknown, path: string[], value: unknown): unknown {
  if (!path.length) return value;
  const [head, ...rest] = path;
  if (Array.isArray(obj)) {
    const copy = obj.slice();
    const i = Number(head);
    copy[i] = setIn(copy[i], rest, value);
    return copy;
  }
  const src = (obj ?? {}) as Record<string, unknown>;
  return { ...src, [head]: setIn(src[head], rest, value) };
}
