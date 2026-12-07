
import {
  AppBar,
  Box,
  Button,
  Container,
  Toolbar,
  Typography,
} from '@mui/material'

import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded'

const Navbar = () => {
  return (
    <AppBar
      position="sticky"
      color="transparent"
      sx={{
        bgcolor: 'rgba(255,255,255,0.92)',
        backdropFilter: 'blur(16px)',
        borderBottom: '1px solid',
        borderColor: 'divider',
      }}
    >
      <Container maxWidth="lg">
        <Toolbar
          disableGutters
          sx={{
            minHeight: 76,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          {/* Logo */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box
              sx={{
                width: 38,
                height: 38,
                borderRadius: 2,
                bgcolor: 'primary.main',
                color: 'white',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <RestaurantRoundedIcon />
            </Box>

            <Typography
              variant="h6"
              sx={{ fontWeight: 800, letterSpacing: '-0.5px' }}
            >
              Restoku
            </Typography>
          </Box>

          <Box sx={{ flexGrow: 1 }} />

          {/* Navigation */}
          <Box
            sx={{
              display: { xs: 'none', md: 'flex' },
              alignItems: 'center',
              gap: 3,
            }}
          >
            {['Features', 'Solutions', 'About'].map((item) => (
              <Typography
                key={item}
                component="a"
                href={`#${item.toLowerCase()}`}
                sx={{
                  fontSize: 14,
                  fontWeight: 500,
                  color: 'text.secondary',
                  '&:hover': { color: 'primary.main' },
                }}
              >
                {item}
              </Typography>
            ))}
          </Box>

          {/* Actions */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              ml: { xs: 1, md: 3 },
            }}
          >
            <Button
              color="inherit"
              sx={{
                color: 'text.primary',
                display: { xs: 'none', sm: 'inline-flex' },
              }}
            >
              Login
            </Button>

            <Button variant="contained" disableElevation>
              Get Started
            </Button>
          </Box>
        </Toolbar>
      </Container>
    </AppBar>
  )
}

export default Navbar

