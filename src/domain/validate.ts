import { LIMITS, PATTERNS } from '../config/limits.js';
import type { FormModel } from './formModel.js';
import { sectionNeedsMedia } from './formModel.js';

/** Errors keyed by finding key (see findings.ts). An empty object means the form passes. */
export type FieldErrors = Record<string, string>;

const len = (v: string | null | undefined) => (v ?? '').trim().length;

/**
 * Required fields and format rules for step 3, mirroring
 * contracts/campaign-page-request.schema.json. Opus judgement checks
 * (status `check`) are not here and never block submit.
 */
export function validateForm(form: FormModel): FieldErrors {
  const E: FieldErrors = {};

  const req = (k: string, v: string, max?: number, min?: number) => {
    const n = len(v);
    if (!n) E[k] = 'Required.';
    else if (max && n > max) E[k] = `Too long: ${n} of ${max} characters.`;
    else if (min && n < min) E[k] = `Too short: ${n} characters. Needs ${min} to ${max}.`;
  };
  const opt = (k: string, v: string, max: number) => {
    const n = len(v);
    if (n > max) E[k] = `Too long: ${n} of ${max} characters.`;
  };
  const url = (k: string, v: string) => {
    const x = v.trim();
    if (!x) E[k] = 'Required.';
    else if (!PATTERNS.httpsUrl.test(x)) E[k] = 'Must be a full link starting with https://';
  };

  // Campaign
  req('campaign.name', form.campaign.name, LIMITS.campaignName);
  req('campaign.market', form.campaign.market);
  if (!len(form.campaign.locale)) E['campaign.locale'] = 'Required.';
  else if (!PATTERNS.locale.test(form.campaign.locale.trim())) E['campaign.locale'] = 'Use language-country, for example en-MY.';
  if (!PATTERNS.date.test(form.campaign.goLive)) E['campaign.goLive'] = 'Required.';

  // Page
  req('page.pageTitle', form.page.pageTitle, LIMITS.pageTitle);
  req('page.metaDescription', form.page.metaDescription, LIMITS.metaDescription.max, LIMITS.metaDescription.min);
  opt('page.metaKeywords', form.page.metaKeywords, LIMITS.metaKeywords);

  // Sections
  for (const sec of form.sections) {
    const p = `${sec.sectionId}.`;
    const bodyMax = LIMITS.body[sec.type];
    opt(p + 'eyebrow', sec.eyebrow, LIMITS.eyebrow);
    req(p + 'title', sec.title, LIMITS.sectionTitle);
    if (sec.type === 'textImage') req(p + 'body', sec.body, bodyMax);
    else opt(p + 'body', sec.body, bodyMax);

    if (sec.media && sectionNeedsMedia(sec.type)) {
      const md = sec.media;
      if (md.assetIdEditable && !len(md.assetId)) E[p + 'media.assetId'] = 'Required.';
      const dp = md.damPath.trim();
      if (!dp) E[p + 'media.damPath'] = 'Required.';
      else if (!PATTERNS.damPath.test(dp)) E[p + 'media.damPath'] = 'Must be an AEM DAM path like /content/dam/…/image.jpg';
      req(p + 'media.altText', md.altText, LIMITS.altText);

      const ar = md.aspectRatio.trim();
      const dd = md.dimensions.desktop.trim();
      const dm = md.dimensions.mobile.trim();
      if (dd && !PATTERNS.size.test(dd)) E[p + 'media.dimensions.desktop'] = 'Use the form 1920x1440.';
      if (dm && !PATTERNS.size.test(dm)) E[p + 'media.dimensions.mobile'] = 'Use the form 1080x1080.';
      if (ar && !PATTERNS.aspectRatio.test(ar)) E[p + 'media.aspectRatio'] = 'Use the form 4:3.';
      else if (ar && (dd || dm)) E[p + 'media.aspectRatio'] = 'Give either an aspect ratio or sizes, not both.';
      else if (!ar && !dd && !dm) E[p + 'media.aspectRatio'] = 'Give an aspect ratio or sizes.';
    }

    const ctaRequired = sec.type === 'ctaBanner' || sec.type === 'form';
    if (ctaRequired || len(sec.cta.text) || len(sec.cta.url)) {
      req(p + 'cta.text', sec.cta.text, LIMITS.ctaText);
      url(p + 'cta.url', sec.cta.url);
    }

    if (sec.type === 'form') {
      const ff = sec.formFields ?? [];
      if (!ff.length) E[p + 'formFields.0'] = 'Add at least one form field.';
      ff.forEach((f, i) => {
        if (!len(f)) E[`${p}formFields.${i}`] = 'Required.';
      });
      (sec.quickLinks ?? []).forEach((q, i) => {
        req(`${p}quickLinks.${i}.title`, q.title, LIMITS.quickLinkTitle);
        opt(`${p}quickLinks.${i}.description`, q.description, LIMITS.quickLinkDescription);
        url(`${p}quickLinks.${i}.url`, q.url);
      });
    }
  }
  return E;
}
