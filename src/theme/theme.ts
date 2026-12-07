import { createTheme } from '@mui/material/styles'

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#B45309', dark: '#92400E', light: '#D88945', contrastText: '#FFFFFF' },
    secondary: { main: '#596B4C' },
    background: { default: '#F7F8FA', paper: '#FFFFFF' },
    text: { primary: '#1F2937', secondary: '#64748B' },
    success: { main: '#15803D' },
    warning: { main: '#B54708' },
    error: { main: '#B42318' },
    divider: '#E8E3DD',
  },
  typography: {
    fontFamily: '"Inter", "Roboto", "Arial", sans-serif',
    h1: { fontWeight: 800, letterSpacing: '-0.04em' },
    h2: { fontWeight: 700, letterSpacing: '-0.03em' },
    h3: { fontWeight: 700, letterSpacing: '-0.02em' },
    h4: { fontWeight: 700 }, h5: { fontWeight: 600 }, h6: { fontWeight: 600 },
    button: { fontWeight: 650, textTransform: 'none' },
  },
  shape: { borderRadius: 12 },
  components: {
    MuiButton: { styleOverrides: { root: { borderRadius: 10, padding: '10px 20px', transition: 'transform 160ms ease, box-shadow 160ms ease, background-color 160ms ease', '&:active': { transform: 'scale(.98)' } } } },
    MuiCard: { styleOverrides: { root: { borderRadius: 16, boxShadow: '0 4px 24px rgba(56, 39, 25, 0.045)', border: '1px solid #E8E3DD', transition: 'box-shadow 180ms ease, transform 180ms ease, border-color 180ms ease' } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 20, animation: 'dialog-enter 180ms cubic-bezier(.2,.8,.2,1)' } } },
    MuiAppBar: { styleOverrides: { root: { boxShadow: 'none' } } },
  },
})

export default theme

