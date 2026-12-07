import CheckIcon from '@mui/icons-material/Check';
import SearchIcon from '@mui/icons-material/Search';
import { Box, Button, Card, Chip, InputBase, Typography } from '@mui/material';
import { Link as RouterLink, useSearchParams } from 'react-router';
import { useCases } from '../api/hooks';
import { LoadError, StatusChip } from '../components/common';
import { useSetPageTitle } from '../components/pageTitle';
import { STATUS_GROUPS, groupOf, type StatusGroup } from '../domain/case';
import { formatMyt } from '../lib/time';
import { m3 } from '../theme';
import { personName } from '../config/people';

type Filter = 'all' | StatusGroup;
const COLS = '100px minmax(0, 2fr) minmax(0, 1.6fr) 200px 190px 96px';

export function CasesPage() {
  useSetPageTitle('Cases');
  const [params, setParams] = useSearchParams();
  const { data: cases, error } = useCases();

  const filter = (STATUS_GROUPS.some((g) => g.key === params.get('status')) ? params.get('status') : 'all') as Filter;
  const query = params.get('q') ?? '';

  const update = (patch: { status?: Filter; q?: string }) => {
    const next = new URLSearchParams(params);
    if (patch.status !== undefined) {
      if (patch.status === 'all') next.delete('status');
      else next.set('status', patch.status);
    }
    if (patch.q !== undefined) {
      if (patch.q) next.set('q', patch.q);
      else next.delete('q');
    }
    setParams(next, { replace: true });
  };

  if (error) return <LoadError error={error} />;
  const list = cases ?? [];
  const q = query.trim().toLowerCase();
  const rows = [...list]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .filter((c) => filter === 'all' || groupOf(c.status) === filter)
    .filter((c) => !q || c.id.toLowerCase().includes(q) || c.campaignName.toLowerCase().includes(q));

  const chips: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: list.length },
    ...STATUS_GROUPS.map((g) => ({ key: g.key, label: g.label, count: list.filter((c) => groupOf(c.status) === g.key).length })),
  ];

  return (
    <Box component="section" sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'space-between' }}>
        <Box sx={{ flex: '0 1 420px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.5, height: 56, px: 2, borderRadius: 7, bgcolor: m3.surfaceContainerHigh }}>
          <SearchIcon sx={{ color: 'text.secondary' }} />
          <InputBase
            type="search"
            value={query}
            onChange={(e) => update({ q: e.target.value })}
            placeholder="Search by case ID or campaign"
            inputProps={{ 'aria-label': 'Search cases' }}
            sx={{ flex: '1 1 auto', fontSize: 16 }}
          />
        </Box>
        <Button variant="contained" component={RouterLink} to="/submit">
          Submit a brief
        </Button>
      </Box>

      <Box role="group" aria-label="Filter by status" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {chips.map((c) => {
          const active = c.key === filter;
          return (
            <Chip
              key={c.key}
              clickable
              aria-pressed={active}
              onClick={() => update({ status: c.key })}
              icon={active ? <CheckIcon /> : undefined}
              label={`${c.label} · ${c.count}`}
              variant={active ? 'filled' : 'outlined'}
              sx={{
                height: 32,
                fontSize: 14,
                ...(active
                  ? { bgcolor: m3.secondaryContainer, color: m3.onSecondaryContainer, '& .MuiChip-icon': { color: 'inherit' } }
                  : { borderColor: m3.outline, color: m3.onSurfaceVariant }),
              }}
            />
          );
        })}
      </Box>

      <Card sx={{ overflowX: 'auto' }}>
        <Box role="table" aria-label="Cases" sx={{ minWidth: 920 }}>
          <Box
            role="row"
            sx={{ display: 'grid', gridTemplateColumns: COLS, gap: 2, px: 2.5, height: 56, alignItems: 'center', borderBottom: `1px solid ${m3.outlineVariant}`, fontSize: 14, fontWeight: 500, color: 'text.secondary' }}
          >
            <span role="columnheader">Case</span>
            <span role="columnheader">Campaign</span>
            <span role="columnheader">Product owner</span>
            <span role="columnheader">Status</span>
            <span role="columnheader">Last update</span>
            <span role="columnheader" />
          </Box>
          {rows.map((c) => (
            <Box
              role="row"
              key={c.id}
              sx={{ display: 'grid', gridTemplateColumns: COLS, gap: 2, px: 2.5, minHeight: 60, alignItems: 'center', borderBottom: `1px solid ${m3.surfaceContainerHighest}`, fontSize: 14 }}
            >
              <Box role="cell" sx={{ fontWeight: 500 }}>
                {c.id}
              </Box>
              <span role="cell">{c.campaignName}</span>
              <Box role="cell" sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}>
                {personName(c.ownerJiraAccountId)}
              </Box>
              <Box role="cell" sx={{ justifySelf: 'start' }}>
                <StatusChip status={c.status} />
              </Box>
              <Box role="cell" sx={{ color: 'text.secondary' }}>
                {formatMyt(c.updatedAt)}
              </Box>
              <Box role="cell">
                <Button component={RouterLink} to={`/cases/${c.id}`} variant="text" aria-label={`Open ${c.id}`}>
                  Open
                </Button>
              </Box>
            </Box>
          ))}
          {cases && rows.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, py: 3 }}>
              No cases match this filter.
            </Typography>
          )}
        </Box>
      </Card>
    </Box>
  );
}
