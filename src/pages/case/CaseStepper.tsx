import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import { Box, Card, Typography } from '@mui/material';
import type { CaseRecord } from '../../domain/case';
import { m3 } from '../../theme';

const LABELS = ['Submit brief', 'Validate', 'Confirm fields', 'PDF and Draft ticket', 'Approve', 'Result'];

type StepState = 'done' | 'current' | 'todo' | 'cancelled' | 'approved';

/** State of each of the 6 steps for a case. */
export function stepStates(record: Pick<CaseRecord, 'status' | 'cancellation'> & Partial<Pick<CaseRecord, 'ownerInputSkipped'>>): { state: StepState; sub: string }[] {
  const opusCancelled = record.status === 'cancelled' && record.cancellation?.by === 'opus';
  const current = opusCancelled
    ? 2
    : ({ waitingForAiValidation: 2, waitingForOwnerInput: 3, creatingPdfAndTicket: 4, waitingForApproval: 5, approved: 7, cancelled: 7 } as const)[record.status];

  return LABELS.map((_, i) => {
    const n = i + 1;
    if (opusCancelled && n === 2) return { state: 'cancelled', sub: 'Cancelled by Opus' };
    if (n === 3 && record.ownerInputSkipped) return { state: 'done', sub: 'Skipped: no issues' };
    if (n === 6 && record.status === 'approved') return { state: 'approved', sub: 'Live' };
    if (n === 6 && record.status === 'cancelled' && !opusCancelled) return { state: 'cancelled', sub: 'Cancelled' };
    if (n < current) return { state: 'done', sub: 'Done' };
    if (n === current) {
      const waiting = record.status === 'waitingForOwnerInput' || record.status === 'waitingForApproval';
      return { state: 'current', sub: waiting ? 'Waiting for product owner' : 'In progress' };
    }
    return { state: 'todo', sub: 'Not started' };
  });
}

const CIRCLE: Record<StepState, object> = {
  done: { bgcolor: m3.primary, color: m3.onPrimary },
  current: { bgcolor: m3.primaryContainer, color: m3.onPrimaryContainer, border: `2px solid ${m3.primary}` },
  todo: { bgcolor: 'transparent', color: m3.onSurfaceVariant, border: `1px solid ${m3.outline}` },
  cancelled: { bgcolor: m3.error, color: m3.onError },
  approved: { bgcolor: m3.success, color: m3.onSuccess },
};

export function CaseStepper({ record }: { record: CaseRecord }) {
  const steps = stepStates(record);
  return (
    <Card component="ol" aria-label="Progress" sx={{ listStyle: 'none', m: 0, px: 3, py: 2.5, display: 'flex', flexWrap: 'wrap', gap: '16px 8px' }}>
      {steps.map((s, i) => (
        <Box component="li" key={LABELS[i]} aria-current={s.state === 'current' ? 'step' : undefined} sx={{ flex: '1 1 96px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box
              sx={{ flex: '0 0 28px', width: 28, height: 28, boxSizing: 'border-box', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 500, ...CIRCLE[s.state] }}
            >
              {s.state === 'done' || s.state === 'approved' ? (
                <CheckIcon sx={{ fontSize: 16 }} />
              ) : s.state === 'cancelled' ? (
                <CloseIcon sx={{ fontSize: 16 }} />
              ) : (
                i + 1
              )}
            </Box>
            <Box aria-hidden sx={{ flex: '1 1 auto', height: 2, borderRadius: 1, bgcolor: i === 5 ? 'transparent' : s.state === 'done' ? m3.primary : m3.outlineVariant }} />
          </Box>
          <Typography sx={{ fontSize: 14, fontWeight: 500, color: s.state === 'todo' ? 'text.secondary' : 'text.primary' }}>{LABELS[i]}</Typography>
          <Typography variant="caption" color="text.secondary">
            {s.sub}
          </Typography>
        </Box>
      ))}
    </Card>
  );
}
