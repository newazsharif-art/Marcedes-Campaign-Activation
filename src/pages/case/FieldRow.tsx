import { Box, Checkbox, FormControlLabel, TextField, Typography } from '@mui/material';
import { memo } from 'react';
import { ToneChip } from '../../components/common';
import type { Finding, FindingStatus } from '../../domain/findings';
import { m3, type Tone } from '../../theme';
import { fieldDomId, type FieldDef } from './fieldDefs';

const FINDING_CHIP: Record<FindingStatus, [string, Tone]> = {
  found: ['Opus: found', 'success'],
  missing: ['Opus: missing', 'wait'],
  invalid: ['Opus: needs a fix', 'danger'],
  check: ['Opus: please check', 'progress'],
};

export function FindingPanel({ finding }: { finding: Finding }) {
  const [label, tone] = FINDING_CHIP[finding.status];
  return (
    <Box sx={{ bgcolor: m3.surfaceContainerLow, borderRadius: 2, px: 1.5, py: 1.25, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      <ToneChip tone={tone} label={label} sx={{ alignSelf: 'flex-start', height: 24, fontSize: 12 }} />
      <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
        From the brief:{' '}
        <Box component="span" sx={{ fontStyle: 'italic', color: 'text.primary' }}>
          {finding.source}
        </Box>
      </Typography>
      <Typography sx={{ fontSize: 13, lineHeight: '18px' }}>{finding.comment}</Typography>
    </Box>
  );
}

interface Props {
  def: FieldDef;
  value: unknown;
  error?: string;
  finding?: Finding;
  onChange: (key: string, value: unknown) => void;
}

function liveMessage(def: Extract<FieldDef, { kind: 'input' }>, value: string, error?: string) {
  if (error) return error;
  const n = value.trim().length;
  if (def.max) return `${n} / ${def.min ? `${def.min}–` : ''}${def.max} characters`;
  return def.hint ?? ' ';
}

/** One field on the confirm screen, with its live message and the Opus finding panel (only when Opus has one). */
export const FieldRow = memo(function FieldRow({ def, value, error, finding, onChange }: Props) {
  if (def.kind === 'heading') {
    return (
      <Box sx={{ flex: '1 1 100%', pt: 1.5 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 500, color: 'primary.main' }}>{def.text}</Typography>
      </Box>
    );
  }
  if (def.kind === 'info') {
    return (
      <Box sx={{ flex: '1 1 100%' }}>
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{def.text}</Typography>
      </Box>
    );
  }
  if (def.kind === 'checkbox') {
    return (
      <Box sx={{ flex: '1 1 200px', minWidth: 0 }}>
        <FormControlLabel
          control={<Checkbox id={fieldDomId(def.key)} checked={!!value} onChange={(e) => onChange(def.key, e.target.checked)} />}
          label={def.label}
          slotProps={{ typography: { sx: { fontSize: 14 } } }}
        />
      </Box>
    );
  }

  const text = typeof value === 'string' ? value : '';
  return (
    <Box sx={{ flex: def.half ? '1 1 280px' : '1 1 100%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <TextField
        id={fieldDomId(def.key)}
        label={def.required ? def.label : `${def.label} (optional)`}
        type={def.inputType ?? 'text'}
        value={text}
        onChange={(e) => onChange(def.key, e.target.value)}
        placeholder={def.placeholder}
        multiline={def.multiline}
        minRows={def.multiline ? 3 : undefined}
        error={!!error}
        helperText={liveMessage(def, text, error)}
        slotProps={{
          inputLabel: def.inputType === 'date' || def.placeholder ? { shrink: true } : undefined,
          htmlInput: { 'aria-invalid': !!error },
        }}
      />
      {finding && <FindingPanel finding={finding} />}
    </Box>
  );
});
