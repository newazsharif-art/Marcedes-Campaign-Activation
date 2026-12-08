import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { Box, Button, Card, LinearProgress, Typography } from '@mui/material';
import { Link as RouterLink, useParams } from 'react-router';
import { useCase } from '../api/hooks';
import { Banner, LoadError, StatusChip } from '../components/common';
import { useSetPageTitle } from '../components/pageTitle';
import type { CaseRecord } from '../domain/case';
import { personName } from '../config/people';
import { formatMyt } from '../lib/time';
import { CaseSidePane } from './case/CaseSidePane';
import { CaseStepper } from './case/CaseStepper';
import { ConfirmFields } from './case/ConfirmFields';
import { PdfPreview } from './case/PdfPreview';
import { ReviewDecision } from './case/ReviewDecision';

const WORKING: Partial<Record<CaseRecord['status'], [string, string]>> = {
  waitingForAiValidation: [
    'Waiting for AI validation',
    'Opus is reading the brief and checking it against the campaign page template. The product owner is notified when the fields are ready to confirm.',
  ],
  creatingPdfAndTicket: [
    'Creating the structured PDF and Draft ticket',
    'Opus is building the structured brief PDF from the confirmed fields and creating a Draft Jira ticket with the PDF attached.',
  ],
};

function WorkingPanel({ status }: { status: CaseRecord['status'] }) {
  const [title, text] = WORKING[status]!;
  return (
    <Card sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 1.5, maxWidth: 760 }}>
      <Typography variant="h3">{title}</Typography>
      <Typography color="text.secondary">{text}</Typography>
      <LinearProgress aria-label="Opus is working" sx={{ height: 4, borderRadius: 2 }} />
      <Typography variant="caption" color="text.secondary">
        Opus is working on this step. The page updates when it finishes.
      </Typography>
    </Card>
  );
}

function MainColumn({ record }: { record: CaseRecord }) {
  const { status, cancellation, jira, content } = record;

  if (WORKING[status]) return <WorkingPanel status={status} />;

  if (status === 'cancelled' && cancellation?.by === 'opus') {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 760 }}>
        <Banner tone="danger" icon={<ErrorOutlineIcon />} title="Cancelled. Opus couldn't open the brief file.">
          {cancellation.reason} Cancelled by Opus on {formatMyt(cancellation.at)}. No Jira ticket was created.
        </Banner>
        <Typography variant="body2" color="text.secondary">
          Share the file with the Opus service account, then submit the brief again. It starts as a new case.
        </Typography>
        <Button variant="contained" component={RouterLink} to={`/submit?from=${record.id}`} sx={{ alignSelf: 'flex-start' }}>
          Submit the brief again
        </Button>
      </Box>
    );
  }

  if (status === 'waitingForOwnerInput' && content) {
    // Keyed by case so the form state resets when switching cases.
    return <ConfirmFields key={record.id} record={record} />;
  }

  // A clean brief can skip owner input (spec 03, section 16): no content, but a ticket to decide on.
  if (!content && !record.ownerInputSkipped) return null;

  const ownerCancelled = status === 'cancelled' && cancellation?.by === 'owner';
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      {status === 'approved' && (
        <Banner tone="success" icon={<CheckCircleOutlineIcon />} title={`Live. ${jira?.key} is Open and assigned to ${personName(record.hubJiraAccountId)}.`}>
          Approved by {personName(record.approval?.by ?? record.ownerJiraAccountId)} on {formatMyt(record.approval?.at)}. Jira has notified the hub.
          {!record.opusCaseId && ' The decision is recorded on the ticket as a comment.'}
        </Banner>
      )}
      {ownerCancelled && (
        <Banner tone="danger" icon={<CancelOutlinedIcon />} title={`Cancelled. The product owner rejected ${jira?.key} and this case has ended.`}>
          Reason: “{cancellation.reason}”. Rejected by {personName(record.ownerJiraAccountId)} on {formatMyt(cancellation.at)}.
        </Banner>
      )}
      {status === 'waitingForApproval' && <ReviewDecision key={record.id} record={record} />}
      {(status === 'approved' || ownerCancelled) && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {ownerCancelled && (
            <Button variant="contained" component={RouterLink} to={`/submit?from=${record.id}`}>
              Submit a corrected brief
            </Button>
          )}
          <Button variant="outlined" component={RouterLink} to="/cases">
            Back to cases
          </Button>
        </Box>
      )}
      {content ? (
        <PdfPreview record={record} content={content} />
      ) : (
        <Banner tone="progress" icon={<InfoOutlinedIcon />} title="Opus found no issues in the brief.">
          It skipped the owner check and created the ticket directly. Review the ticket and its PDF in Jira{status === 'waitingForApproval' ? ' before you decide' : ''}.
        </Banner>
      )}
    </Box>
  );
}

export function CaseDetailPage() {
  const { id } = useParams();
  useSetPageTitle(`Case ${id ?? ''}`, { to: '/cases', label: 'Back to cases' });
  const { data: record, error, loading } = useCase(id);

  if (error) return <LoadError error={error} />;
  if (loading || !record) return <LinearProgress aria-label="Loading case" />;

  return (
    <Box component="section" sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Typography variant="h2">{record.campaignName}</Typography>
        <StatusChip status={record.status} size="medium" />
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 3, alignItems: 'flex-start' }}>
        <Box sx={{ flex: '999 1 640px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <CaseStepper record={record} />
          <MainColumn record={record} />
        </Box>
        <CaseSidePane record={record} />
      </Box>
    </Box>
  );
}
