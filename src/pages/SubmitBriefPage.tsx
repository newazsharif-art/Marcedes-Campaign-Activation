import { Alert, Box, Button, Card, TextField, Typography } from '@mui/material';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api } from '../api';
import { useSetPageTitle } from '../components/pageTitle';
import { PATTERNS } from '../config/limits';
import type { BriefSubmission } from '../domain/case';
import { m3 } from '../theme';

type Key = keyof BriefSubmission;

const FIELDS: { key: Key; label: string; type: string; placeholder: string; help: string; optional?: boolean }[] = [
  { key: 'briefLink', label: 'Brief file link', type: 'url', placeholder: 'https://drive.google.com/…', help: 'Google Drive link to the Word brief (.doc or .docx).' },
  { key: 'campaignName', label: 'Campaign name', type: 'text', placeholder: 'e.g. 140 Years of Innovation', help: 'Used for the case and the Jira ticket title.' },
  { key: 'ownerEmail', label: 'Product owner email', type: 'email', placeholder: 'name@company.com', help: 'Confirms the fields and approves the ticket.' },
  { key: 'hubEmail', label: 'Hub person email', type: 'email', placeholder: 'name@company.com', help: 'The ticket is assigned to this person once approved.' },
  { key: 'market', label: 'Market', type: 'text', placeholder: 'e.g. Malaysia', help: 'Shown on the PDF and the ticket.', optional: true },
  { key: 'locale', label: 'Locale', type: 'text', placeholder: 'e.g. en-MY', help: 'Language and country of the page.', optional: true },
  { key: 'goLive', label: 'Go-live date', type: 'date', placeholder: '', help: 'Shown on the PDF and the ticket.', optional: true },
];

const EMPTY: Required<BriefSubmission> = { briefLink: '', campaignName: '', ownerEmail: '', hubEmail: '', market: '', locale: '', goLive: '' };

const EXAMPLE: Required<BriefSubmission> = {
  briefLink: 'https://drive.google.com/file/d/EXAMPLE-brief/view',
  campaignName: '140 Years of Innovation',
  ownerEmail: 'product.owner@example.com',
  hubEmail: 'hub.author@example.com',
  market: 'Malaysia',
  locale: 'en-MY',
  goLive: '2026-12-24',
};

function validate(v: Required<BriefSubmission>): Partial<Record<Key, string>> {
  const e: Partial<Record<Key, string>> = {};
  if (!PATTERNS.driveLink.test(v.briefLink.trim())) e.briefLink = 'Paste a Google Drive link to the Word brief.';
  if (!v.campaignName.trim()) e.campaignName = 'Enter the campaign name.';
  if (!PATTERNS.email.test(v.ownerEmail.trim())) e.ownerEmail = 'Enter a valid email address.';
  if (!PATTERNS.email.test(v.hubEmail.trim())) e.hubEmail = 'Enter a valid email address.';
  if (v.locale.trim() && !PATTERNS.locale.test(v.locale.trim())) e.locale = 'Use language-country, for example en-MY.';
  return e;
}

/**
 * Step 1. `?from=CA-1041` prefills the form from an earlier case
 * ("Submit a corrected brief" / "Submit the brief again"). Submitting always
 * creates a new case with no link to the old one.
 */
export function SubmitBriefPage() {
  useSetPageTitle('Submit a brief');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = params.get('from');

  const [values, setValues] = useState<Required<BriefSubmission>>(from ? EMPTY : EXAMPLE);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (!from) return;
    let live = true;
    api
      .getCase(from)
      .then((c) => {
        if (!live) return;
        setValues({
          briefLink: c.briefLink,
          campaignName: c.campaignName,
          ownerEmail: c.ownerEmail,
          hubEmail: c.hubEmail,
          market: c.market ?? '',
          locale: c.locale ?? '',
          goLive: c.goLive ?? '',
        });
      })
      .catch(() => live && setValues(EXAMPLE));
    return () => {
      live = false;
    };
  }, [from]);

  const errors = validate(values);
  const hasErrors = Object.keys(errors).length > 0;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (hasErrors) {
      setTried(true);
      const first = FIELDS.find((f) => errors[f.key]);
      if (first) document.getElementById(`nf-${first.key}`)?.focus();
      return;
    }
    setBusy(true);
    setSubmitError('');
    try {
      const c = await api.submitBrief({
        ...values,
        market: values.market || undefined,
        locale: values.locale || undefined,
        goLive: values.goLive || undefined,
      });
      navigate(`/cases/${c.id}`);
    } catch (err) {
      setSubmitError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Box component="section" sx={{ display: 'flex', flexDirection: 'column', gap: 3, maxWidth: 920 }}>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 500, color: 'primary.main' }}>Step 1 of 6</Typography>
        <Typography color="text.secondary" sx={{ maxWidth: 680, lineHeight: '24px' }}>
          Submitting creates a case in the Opus workflow. Opus reads the brief, checks it against the campaign page template and sends the product owner the fields to
          confirm.
        </Typography>
        {from && (
          <Alert severity="info" sx={{ mt: 1 }}>
            Prefilled from {from}. Submitting starts a new case; {from} stays cancelled.
          </Alert>
        )}
      </Box>

      <Card component="form" noValidate onSubmit={onSubmit} sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '20px 24px' }}>
          {FIELDS.map((f) => {
            const err = tried ? errors[f.key] : undefined;
            return (
              <Box key={f.key} sx={{ flex: '1 1 360px', minWidth: 0 }}>
                <TextField
                  id={`nf-${f.key}`}
                  label={f.optional ? `${f.label} (optional)` : f.label}
                  type={f.type}
                  required={!f.optional}
                  value={values[f.key]}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  placeholder={f.placeholder}
                  error={!!err}
                  helperText={err ?? f.help}
                  slotProps={{ inputLabel: f.type === 'date' ? { shrink: true } : undefined }}
                />
              </Box>
            );
          })}
        </Box>
        {submitError && <Alert severity="error">{submitError}</Alert>}
        <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end', borderTop: `1px solid ${m3.surfaceContainerHighest}`, pt: 2.5 }}>
          <Typography variant="body2" color="text.secondary" sx={{ flex: '1 1 280px' }}>
            Share the Drive file with the Opus service account first. If Opus can't open it, the case is cancelled. (Demo: a link containing "not-shared"
            simulates this.)
          </Typography>
          <Button variant="outlined" onClick={() => navigate(-1)}>
            Cancel
          </Button>
          <Button variant="contained" type="submit" disabled={busy}>
            Submit brief
          </Button>
        </Box>
      </Card>
    </Box>
  );
}
