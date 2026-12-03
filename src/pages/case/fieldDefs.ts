import { LIMITS } from '../../config/limits';
import { SECTION_TYPE_LABEL } from '../../domain/content';
import type { FormSection } from '../../domain/formModel';

/** One row on the confirm screen: an input, a checkbox, a group heading or an info line. */
export type FieldDef =
  | {
      kind: 'input';
      key: string;
      label: string;
      multiline?: boolean;
      inputType?: 'text' | 'date';
      required?: boolean;
      max?: number;
      min?: number;
      hint?: string;
      placeholder?: string;
      half?: boolean;
    }
  | { kind: 'checkbox'; key: string; label: string }
  | { kind: 'heading'; text: string }
  | { kind: 'info'; text: string };

export function pageFieldDefs(): FieldDef[] {
  return [
    { kind: 'input', key: 'campaign.name', label: 'Campaign name', required: true, max: LIMITS.campaignName, half: true },
    { kind: 'input', key: 'campaign.market', label: 'Market', required: true, half: true },
    { kind: 'input', key: 'campaign.locale', label: 'Locale', required: true, half: true, placeholder: 'en-MY', hint: 'Language and country, for example en-MY.' },
    { kind: 'input', key: 'campaign.goLive', label: 'Go-live date', required: true, half: true, inputType: 'date' },
    { kind: 'input', key: 'page.pageTitle', label: 'Page title', required: true, max: LIMITS.pageTitle },
    {
      kind: 'input',
      key: 'page.metaDescription',
      label: 'Meta description',
      required: true,
      multiline: true,
      min: LIMITS.metaDescription.min,
      max: LIMITS.metaDescription.max,
    },
    { kind: 'input', key: 'page.metaKeywords', label: 'Meta keywords', max: LIMITS.metaKeywords },
    { kind: 'checkbox', key: 'page.robots.index', label: 'Allow search engines to index the page' },
    { kind: 'checkbox', key: 'page.robots.follow', label: 'Allow search engines to follow links' },
  ];
}

export function sectionFieldDefs(sec: FormSection): FieldDef[] {
  const p = `${sec.sectionId}.`;
  const isForm = sec.type === 'form';
  const ctaRequired = sec.type === 'ctaBanner' || isForm;
  const defs: FieldDef[] = [
    { kind: 'input', key: p + 'eyebrow', label: 'Eyebrow', max: LIMITS.eyebrow, half: true },
    { kind: 'input', key: p + 'title', label: 'Title', required: true, max: LIMITS.sectionTitle, half: true },
    { kind: 'input', key: p + 'body', label: 'Body text', multiline: true, required: sec.type === 'textImage', max: LIMITS.body[sec.type] },
  ];

  if (sec.media) {
    const md = sec.media;
    defs.push({ kind: 'heading', text: 'Media' });
    if (md.assetIdEditable) {
      defs.push({ kind: 'info', text: `${SECTION_TYPE_LABEL[sec.type]} needs an image or video. Opus found none in the brief, so add it here.` });
      defs.push({ kind: 'input', key: p + 'media.assetId', label: 'Asset ID', required: true, half: true, placeholder: 'IMG-01' });
    } else {
      defs.push({
        kind: 'info',
        text: `${md.type === 'video' ? 'Video' : 'Image'} · asset ${md.assetId} · the file itself is uploaded to AEM DAM before launch`,
      });
    }
    defs.push(
      {
        kind: 'input',
        key: p + 'media.damPath',
        label: 'AEM DAM path',
        required: true,
        placeholder: '/content/dam/…',
        hint: 'Path in AEM Assets, for example /content/dam/…/image.jpg',
      },
      { kind: 'input', key: p + 'media.altText', label: 'Alt text', required: true, max: LIMITS.altText },
      { kind: 'input', key: p + 'media.aspectRatio', label: 'Aspect ratio', half: true, placeholder: '4:3', hint: 'Give an aspect ratio or sizes, not both.' },
      { kind: 'input', key: p + 'media.dimensions.desktop', label: 'Desktop size', half: true, placeholder: '1920x1440', hint: 'Width x height in pixels.' },
      { kind: 'input', key: p + 'media.dimensions.mobile', label: 'Mobile size', half: true, placeholder: '1080x1080', hint: 'Width x height in pixels.' },
    );
  }

  defs.push(
    { kind: 'heading', text: isForm ? 'Submit button' : 'Button' },
    { kind: 'input', key: p + 'cta.text', label: isForm ? 'Submit label' : 'Button label', required: ctaRequired, max: LIMITS.ctaText, half: true },
    {
      kind: 'input',
      key: p + 'cta.url',
      label: isForm ? 'Submit URL' : 'Button link',
      required: ctaRequired,
      half: true,
      placeholder: 'https://…',
      hint: ctaRequired ? undefined : 'Optional. Leave both empty for no button.',
    },
  );

  if (isForm) {
    defs.push({ kind: 'heading', text: 'Form fields' });
    (sec.formFields ?? []).forEach((_, i) => defs.push({ kind: 'input', key: `${p}formFields.${i}`, label: `Form field ${i + 1}`, required: true, half: true }));
    if (sec.quickLinks?.length) defs.push({ kind: 'heading', text: 'Quick links' });
    (sec.quickLinks ?? []).forEach((_, i) => {
      const n = i + 1;
      defs.push(
        { kind: 'input', key: `${p}quickLinks.${i}.title`, label: `Quick link ${n} title`, required: true, max: LIMITS.quickLinkTitle, half: true },
        { kind: 'input', key: `${p}quickLinks.${i}.description`, label: `Quick link ${n} description`, max: LIMITS.quickLinkDescription, half: true },
        { kind: 'input', key: `${p}quickLinks.${i}.url`, label: `Quick link ${n} link`, required: true, placeholder: 'https://…' },
      );
    });
  }
  return defs;
}

export function inputKeys(defs: FieldDef[]): string[] {
  return defs.flatMap((d) => (d.kind === 'input' || d.kind === 'checkbox' ? [d.key] : []));
}

export function fieldDomId(key: string) {
  return `f-${key.replace(/\./g, '-')}`;
}
