import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import DoneIcon from '@mui/icons-material/Done';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import { Box, Button, Fab, IconButton, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { Link as RouterLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api, usingMock } from '../api';
import { CasesProvider, useCases } from '../api/hooks';
import { needsOwnerAction } from '../domain/case';
import { m3 } from '../theme';
import { PageTitleProvider, usePageTitle } from './pageTitle';
import { ThemeModeButton } from './ThemeModeButton';

function NavItem({ to, icon, label, badge, active }: { to: string; icon: ReactNode; label: string; badge?: ReactNode; active: boolean }) {
  return (
    <Box
      component={RouterLink}
      to={to}
      aria-current={active ? 'page' : undefined}
      sx={{
        height: 56,
        px: 2,
        borderRadius: 7,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        textDecoration: 'none',
        fontSize: 14,
        letterSpacing: 0.1,
        color: active ? m3.onPrimaryContainer : m3.onSurfaceVariant,
        bgcolor: active ? m3.primaryContainer : 'transparent',
        fontWeight: active ? 500 : 400,
        '&:hover': { bgcolor: active ? m3.primaryContainer : m3.surfaceContainerHighest },
      }}
    >
      {icon}
      <Box component="span" sx={{ flex: '1 1 auto' }}>
        {label}
      </Box>
      <Box component="span" sx={{ fontSize: 12, fontWeight: 500 }}>
        {badge}
      </Box>
    </Box>
  );
}

function Drawer() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { data: cases } = useCases();
  const toDo = cases?.filter((c) => needsOwnerAction(c.status)).length ?? 0;

  return (
    <Box
      component="nav"
      aria-label="Main"
      sx={{
        flex: '1 1 260px',
        minWidth: 0,
        bgcolor: m3.surfaceContainer,
        px: 1.5,
        py: 2,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.5,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, pt: 1, pb: 2.5 }}>
        <Box
          aria-hidden
          sx={{ width: 40, height: 40, borderRadius: 3, bgcolor: m3.primary, color: m3.onPrimary, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <DoneIcon />
        </Box>
        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
          <Typography sx={{ fontSize: 18, fontWeight: 500 }}>Campaign Activation</Typography>
          <Typography variant="caption" color="text.secondary">
            Opus workflow · demo
          </Typography>
        </Box>
      </Box>
      <Fab
        variant="extended"
        onClick={() => navigate('/submit')}
        sx={{ alignSelf: 'flex-start', mx: 0.5, mb: 2, bgcolor: m3.primaryContainer, color: m3.onPrimaryContainer, '&:hover': { bgcolor: m3.primaryContainerHover } }}
      >
        <AddIcon sx={{ mr: 1.5 }} />
        Submit a brief
      </Fab>
      <NavItem to="/" icon={<DashboardOutlinedIcon />} label="Dashboard" badge={toDo ? `${toDo} to do` : ''} active={pathname === '/'} />
      <NavItem
        to="/cases"
        icon={<FormatListBulletedIcon />}
        label="Cases"
        badge={cases?.length ?? ''}
        active={pathname.startsWith('/cases')}
      />
      <Box sx={{ mt: 'auto', px: 2, pt: 3, pb: 1, display: 'flex', flexDirection: 'column', gap: 0.75, borderTop: `1px solid ${m3.outlineVariant}` }}>
        <Typography variant="caption" sx={{ fontWeight: 500, letterSpacing: 0.5, color: 'text.secondary' }}>
          EXAMPLE DATA
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.5 }}>
          All cases, people and links in this demo are made up. The 140 Years case uses the sample brief.
          {usingMock ? ' Data is kept in this browser.' : ' Data is shared by everyone using this site.'}
        </Typography>
        {api.reset && (
          <Button
            size="small"
            variant="text"
            onClick={async () => {
              const message = usingMock
                ? 'Reset the demo data to the seed cases?'
                : 'Reset the demo data to the seed cases for everyone using this site?';
              if (!window.confirm(message)) return;
              try {
                await api.reset?.();
                navigate('/');
              } catch (e) {
                window.alert(`Couldn't reset: ${(e as Error).message}`);
              }
            }}
            sx={{ alignSelf: 'flex-start', minHeight: 32, px: 1, ml: -1 }}
          >
            Reset demo data
          </Button>
        )}
      </Box>
    </Box>
  );
}

function Header() {
  const { title, back } = usePageTitle();
  const navigate = useNavigate();
  return (
    <Box
      component="header"
      sx={{ minHeight: 64, px: { xs: 2, sm: 4 }, py: 1.5, display: 'flex', alignItems: 'center', gap: 2, borderBottom: `1px solid ${m3.surfaceContainerHighest}` }}
    >
      {back && (
        <IconButton aria-label={back.label} onClick={() => navigate(back.to)}>
          <ArrowBackIcon />
        </IconButton>
      )}
      <Typography variant="h1" sx={{ flex: '1 1 auto' }}>
        {title}
      </Typography>
      <ThemeModeButton />
    </Box>
  );
}

/**
 * Left navigation drawer + content. Uses flex-wrap so the drawer stacks on top
 * at phone width without a media query.
 */
export function AppLayout() {
  return (
    <CasesProvider>
    <PageTitleProvider>
      <Box sx={{ minHeight: '100vh', display: 'flex', flexWrap: 'wrap', bgcolor: m3.surface }}>
        <Drawer />
        <Box sx={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <Header />
          <Box
            component="main"
            sx={{ width: '100%', maxWidth: 1600, boxSizing: 'border-box', px: { xs: 2, sm: 4 }, pt: 3.5, pb: 9, display: 'flex', flexDirection: 'column', gap: 3.5 }}
          >
            <Outlet />
          </Box>
        </Box>
      </Box>
    </PageTitleProvider>
    </CasesProvider>
  );
}
