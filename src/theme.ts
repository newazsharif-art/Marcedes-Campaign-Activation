import { createTheme } from '@mui/material/styles';

/** Material Design 3 baseline blue scheme, mapped onto MUI. */
export const m3 = {
  primary: '#005AC1',
  onPrimary: '#FFFFFF',
  primaryContainer: '#D8E2FF',
  onPrimaryContainer: '#001A41',
  secondaryContainer: '#DCE2F9',
  onSecondaryContainer: '#151B2C',
  tertiaryContainer: '#FFD8E4',
  onTertiaryContainer: '#31111D',
  error: '#BA1A1A',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#410002',
  warningContainer: '#FFDDB8',
  onWarningContainer: '#2A1800',
  warning: '#8B5000',
  success: '#146C2E',
  successContainer: '#C2EFC6',
  onSuccessContainer: '#002109',
  surface: '#FAF9FD',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F4F3FA',
  surfaceContainer: '#EEEDF4',
  surfaceContainerHigh: '#E9E7EF',
  surfaceContainerHighest: '#E3E2E9',
  onSurface: '#1A1B1F',
  onSurfaceVariant: '#44474F',
  outline: '#74777F',
  outlineVariant: '#C4C6D0',
} as const;

export type Tone = 'progress' | 'wait' | 'success' | 'danger' | 'neutral';

export const toneColors: Record<Tone, { bg: string; fg: string }> = {
  progress: { bg: m3.primaryContainer, fg: m3.onPrimaryContainer },
  wait: { bg: m3.warningContainer, fg: m3.onWarningContainer },
  success: { bg: m3.successContainer, fg: m3.onSuccessContainer },
  danger: { bg: m3.errorContainer, fg: m3.onErrorContainer },
  neutral: { bg: m3.surfaceContainerHighest, fg: m3.onSurface },
};

export const theme = createTheme({
  palette: {
    primary: { main: m3.primary, contrastText: m3.onPrimary },
    secondary: { main: '#565E71' },
    error: { main: m3.error },
    warning: { main: m3.warning },
    success: { main: m3.success },
    background: { default: m3.surface, paper: m3.surfaceContainerLowest },
    text: { primary: m3.onSurface, secondary: m3.onSurfaceVariant },
    divider: m3.outlineVariant,
  },
  // Base unit for sx radius values: borderRadius: 3 → 12px, 2 → 8px, 7 → 28px.
  shape: { borderRadius: 4 },
  typography: {
    fontFamily: 'Roboto, Arial, Helvetica, sans-serif',
    h1: { fontSize: 22, fontWeight: 400, lineHeight: '28px' },
    h2: { fontSize: 32, fontWeight: 400, lineHeight: '40px' },
    h3: { fontSize: 22, fontWeight: 400, lineHeight: '28px' },
    h4: { fontSize: 16, fontWeight: 500, lineHeight: '24px' },
    button: { textTransform: 'none', fontWeight: 500, letterSpacing: 0.1 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 20, minHeight: 40, paddingLeft: 24, paddingRight: 24 },
        text: { paddingLeft: 12, paddingRight: 12 },
        outlined: { borderColor: m3.outline },
      },
    },
    MuiCard: {
      defaultProps: { variant: 'outlined' },
      styleOverrides: { root: { borderRadius: 12, borderColor: m3.outlineVariant } },
    },
    MuiChip: {
      styleOverrides: { root: { borderRadius: 8, fontWeight: 500 } },
    },
    MuiOutlinedInput: {
      styleOverrides: { root: { borderRadius: 4, backgroundColor: m3.surfaceContainerLowest } },
    },
    MuiTextField: { defaultProps: { variant: 'outlined', fullWidth: true } },
    MuiFab: {
      styleOverrides: { root: { borderRadius: 16, textTransform: 'none' } },
    },
  },
});
