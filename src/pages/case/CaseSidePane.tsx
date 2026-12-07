import { Box, Card, Link, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { ActivityList, JiraChip } from '../../components/common';
import type { CaseRecord } from '../../domain/case';
import { formatDate, formatMyt } from '../../lib/time';
import { pdfFileName } from './PdfPreview';
import { personName } from '../../config/people';

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Typography component="dt" variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography component="dd" variant="body2" sx={{ m: 0, mt: 0.25, overflowWrap: 'anywhere' }}>
        {children}
      </Typography>
    </div>
  );
}

/** Right supporting pane: Jira ticket card (when it exists), case details, activity. */
export function CaseSidePane({ record }: { record: CaseRecord }) {
  const { jira } = record;
  return (
    <Box component="aside" aria-label="Case information" sx={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
      {jira && (
        <Card sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography variant="caption" sx={{ fontWeight: 500, color: 'text.secondary' }}>
            Jira ticket
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
            <Typography sx={{ fontSize: 22 }}>{jira.key}</Typography>
            <JiraChip status={jira.status} />
          </Box>
          <Box component="dl" sx={{ m: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
            <Item label="Summary">{record.campaignName}</Item>
            <Item label="Assignee">{jira.assignee ? personName(jira.assignee) : 'Unassigned'}</Item>
            <Item label="Attachment">{pdfFileName(record)}</Item>
          </Box>
          <Link href={jira.url} target="_blank" rel="noopener" sx={{ alignSelf: 'flex-start', fontSize: 14, fontWeight: 500 }}>
            Open {jira.key} in Jira
          </Link>
        </Card>
      )}

      <Card component="section" aria-label="Case details" sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Typography variant="h3">Case details</Typography>
        <Box component="dl" sx={{ m: 0, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Item label="Case ID">{record.id}</Item>
          <Item label="Opus case">{record.opusCaseId ?? 'Simulated'}</Item>
          {record.opusExecutionId && <Item label="Opus execution">{record.opusExecutionId}</Item>}
          <Item label="Brief file">
            <Link href={record.briefLink} target="_blank" rel="noopener" sx={{ fontWeight: 500 }}>
              Open the brief in Google Drive
            </Link>
          </Item>
          <Item label="Product owner">{personName(record.ownerJiraAccountId)}</Item>
          <Item label="Hub person">{personName(record.hubJiraAccountId)}</Item>
          <Item label="Market and locale">
            {record.market || 'Not given'} · {record.locale || 'Not given'}
          </Item>
          <Item label="Go-live date">{formatDate(record.goLive)}</Item>
          <Item label="Submitted">{formatMyt(record.createdAt)}</Item>
          <Item label="Jira ticket">{jira ? `${jira.key} (${jira.status})` : 'Not created'}</Item>
        </Box>
      </Card>

      <Card component="section" aria-label="Case activity" sx={{ pt: 2.5, px: 1, pb: 1 }}>
        <Typography variant="h3" sx={{ px: 2, pb: 1.5 }}>
          Activity
        </Typography>
        <ActivityList items={[...record.activity].reverse()} />
      </Card>
    </Box>
  );
}
