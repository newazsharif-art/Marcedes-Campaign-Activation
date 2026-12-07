import { Avatar, Box, Chip, List, ListItem, Typography, type ChipProps } from '@mui/material';
import type { ReactNode } from 'react';
import { STATUS_LABEL, type ActivityEntry, type CaseStatus, type JiraStatus } from '../domain/case';
import { formatMyt } from '../lib/time';
import { m3, toneColors, type Tone } from '../theme';
import { personName, withPersonNames } from '../config/people';

export function ToneChip({ tone, label, size = 'small', sx, ...rest }: { tone: Tone; label: ReactNode } & Omit<ChipProps, 'color'>) {
  const c = toneColors[tone];
  return <Chip {...rest} label={label} size={size} sx={[{ bgcolor: c.bg, color: c.fg }, ...(Array.isArray(sx) ? sx : [sx])]} />;
}

export function statusTone(status: CaseStatus): Tone {
  switch (status) {
    case 'waitingForOwnerInput':
    case 'waitingForApproval':
      return 'wait';
    case 'approved':
      return 'success';
    case 'cancelled':
      return 'danger';
    default:
      return 'progress';
  }
}

export function StatusChip({ status, size }: { status: CaseStatus; size?: 'small' | 'medium' }) {
  return <ToneChip tone={statusTone(status)} label={STATUS_LABEL[status]} size={size} />;
}

export function JiraChip({ status }: { status: JiraStatus }) {
  const tone: Tone = status === 'Open' ? 'success' : status === 'Cancelled' ? 'danger' : 'neutral';
  return <ToneChip tone={tone} label={status} />;
}

function avatarFor(actor: string) {
  if (actor === 'Opus') return { initial: 'O', bg: m3.primary, fg: m3.onPrimary };
  if (actor === 'Market team') return { initial: 'M', bg: m3.tertiaryContainer, fg: m3.onTertiaryContainer };
  return { initial: (actor || '?').charAt(0).toUpperCase(), bg: m3.secondaryContainer, fg: m3.onSecondaryContainer };
}

export function ActorAvatar({ actor }: { actor: string }) {
  const a = avatarFor(actor);
  return (
    <Avatar aria-hidden sx={{ width: 40, height: 40, bgcolor: a.bg, color: a.fg, fontSize: 16, fontWeight: 500 }}>
      {a.initial}
    </Avatar>
  );
}

/** Activity timeline, newest first. `extra` renders under each entry (e.g. a case link). */
export function ActivityList<T extends ActivityEntry>({ items, extra }: { items: T[]; extra?: (item: T) => ReactNode }) {
  return (
    <List disablePadding component="ol">
      {items.map((e, i) => (
        <ListItem
          key={`${e.at}-${i}`}
          alignItems="flex-start"
          sx={{ gap: 2, px: 2, py: 1.5, borderTop: `1px solid ${m3.surfaceContainerHighest}` }}
        >
          <ActorAvatar actor={personName(e.actor)} />
          <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {formatMyt(e.at)} · {personName(e.actor)}
            </Typography>
            <Typography variant="body2">{withPersonNames(e.text)}</Typography>
            {extra?.(e)}
          </Box>
        </ListItem>
      ))}
    </List>
  );
}

/** Coloured banner (amber / red / green / blue) with icon, title and text. */
export function Banner({ tone, icon, title, children }: { tone: Tone; icon: ReactNode; title: ReactNode; children?: ReactNode }) {
  const c = toneColors[tone];
  return (
    <Box
      role="status"
      sx={{ bgcolor: c.bg, color: c.fg, borderRadius: 3, px: 2.5, py: 2, display: 'flex', gap: 2, alignItems: 'flex-start' }}
    >
      <Box sx={{ display: 'flex', pt: '1px' }}>{icon}</Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Typography component="strong" sx={{ fontSize: 16, fontWeight: 500 }}>
          {title}
        </Typography>
        {children && (
          <Typography variant="body2" component="div">
            {children}
          </Typography>
        )}
      </Box>
    </Box>
  );
}

export function LoadError({ error }: { error: Error }) {
  return (
    <Typography color="error" role="alert">
      Couldn't load the data: {error.message}
    </Typography>
  );
}
