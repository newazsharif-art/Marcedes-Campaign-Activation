import { Box, Button, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router';
import { useSetPageTitle } from '../components/pageTitle';

export function NotFoundPage() {
  useSetPageTitle('Page not found');
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-start' }}>
      <Typography>This page doesn't exist.</Typography>
      <Button variant="contained" component={RouterLink} to="/">
        Go to the dashboard
      </Button>
    </Box>
  );
}
