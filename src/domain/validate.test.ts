import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import schema from '../../contracts/campaign-page-request.schema.json';
import { cleanContent, sampleContent, sampleFindings } from '../workflow/seed';
import { getByKey, setByKey, toContent, toFormModel, type FormModel } from './formModel';
import { validateForm } from './validate';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const validateSchema = ajv.compile(schema);

const EXPECTED_BLOCKING = [
  'page.metaDescription',
  'S1.media.altText',
  'S2.media.altText',
  'S4.media.altText',
  'S5.media.altText',
  'S6.media.altText',
  'S7.media.altText',
  'S8.media.altText',
  'S3.body',
  'S8.media.aspectRatio',
].sort();

function fixSample(form: FormModel): FormModel {
  let f = setByKey(form, 'page.metaDescription', 'Celebrate 140 years of Mercedes-Benz innovation in Malaysia, from the first automobile in 1886 to the new S-Class and our latest models.');
  for (const id of ['S1', 'S2', 'S4', 'S5', 'S6', 'S7', 'S8']) f = setByKey(f, `${id}.media.altText`, `Campaign visual for section ${id}`);
  f = setByKey(f, 'S3.body', 'The new S-Class is on a 50,000 km journey across 6 continents and 140 destinations, celebrating 140 years of innovation before returning to Stuttgart.');
  f = setByKey(f, 'S8.media.aspectRatio', '');
  return f;
}

describe('validateForm on the 140 Years sample', () => {
  const form = toFormModel(sampleContent());
  const errors = validateForm(form);

  it('reports exactly the 10 blocking fields the context doc expects', () => {
    expect(Object.keys(errors).sort()).toEqual(EXPECTED_BLOCKING);
  });

  it('agrees with the Opus findings: every missing/invalid finding is a blocking error, checks are not', () => {
    const findings = sampleFindings();
    const blocking = Object.entries(findings).filter(([, f]) => f.status === 'missing' || f.status === 'invalid').map(([k]) => k);
    const checks = Object.entries(findings).filter(([, f]) => f.status === 'check').map(([k]) => k);
    expect(blocking.sort()).toEqual(EXPECTED_BLOCKING);
    expect(checks).toHaveLength(2);
    checks.forEach((k) => expect(errors[k]).toBeUndefined());
  });

  it('every finding key points at a field in the form model', () => {
    Object.keys(sampleFindings()).forEach((k) => expect(getByKey(form, k), k).not.toBeUndefined());
  });

  it('the sample as extracted fails the JSON schema', () => {
    expect(validateSchema(sampleContent())).toBe(false);
  });

  it('once fixed, passes validation and the confirmed JSON passes the schema', () => {
    const fixed = fixSample(form);
    expect(validateForm(fixed)).toEqual({});
    const content = toContent(fixed);
    const ok = validateSchema(content);
    expect(validateSchema.errors ?? []).toEqual([]);
    expect(ok).toBe(true);
    // Sizes map back to the schema's dimensions object.
    expect(content.sections[0].media?.dimensions).toEqual({ desktop: null, mobile: { width: 1080, height: 1080 } });
    expect(content.sections[7].media).toMatchObject({ aspectRatio: null, dimensions: { desktop: { width: 1080, height: 1080 }, mobile: null } });
  });
});

describe('form model mapping', () => {
  const clean = cleanContent('Year-End Offers', 'Malaysia', 'en-MY', '2026-12-20', 'year-end-offers');

  it('clean seed content passes both the form rules and the schema', () => {
    expect(validateForm(toFormModel(clean))).toEqual({});
    expect(validateSchema(clean)).toBe(true);
  });

  it('round-trips content unchanged', () => {
    expect(toContent(toFormModel(clean))).toEqual(clean);
    const fixed = toContent(fixSample(toFormModel(sampleContent())));
    expect(toContent(toFormModel(fixed))).toEqual(fixed);
  });

  it('setByKey addresses sections by ID, not position', () => {
    const f = setByKey(toFormModel(sampleContent()), 'S10.quickLinks.1.url', 'https://example.com/x');
    expect(f.sections[9].quickLinks?.[1].url).toBe('https://example.com/x');
    expect(f.sections[9].quickLinks?.[0].url).toContain('configurator');
  });

  it('flags both aspect ratio and sizes, and a missing ctaBanner button', () => {
    let f = toFormModel(clean);
    f = setByKey(f, 'S2.media.dimensions.desktop', '1920x1440');
    f = setByKey(f, 'S3.cta.text', '');
    const e = validateForm(f);
    expect(e['S2.media.aspectRatio']).toMatch(/not both/);
    expect(e['S3.cta.text']).toBe('Required.');
  });

  it('treats null required text from Opus as empty instead of crashing', () => {
    const c = cleanContent('X', 'Malaysia', 'en-MY', '2026-12-24', 'x') as unknown as Record<string, any>;
    c.campaign.market = null;
    c.campaign.locale = null;
    c.campaign.goLive = null;
    c.page.pageTitle = null;
    c.sections[0].title = null;
    c.sections[0].media.damPath = null;
    c.sections.push({
      sectionId: 'S4', type: 'form', eyebrow: null, title: 'Form', body: null, media: null,
      cta: { text: 'Submit', url: 'https://www.example.com/s' },
      formFields: [null], quickLinks: [{ title: null, description: null, url: null }],
    });
    const f = toFormModel(c as never);
    const e = validateForm(f);
    for (const k of ['campaign.market', 'campaign.locale', 'campaign.goLive', 'page.pageTitle', 'S1.title', 'S1.media.damPath', 'S4.formFields.0', 'S4.quickLinks.0.title', 'S4.quickLinks.0.url']) {
      expect(e[k], k).toBe('Required.');
    }
  });
});
