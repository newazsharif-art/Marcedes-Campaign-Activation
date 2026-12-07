import { Avatar, Box, Button, ButtonBase, Card, Link, Typography } from '@mui/material';
import { Link as RouterLink, useNavigate } from 'react-router';
import { useCases } from '../api/hooks';
import { ActivityList, LoadError, StatusChip } from '../components/common';
import { useSetPageTitle } from '../components/pageTitle';
import { STATUS_GROUPS, groupOf, needsOwnerAction, type ActivityEntry, type StatusGroup } from '../domain/case';
import { m3 } from '../theme';
import { personName } from '../config/people';

const GROUP_DOT: Record<StatusGroup, string> = {
  inProgress: m3.primary,
  ownerInput: m3.warning,
  approval: m3.warning,
  approved: m3.success,
  cancelled: m3.error,
};

type FeedItem = ActivityEntry & { caseId: string; caseName: string };

export function DashboardPage() {
  useSetPageTitle('Dashboard');
  const navigate = useNavigate();
  const { data: cases, error } = useCases();
  if (error) return <LoadError error={error} />;
  const list = cases ?? [];

  const byRecent = [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const actions = byRecent.filter((c) => needsOwnerAction(c.status));
  const feed: FeedItem[] = list
    .flatMap((c) => c.activity.map((a) => ({ ...a, caseId: c.id, caseName: c.campaignName })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);

  return (
    <Box component="section" sx={{ display: 'flex', flexDirection: 'column', gap: 3.5 }}>
      <Typography color="text.secondary">Campaign briefs moving from submission to an approved Jira ticket.</Typography>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
        {STATUS_GROUPS.map((g) => (
          <ButtonBase
            key={g.key}
            onClick={() => navigate(`/cases?status=${g.key}`)}
            sx={{
              flex: '1 1 180px',
              minWidth: 0,
              textAlign: 'left',
              bgcolor: m3.surfaceContainerLowest,
              border: `1px solid ${m3.outlineVariant}`,
              borderRadius: 3,
              px: 2.5,
              py: 2,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: 14, fontWeight: 500, color: 'text.secondary' }}>
              <Box aria-hidden sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: GROUP_DOT[g.key] }} />
              {g.label}
            </Box>
            <Typography sx={{ fontSize: 36, lineHeight: '44px' }}>{cases ? list.filter((c) => groupOf(c.status) === g.key).length : '–'}</Typography>
            <Typography sx={{ fontSize: 14, fontWeight: 500, color: 'primary.main' }}>View cases</Typography>
          </ButtonBase>
        ))}
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 3, alignItems: 'flex-start' }}>
        <Card component="section" aria-label="Needs action" sx={{ flex: '999 1 520px', minWidth: 0, pt: 2.5, px: 1, pb: 1 }}>
          <Box sx={{ px: 2, pb: 1.5, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
            <Typography variant="h3" component="h2">
              Needs action
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Waiting for the product owner to confirm fields or approve a Draft ticket.
            </Typography>
          </Box>
          {actions.map((c) => (
            <Box
              key={c.id}
              sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 16px', px: 2, py: 1.5, borderTop: `1px solid ${m3.surfaceContainerHighest}` }}
            >
              <Avatar aria-hidden sx={{ bgcolor: m3.secondaryContainer, color: m3.onSecondaryContainer, fontSize: 16, fontWeight: 500 }}>
                {c.campaignName.charAt(0).toUpperCase()}
              </Avatar>
              <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
                <Typography>{c.campaignName}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                  {c.id} · waiting for {personName(c.ownerJiraAccountId)}
                </Typography>
              </Box>
              <StatusChip status={c.status} />
              <Button variant="contained" component={RouterLink} to={`/cases/${c.id}`}>
                {c.status === 'waitingForOwnerInput' ? 'Confirm fields' : 'Review and approve'}
              </Button>
            </Box>
          ))}
          {cases && actions.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ p: 2, borderTop: `1px solid ${m3.surfaceContainerHighest}` }}>
              Nothing is waiting for the product owner.
            </Typography>
          )}
        </Card>

        <Card component="section" aria-label="Recent activity" sx={{ flex: '1 1 340px', minWidth: 0, pt: 2.5, px: 1, pb: 1 }}>
          <Typography variant="h3" component="h2" sx={{ px: 2, pb: 1.5 }}>
            Recent activity
          </Typography>
          <ActivityList
            items={feed}
            extra={(e) => (
              <Link component={RouterLink} to={`/cases/${e.caseId}`} underline="hover" sx={{ fontSize: 14, fontWeight: 500, alignSelf: 'flex-start' }}>
                {e.caseId} · {e.caseName}
              </Link>
            )}
          />
        </Card>
      </Box>
    </Box>
  );
}
