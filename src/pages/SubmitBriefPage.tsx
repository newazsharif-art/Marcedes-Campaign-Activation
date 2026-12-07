import { Alert, Box, Button, Card, MenuItem, TextField, Typography } from '@mui/material';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api } from '../api';
import { useSetPageTitle } from '../components/pageTitle';
import { PATTERNS } from '../config/limits';
import { PEOPLE, personName } from '../config/people';
import type { BriefSubmission } from '../domain/case';
import { m3 } from '../theme';

type FormValues = Pick<BriefSubmission, 'briefLink' | 'campaignName' | 'ownerJiraAccountId' | 'hubJiraAccountId'>;
type Key = keyof FormValues;

/** `person`: a dropdown of PEOPLE; the value is the Jira account ID, the label the name. */
const FIELDS: { key: Key; label: string; type: string; placeholder: string; help: string; person?: boolean }[] = [
  { key: 'briefLink', label: 'Brief file link', type: 'url', placeholder: 'https://drive.google.com/…', help: 'Google Drive link to the Word brief (.doc or .docx).' },
  { key: 'campaignName', label: 'Campaign name', type: 'text', placeholder: 'e.g. 140 Years of Innovation', help: 'Used for the case and the Jira ticket title.' },
  { key: 'ownerJiraAccountId', label: 'Product owner', type: 'text', placeholder: '', help: 'Confirms the fields and approves the ticket.', person: true },
  { key: 'hubJiraAccountId', label: 'Hub person', type: 'text', placeholder: '', help: 'The ticket is assigned to this person once approved.', person: true },
];

const EMPTY: FormValues = { briefLink: '', campaignName: '', ownerJiraAccountId: '', hubJiraAccountId: '' };

const EXAMPLE: FormValues = {
  briefLink: 'https://docs.google.com/document/d/1_0QPwnWDaVCc2Ls9vCTdBIQOrPcLn2L6/edit',
  campaignName: '140 Years of Innovation',
  ownerJiraAccountId: '61e5f95aeb1fb60071977049',
  hubJiraAccountId: '6405bb460d9b61193c2623f5',
};

function validate(v: FormValues): Partial<Record<Key, string>> {
  const e: Partial<Record<Key, string>> = {};
  if (!PATTERNS.driveLink.test(v.briefLink.trim())) e.briefLink = 'Paste a Google Drive link to the Word brief.';
  if (!v.campaignName.trim()) e.campaignName = 'Enter the campaign name.';
  if (!v.ownerJiraAccountId.trim()) e.ownerJiraAccountId = 'Choose the product owner.';
  if (!v.hubJiraAccountId.trim()) e.hubJiraAccountId = 'Choose the hub person.';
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

  const [values, setValues] = useState<FormValues>(from ? EMPTY : EXAMPLE);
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
          ownerJiraAccountId: c.ownerJiraAccountId,
          hubJiraAccountId: c.hubJiraAccountId,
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
        briefLink: values.briefLink.trim(),
        campaignName: values.campaignName.trim(),
        ownerJiraAccountId: values.ownerJiraAccountId.trim(),
        hubJiraAccountId: values.hubJiraAccountId.trim(),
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
            if (f.person) {
              // A value prefilled from an older case that isn't in PEOPLE stays selectable, shown as its ID.
              const value = values[f.key];
              const extra = value && !PEOPLE.some((p) => p.jiraAccountId === value) ? [{ name: personName(value), jiraAccountId: value }] : [];
              return (
                <Box key={f.key} sx={{ flex: '1 1 360px', minWidth: 0 }}>
                  <TextField
                    select
                    id={`nf-${f.key}`}
                    label={f.label}
                    required
                    fullWidth
                    value={value}
                    onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                    error={!!err}
                    helperText={err ?? f.help}
                  >
                    {[...PEOPLE, ...extra].map((p) => (
                      <MenuItem key={p.jiraAccountId} value={p.jiraAccountId}>
                        {p.name}
                      </MenuItem>
                    ))}
                  </TextField>
                </Box>
              );
            }
            return (
              <Box key={f.key} sx={{ flex: '1 1 360px', minWidth: 0 }}>
                <TextField
                  id={`nf-${f.key}`}
                  label={f.label}
                  type={f.type}
                  required
                  value={values[f.key]}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  placeholder={f.placeholder}
                  error={!!err}
                  helperText={err ?? f.help}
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
            {busy ? 'Submitting…' : 'Submit brief'}
          </Button>
        </Box>
      </Card>
    </Box>
  );
}
