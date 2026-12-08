import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { Alert, Box, Button, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { api } from '../../api';
import { LIMITS } from '../../config/limits';
import { personName } from '../../config/people';
import type { CaseRecord } from '../../domain/case';
import { formatMyt } from '../../lib/time';
import { useDeadlinePassed } from '../../lib/useDeadlinePassed';
import { m3 } from '../../theme';

/**
 * Step 5: check the Draft ticket in Jira, then approve, or reject with a required reason.
 * No edits at this stage. For a real Opus case the decision goes back to Opus (spec 03).
 */
export function ReviewDecision({ record }: { record: CaseRecord }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState('');
  const reasonOk = reason.trim().length >= LIMITS.rejectReasonMin;
  const deadline = record.approvalDeadline;
  const deadlinePassed = useDeadlinePassed(deadline);
  const isOpus = !!record.opusCaseId;
  const key = record.jira?.key;

  const send = async (kind: 'approve' | 'reject', fn: () => Promise<unknown>) => {
    setBusy(kind);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <Box component="section" aria-label="Your decision" sx={{ bgcolor: m3.surfaceContainerLow, borderRadius: 3, p: 2.5, display: 'flex', flexDirection: 'column', gap: 1.75 }}>
      <Typography variant="h3">Your decision</Typography>
      <Typography variant="body2" color="text.secondary">
        Open the Draft ticket {key} in Jira and check it{record.content ? ' against the PDF below' : ', including the attached PDF'}. Approving makes the case Live: the ticket opens and is assigned to{' '}
        {personName(record.hubJiraAccountId)}. Rejecting cancels the ticket and ends this case.
        {deadline && !deadlinePassed && ` Decide by ${formatMyt(deadline)}. After that, Opus closes this case.`}
      </Typography>
      {record.jira && (
        <Button
          variant="outlined"
          href={record.jira.url}
          target="_blank"
          rel="noopener"
          endIcon={<OpenInNewIcon />}
          sx={{ alignSelf: 'flex-start', borderColor: m3.outline }}
        >
          Open {key} in Jira
        </Button>
      )}
      {deadlinePassed && (
        <Alert severity="error">
          The 24-hour window for this decision passed at {formatMyt(deadline)}. Opus no longer accepts a decision. Submit the brief again to start a new case.
        </Alert>
      )}
      {!rejecting ? (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" disabled={!!busy || deadlinePassed} onClick={() => send('approve', () => api.decide(record.id, { decision: 'approve' }))}>
            {busy === 'approve' ? 'Approving…' : 'Approve'}
          </Button>
          <Button variant="outlined" color="error" disabled={!!busy || deadlinePassed} onClick={() => setRejecting(true)} sx={{ borderColor: m3.outline }}>
            Reject
          </Button>
        </Box>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, maxWidth: 640 }}>
          <TextField
            id="reject-reason"
            label="Reason for rejecting"
            required
            multiline
            minRows={3}
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="For example: the CTA link points to the wrong page."
            helperText={isOpus ? 'Kept on this case. Opus only receives that you rejected the ticket.' : 'Recorded on the Jira ticket as a comment.'}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button
              variant="contained"
              color="error"
              disabled={!reasonOk || !!busy || deadlinePassed}
              onClick={() => send('reject', () => api.decide(record.id, { decision: 'reject', reason: reason.trim() }))}
            >
              {busy === 'reject' ? 'Rejecting…' : 'Reject and cancel ticket'}
            </Button>
            <Button
              variant="text"
              disabled={!!busy}
              onClick={() => {
                setRejecting(false);
                setReason('');
              }}
            >
              Back
            </Button>
          </Box>
        </Box>
      )}
      {error && <Alert severity="error">{error}</Alert>}
    </Box>
  );
}
