import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Alert, Box, Button, ButtonBase, Card, Collapse, Typography } from '@mui/material';
import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router';
import { api } from '../../api';
import { Banner, ToneChip } from '../../components/common';
import type { CaseRecord } from '../../domain/case';
import { SECTION_TYPE_LABEL } from '../../domain/content';
import { countFindings, type Finding, type Findings } from '../../domain/findings';
import { getByKey, setByKey, toContent, toFormModel, type FormModel } from '../../domain/formModel';
import { validateForm, type FieldErrors } from '../../domain/validate';
import { formatMyt } from '../../lib/time';
import { useDeadlinePassed } from '../../lib/useDeadlinePassed';
import { m3 } from '../../theme';
import { FieldRow, FindingPanel } from './FieldRow';
import { fieldDomId, inputKeys, pageFieldDefs, sectionFieldDefs, type FieldDef } from './fieldDefs';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Fields({ defs, form, errors, findings, onChange }: { defs: FieldDef[]; form: FormModel; errors: FieldErrors; findings: Findings; onChange: (k: string, v: unknown) => void }) {
  return (
    <>
      {defs.map((d, i) => {
        const key = d.kind === 'input' || d.kind === 'checkbox' ? d.key : undefined;
        return (
          <FieldRow
            key={key ?? `${d.kind}-${i}`}
            def={d}
            value={key ? getByKey(form, key) : undefined}
            error={key ? errors[key] : undefined}
            finding={key ? findings[key] : undefined}
            onChange={onChange}
          />
        );
      })}
    </>
  );
}

/** Opus findings whose key matches no field on the form (spec 02). Shown at the top of their card. */
function OtherNotes({ notes }: { notes: [string, Finding][] }) {
  if (!notes.length) return null;
  return (
    <Box sx={{ flex: '1 1 100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Typography sx={{ fontSize: 14, fontWeight: 500 }}>Other Opus notes</Typography>
      {notes.map(([key, f]) => (
        <Box key={key} id={fieldDomId(key)} tabIndex={-1} sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, outline: 'none' }}>
          <Typography variant="caption" color="text.secondary">
            {key}
          </Typography>
          <FindingPanel finding={f} />
        </Box>
      ))}
    </Box>
  );
}

/** Step 3: the product owner checks every extracted field, fixes the flagged ones and submits. */
export function ConfirmFields({ record }: { record: CaseRecord }) {
  const [form, setForm] = useState<FormModel>(() => toFormModel(record.content!));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const findings = record.findings;

  const onChange = useCallback((key: string, value: unknown) => setForm((f) => setByKey(f, key, value)), []);

  const errors = useMemo(() => validateForm(form), [form]);
  const { flagged, checks } = countFindings(findings);

  const pageDefs = useMemo(() => pageFieldDefs(), []);
  const sections = useMemo(
    () =>
      form.sections.map((sec) => {
        const defs = sectionFieldDefs(sec);
        const keys = inputKeys(defs);
        return {
          sec,
          defs,
          issues: keys.filter((k) => errors[k]),
          // Every `check` in the section, including notes on keys with no field, so the card starts expanded.
          checks: Object.entries(findings).filter(([k, f]) => f.status === 'check' && (keys.includes(k) || k.startsWith(`${sec.sectionId}.`))).length,
        };
      }),
    [form.sections, errors, findings],
  );
  const pageIssues = inputKeys(pageDefs).filter((k) => errors[k]);

  // Findings with no matching field: by section ID, or on the Campaign and page card.
  const otherNotes = useMemo(() => {
    const shown = new Set([...inputKeys(pageDefs), ...sections.flatMap((s) => inputKeys(s.defs))]);
    const sectionIds = new Set(form.sections.map((s) => s.sectionId));
    const bySection: Record<string, [string, Finding][]> = {};
    for (const [key, f] of Object.entries(findings)) {
      if (shown.has(key)) continue;
      const head = key.split('.')[0];
      const where = sectionIds.has(head) ? head : 'page';
      (bySection[where] ??= []).push([key, f]);
    }
    return bySection;
  }, [findings, pageDefs, sections, form.sections]);

  const deadline = record.ownerInputDeadline;
  const deadlinePassed = useDeadlinePassed(deadline);
  const issueCount = pageIssues.length + sections.reduce((n, s) => n + s.issues.length, 0);

  /**
   * Every key on the screen in page order: notes with no field, then the fields,
   * card by card. The jump button stops at the ones that block submit or that
   * Opus flagged (missing / invalid).
   */
  const orderedKeys = useMemo(
    () => [
      ...(otherNotes.page ?? []).map(([k]) => k),
      ...inputKeys(pageDefs),
      ...sections.flatMap((s) => [...(otherNotes[s.sec.sectionId] ?? []).map(([k]) => k), ...inputKeys(s.defs)]),
    ],
    [otherNotes, pageDefs, sections],
  );
  const isStop = (k: string) => !!errors[k] || findings[k]?.status === 'missing' || findings[k]?.status === 'invalid';
  const stopCount = orderedKeys.filter(isStop).length;
  /** The key the button last jumped to; the next click goes to the first stop after it. */
  const [lastJump, setLastJump] = useState<string | null>(null);

  // Sections with issues or checks start expanded; clean ones collapsed.
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(sections.map((s) => [s.sec.sectionId, s.issues.length > 0 || s.checks > 0])),
  );
  const setAll = (open: boolean) => setExpanded(Object.fromEntries(form.sections.map((s) => [s.sectionId, open])));

  const jumpToNextIssue = () => {
    const from = lastJump ? orderedKeys.indexOf(lastJump) : -1;
    const key = orderedKeys.find((k, i) => i > from && isStop(k)) ?? orderedKeys.find(isStop);
    if (!key) return;
    setLastJump(key);
    const sectionId = key.split('.')[0];
    const inSection = form.sections.some((s) => s.sectionId === sectionId);
    const wasOpen = !inSection || expanded[sectionId];
    if (inSection) setExpanded((e) => ({ ...e, [sectionId]: true }));
    setTimeout(
      () => {
        const el = document.getElementById(fieldDomId(key));
        if (el) {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          el.focus({ preventScroll: true });
        }
      },
      wasOpen ? 0 : 260,
    );
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (issueCount > 0 || submitting || deadlinePassed) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      await api.confirmFields(record.id, toContent(form));
      // The case reloads through the API subscription / polling and moves to the next step.
    } catch (err) {
      setSubmitError((err as Error).message);
      setSubmitting(false);
    }
  };

  const issuesText = issueCount > 0 ? `${plural(issueCount, 'field needs', 'fields need')} a fix` : 'All fields pass. Ready to submit.';
  const issuesColor = issueCount > 0 ? m3.error : m3.success;
  const chipFor = (n: number, c: number) =>
    n ? <ToneChip tone="danger" label={plural(n, 'issue', 'issues')} /> : c ? <ToneChip tone="progress" label="Please check" /> : <ToneChip tone="success" label="OK" />;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {deadlinePassed ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Banner tone="danger" icon={<ErrorOutlineIcon />} title="The 24-hour window has passed. Submit the brief again to start a new case.">
            Opus closed this case at {formatMyt(deadline)}. The fields below can no longer be submitted.
          </Banner>
          <Button variant="contained" component={RouterLink} to={`/submit?from=${record.id}`} sx={{ alignSelf: 'flex-start' }}>
            Submit the brief again
          </Button>
        </Box>
      ) : (
        <Banner
          tone="wait"
          icon={<WarningAmberIcon />}
          title={`Opus flagged ${plural(flagged, 'field', 'fields')} in the brief and asks you to check ${checks} more.`}
        >
          {issueCount > 0
            ? `${plural(issueCount, 'field breaks', 'fields break')} the form rules and must be fixed before you can submit. `
            : 'All fields pass the form rules. '}
          Read Opus's notes on the flagged fields and decide whether to change them. The PDF and Jira ticket are created only from what you confirm here.
          {deadline && ` Confirm by ${formatMyt(deadline)}. After that, Opus closes this case.`}
        </Banner>
      )}

      <Card
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 2,
          px: 2,
          py: 1.5,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1.5,
          alignItems: 'center',
          boxShadow: `0 1px 3px ${m3.shadow}`,
        }}
      >
        <Typography variant="body2" sx={{ flex: '1 1 260px' }} aria-live="polite">
          <strong style={{ fontWeight: 500 }}>{plural(form.sections.length, 'section', 'sections')}</strong> ·{' '}
          <Box component="span" sx={{ fontWeight: 500, color: issuesColor }}>
            {issuesText}
          </Box>
        </Typography>
        <Button
          onClick={jumpToNextIssue}
          disabled={stopCount === 0}
          title="Goes through the fields that need a fix and the fields Opus flagged, in page order"
          sx={{ bgcolor: m3.primaryContainer, color: m3.onPrimaryContainer, '&:hover': { bgcolor: m3.primaryContainerHover } }}
        >
          Jump to next issue
        </Button>
        <Button variant="text" onClick={() => setAll(true)}>
          Expand all
        </Button>
        <Button variant="text" onClick={() => setAll(false)}>
          Collapse all
        </Button>
      </Card>

      <Box component="form" noValidate onSubmit={onSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, maxWidth: 1240 }}>
        <Card
          component="section"
          aria-label="Campaign and page"
          sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 2, borderColor: pageIssues.length ? m3.error : m3.outlineVariant }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
            <Typography variant="h3" sx={{ flex: '1 1 auto' }}>
              Campaign and page
            </Typography>
            {chipFor(pageIssues.length, 0)}
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '16px 20px' }}>
            <OtherNotes notes={otherNotes.page ?? []} />
            <Fields defs={pageDefs} form={form} errors={errors} findings={findings} onChange={onChange} />
          </Box>
        </Card>

        {sections.map(({ sec, defs, issues, checks: secChecks }) => {
          const open = !!expanded[sec.sectionId];
          const panelId = `section-${sec.sectionId}`;
          return (
            <Card
              key={sec.sectionId}
              component="section"
              aria-label={`${sec.sectionId} ${SECTION_TYPE_LABEL[sec.type]}`}
              sx={{ borderColor: issues.length ? m3.error : m3.outlineVariant }}
            >
              <ButtonBase
                onClick={() => setExpanded((e) => ({ ...e, [sec.sectionId]: !open }))}
                aria-expanded={open}
                aria-controls={panelId}
                sx={{ width: '100%', px: 2.5, py: 2, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', justifyContent: 'flex-start', textAlign: 'left' }}
              >
                <Box sx={{ height: 28, minWidth: 40, px: 1.25, borderRadius: 2, bgcolor: m3.surfaceContainer, fontSize: 13, fontWeight: 500, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  {sec.sectionId}
                </Box>
                <Typography sx={{ fontSize: 12, fontWeight: 500, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  {SECTION_TYPE_LABEL[sec.type]}
                </Typography>
                <Typography sx={{ flex: '1 1 200px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {sec.title || '(no title)'}
                </Typography>
                {chipFor(issues.length, secChecks)}
                <ExpandMoreIcon sx={{ color: 'text.secondary', transition: 'transform 150ms', transform: open ? 'rotate(180deg)' : 'none' }} />
              </ButtonBase>
              <Collapse in={open} timeout={200}>
                <Box id={panelId} sx={{ px: 2.5, pt: 0.5, pb: 2.5, display: 'flex', flexWrap: 'wrap', gap: '16px 20px', borderTop: `1px solid ${m3.surfaceContainerHighest}` }}>
                  <OtherNotes notes={otherNotes[sec.sectionId] ?? []} />
                  <Fields defs={defs} form={form} errors={errors} findings={findings} onChange={onChange} />
                </Box>
              </Collapse>
            </Card>
          );
        })}

        {submitError && <Alert severity="error">{submitError}</Alert>}

        <Card sx={{ px: 2.5, py: 2, display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography sx={{ flex: '1 1 240px', fontSize: 14, fontWeight: 500, color: issuesColor }}>{issuesText}</Typography>
          <Button type="submit" variant="contained" disabled={issueCount > 0 || submitting || deadlinePassed}>
            {submitting ? 'Submitting…' : 'Confirm and submit'}
          </Button>
        </Card>
      </Box>
    </Box>
  );
}
