import { createTheme } from '@mui/material/styles';

/**
 * Material Design 3 baseline blue scheme, light and dark.
 *
 * Screens use `m3.<token>`, which is a CSS variable (`var(--m3-primary)`), so
 * one set of styles works in both modes. The values live in LIGHT / DARK below
 * and are written to the page by <ColorTokens /> (see main.tsx). MUI's own
 * palette gets the same values per scheme.
 */
const LIGHT = {
  primary: '#005AC1',
  onPrimary: '#FFFFFF',
  primaryContainer: '#D8E2FF',
  primaryContainerHover: '#C6D4FA',
  onPrimaryContainer: '#001A41',
  secondaryContainer: '#DCE2F9',
  onSecondaryContainer: '#151B2C',
  tertiaryContainer: '#FFD8E4',
  onTertiaryContainer: '#31111D',
  error: '#BA1A1A',
  onError: '#FFFFFF',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#410002',
  warning: '#8B5000',
  warningContainer: '#FFDDB8',
  onWarningContainer: '#2A1800',
  success: '#146C2E',
  onSuccess: '#FFFFFF',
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
  shadow: 'rgba(0, 0, 0, 0.08)',
};

type Tokens = typeof LIGHT;

const DARK: Tokens = {
  primary: '#ADC6FF',
  onPrimary: '#002E69',
  primaryContainer: '#004494',
  primaryContainerHover: '#0A4FA6',
  onPrimaryContainer: '#D8E2FF',
  secondaryContainer: '#3E4759',
  onSecondaryContainer: '#DCE2F9',
  tertiaryContainer: '#633B48',
  onTertiaryContainer: '#FFD8E4',
  error: '#FFB4AB',
  onError: '#690005',
  errorContainer: '#93000A',
  onErrorContainer: '#FFDAD6',
  warning: '#FFB870',
  warningContainer: '#6A3C00',
  onWarningContainer: '#FFDDB8',
  success: '#7DDB86',
  onSuccess: '#003914',
  successContainer: '#005321',
  onSuccessContainer: '#C2EFC6',
  surface: '#111318',
  // Cards sit on this; slightly lighter than the page so they read as raised.
  surfaceContainerLowest: '#1A1C21',
  surfaceContainerLow: '#202328',
  surfaceContainer: '#1D2024',
  surfaceContainerHigh: '#282A2F',
  surfaceContainerHighest: '#33353A',
  onSurface: '#E2E2E9',
  onSurfaceVariant: '#C4C6D0',
  outline: '#8E9099',
  outlineVariant: '#44474F',
  shadow: 'rgba(0, 0, 0, 0.4)',
};

const cssName = (k: string) => `--m3-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

/** Token name → `var(--m3-…)`. */
export const m3 = Object.fromEntries(Object.keys(LIGHT).map((k) => [k, `var(${cssName(k)})`])) as Record<keyof Tokens, string>;

const declarations = (t: Tokens) => Object.fromEntries(Object.entries(t).map(([k, v]) => [cssName(k), v]));

/** Styles for <GlobalStyles>: light values on :root, dark values when MUI puts `.dark` on <html>. */
export const colorTokenStyles = {
  ':root': declarations(LIGHT),
  ':root.dark': declarations(DARK),
};

export type Tone = 'progress' | 'wait' | 'success' | 'danger' | 'neutral';

export const toneColors: Record<Tone, { bg: string; fg: string }> = {
  progress: { bg: m3.primaryContainer, fg: m3.onPrimaryContainer },
  wait: { bg: m3.warningContainer, fg: m3.onWarningContainer },
  success: { bg: m3.successContainer, fg: m3.onSuccessContainer },
  danger: { bg: m3.errorContainer, fg: m3.onErrorContainer },
  neutral: { bg: m3.surfaceContainerHighest, fg: m3.onSurface },
};

const palette = (t: Tokens) => ({
  primary: { main: t.primary, contrastText: t.onPrimary },
  secondary: { main: t.onSurfaceVariant },
  error: { main: t.error, contrastText: t.onError },
  warning: { main: t.warning },
  success: { main: t.success, contrastText: t.onSuccess },
  background: { default: t.surface, paper: t.surfaceContainerLowest },
  text: { primary: t.onSurface, secondary: t.onSurfaceVariant },
  divider: t.outlineVariant,
});

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: 'class' },
  colorSchemes: {
    light: { palette: palette(LIGHT) },
    dark: { palette: palette(DARK) },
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
    MuiPaper: {
      // No white elevation overlay in dark mode; M3 uses surface tones instead.
      styleOverrides: { root: { backgroundImage: 'none' } },
    },
    MuiChip: {
      styleOverrides: { root: { borderRadius: 8, fontWeight: 500 } },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { borderRadius: 4, backgroundColor: m3.surfaceContainerLowest },
        notchedOutline: { borderColor: m3.outline },
      },
    },
    MuiTextField: { defaultProps: { variant: 'outlined', fullWidth: true } },
    MuiFab: {
      styleOverrides: { root: { borderRadius: 16, textTransform: 'none' } },
    },
  },
});
