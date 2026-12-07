import { Alert, Box, Button, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { api } from '../../api';
import { LIMITS } from '../../config/limits';
import type { CaseRecord } from '../../domain/case';
import { m3 } from '../../theme';
import { personName } from '../../config/people';

/** Step 5: approve, or reject with a required reason. No edits at this stage. */
export function ReviewDecision({ record }: { record: CaseRecord }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reasonOk = reason.trim().length >= LIMITS.rejectReasonMin;

  const send = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Box component="section" aria-label="Your decision" sx={{ bgcolor: m3.surfaceContainerLow, borderRadius: 3, p: 2.5, display: 'flex', flexDirection: 'column', gap: 1.75 }}>
      <Typography variant="h3">Your decision</Typography>
      <Typography variant="body2" color="text.secondary">
        Review the PDF below and the Draft ticket {record.jira?.key}. Approving opens the ticket and assigns it to {personName(record.hubJiraAccountId)}. Rejecting cancels it and ends this
        case.
      </Typography>
      {!rejecting ? (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" disabled={busy} onClick={() => send(() => api.decide(record.id, { decision: 'approve' }))}>
            Approve
          </Button>
          <Button variant="outlined" color="error" disabled={busy} onClick={() => setRejecting(true)} sx={{ borderColor: m3.outline }}>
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
            helperText="Recorded on the Jira ticket as a comment."
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button
              variant="contained"
              color="error"
              disabled={!reasonOk || busy}
              onClick={() => send(() => api.decide(record.id, { decision: 'reject', reason: reason.trim() }))}
            >
              Reject and cancel ticket
            </Button>
            <Button
              variant="text"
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
