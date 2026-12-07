import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import { Box, Paper, Typography } from '@mui/material';
import type { CaseRecord } from '../../domain/case';
import { SECTION_TYPE_LABEL, type CampaignPageRequest, type Section } from '../../domain/content';
import { formatDate } from '../../lib/time';
import { m3 } from '../../theme';
import { personName } from '../../config/people';

const orNone = (v: string | null | undefined) => (v && v.trim() ? v : 'Not provided');

export function pdfFileName(record: Pick<CaseRecord, 'id' | 'pdfUrl'>) {
  return record.pdfUrl?.split('/').pop() || `structured-brief-${record.id}.pdf`;
}

function sectionLines(s: Section) {
  const lines: { label: string; value: string }[] = [];
  if (s.media) {
    const md = s.media;
    const d = md.dimensions;
    const size = md.aspectRatio
      ? `aspect ratio ${md.aspectRatio}`
      : [d?.desktop && `${d.desktop.width}x${d.desktop.height} desktop`, d?.mobile && `${d.mobile.width}x${d.mobile.height} mobile`].filter(Boolean).join(', ');
    lines.push({ label: `${md.type === 'video' ? 'Video' : 'Image'} ${md.assetId}`, value: md.damPath + (size ? ` · ${size}` : '') });
    lines.push({ label: 'Alt text', value: orNone(md.altText) });
  }
  if (s.cta) lines.push({ label: s.type === 'form' ? 'Submit' : 'Button', value: `${s.cta.text} → ${s.cta.url}` });
  if (s.formFields) lines.push({ label: 'Form fields', value: s.formFields.join(' · ') });
  s.quickLinks?.forEach((q, i) => lines.push({ label: `Quick link ${i + 1}`, value: `${q.title}${q.description ? ` (${q.description})` : ''} → ${q.url}` }));
  return lines;
}

const Label = ({ children }: { children: string }) => (
  <Typography sx={{ fontSize: 12, fontWeight: 500, letterSpacing: 0.5, color: 'text.secondary' }}>{children}</Typography>
);

/** Preview of the structured brief PDF Opus generates from the confirmed content (step 4). */
export function PdfPreview({ record, content }: { record: CaseRecord; content: CampaignPageRequest }) {
  const meta = [
    { label: 'Page title', value: orNone(content.page.pageTitle) },
    { label: 'Meta description', value: orNone(content.page.metaDescription) },
    { label: 'Meta keywords', value: orNone(content.page.metaKeywords) },
    { label: 'Robots', value: `${content.page.robots.index ? 'index' : 'noindex'}, ${content.page.robots.follow ? 'follow' : 'nofollow'}` },
  ];
  return (
    <Paper component="article" aria-label="Structured brief PDF preview" elevation={2} sx={{ minWidth: 0, borderRadius: 3, overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', px: 2.5, py: 1.5, bgcolor: m3.surfaceContainer, fontSize: 14, color: 'text.secondary' }}>
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, fontWeight: 500, color: 'text.primary', overflowWrap: 'anywhere' }}>
          <PictureAsPdfOutlinedIcon fontSize="small" />
          {pdfFileName(record)}
        </Box>
        {record.jira && <span>Attached to {record.jira.key}</span>}
      </Box>
      <Box sx={{ px: { xs: 2.5, sm: 4.5 }, py: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, borderBottom: `2px solid ${m3.onSurface}`, pb: 2 }}>
          <Label>STRUCTURED CAMPAIGN BRIEF</Label>
          <Typography component="h3" sx={{ fontSize: 28 }}>
            {content.campaign.name}
          </Typography>
          <Typography sx={{ fontSize: 13, color: 'text.secondary', overflowWrap: 'anywhere' }}>
            Case {record.id} · Market {content.campaign.market} · Locale {content.campaign.locale} · Go-live {formatDate(content.campaign.goLive)} · Owner{' '}
            {personName(record.ownerJiraAccountId)}
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Label>SEO AND PAGE METADATA</Label>
          <Box component="dl" sx={{ m: 0 }}>
            {meta.map((m) => (
              <Box key={m.label} sx={{ display: 'flex', flexWrap: 'wrap', gap: '4px 24px', py: 1, borderBottom: `1px solid ${m3.surfaceContainerHighest}` }}>
                <Box component="dt" sx={{ flex: '0 0 170px', fontSize: 13, color: 'text.secondary' }}>
                  {m.label}
                </Box>
                <Box component="dd" sx={{ m: 0, flex: '1 1 260px', minWidth: 0, fontSize: 14, overflowWrap: 'anywhere' }}>
                  {m.value}
                </Box>
              </Box>
            ))}
          </Box>
        </Box>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Label>{`PAGE SECTIONS (${content.sections.length})`}</Label>
          {content.sections.map((s) => (
            <Box key={s.sectionId} sx={{ border: `1px solid ${m3.outlineVariant}`, borderRadius: 2, px: 2, py: 1.75, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
              <Typography sx={{ fontSize: 12, fontWeight: 500, color: 'primary.main' }}>
                {s.sectionId} · {SECTION_TYPE_LABEL[s.type]}
              </Typography>
              {s.eyebrow && <Typography sx={{ fontSize: 12, letterSpacing: 0.5, color: 'text.secondary' }}>{s.eyebrow}</Typography>}
              <Typography sx={{ fontSize: 16, fontWeight: 500 }}>{s.title}</Typography>
              {s.body && <Typography sx={{ fontSize: 13, lineHeight: '19px', whiteSpace: 'pre-line' }}>{s.body}</Typography>}
              {sectionLines(s).map((ln) => (
                <Typography key={ln.label} sx={{ fontSize: 13, lineHeight: '19px', color: 'text.secondary', overflowWrap: 'anywhere' }}>
                  <Box component="strong" sx={{ fontWeight: 500, color: 'text.primary' }}>
                    {ln.label}:
                  </Box>{' '}
                  {ln.value}
                </Typography>
              ))}
            </Box>
          ))}
        </Box>
        <Typography variant="caption" color="text.secondary">
          Generated by Opus from the fields the product owner confirmed. The original brief is not attached.
        </Typography>
      </Box>
    </Paper>
  );
}
