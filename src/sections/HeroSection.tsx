import { Box, Button, Chip, Container, Paper, Typography } from "@mui/material";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import RestaurantRoundedIcon from "@mui/icons-material/RestaurantRounded";

const HeroSection = () => {
  return (
    <Box
      sx={{
        bgcolor: "background.default",
        pt: { xs: 8, md: 12 },
        pb: { xs: 8, md: 14 },
        overflow: "hidden",
      }}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1fr 1.1fr" },
            alignItems: "center",
            gap: { xs: 6, md: 8 },
          }}
        >
          {/* Hero Content */}
          <Box>
            <Chip
              icon={<RestaurantRoundedIcon />}
              label="Restaurant Management Platform"
              color="primary"
              variant="outlined"
              sx={{
                mb: 3,
                fontWeight: 600,
                borderRadius: 2,
              }}
            />

            <Typography
              variant="h1"
              sx={{
                fontSize: { xs: "2.7rem", md: "3.8rem", lg: "4.2rem" },
                lineHeight: 1.12,
                mb: 3,
                color: "text.primary",
              }}
            >
              Run Your Restaurant.
              <Box
                component="span"
                sx={{ color: "primary.main", display: "block" }}
              >
                All in One Place.
              </Box>
            </Typography>

            <Typography
              color="text.secondary"
              sx={{
                fontSize: { xs: "1rem", md: "1.1rem" },
                lineHeight: 1.8,
                maxWidth: 500,
                mb: 4,
              }}
            >
              Manage orders, payments, staff, and multiple restaurant locations
              from one powerful platform. Simplify your operations and focus on
              growing your business.
            </Typography>

            <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap" }}>
              <Button
                variant="contained"
                size="large"
                endIcon={<ArrowForwardRoundedIcon />}
                disableElevation
                sx={{ py: 1.5, px: 3 }}
              >
                Get Started
              </Button>

              <Button
                variant="outlined"
                size="large"
                startIcon={<PlayArrowRoundedIcon />}
                sx={{ py: 1.5, px: 3 }}
              >
                Explore Features
              </Button>
            </Box>

            <Typography variant="body2" color="text.secondary" sx={{ mt: 3 }}>
              Built for modern restaurant businesses.
            </Typography>
          </Box>

          {/* Dashboard Preview */}
          <Paper
            elevation={0}
            sx={{
              p: { xs: 2, md: 3 },
              borderRadius: 4,
              position: "relative",
              border: "1px solid",
              borderColor: "divider",
              boxShadow: "0 24px 80px rgba(15, 23, 42, 0.08)",
              transform: { md: "perspective(1200px) rotateY(-5deg)" },
            }}
          >
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                mb: 3,
              }}
            >
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  Restaurant Overview
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Your business at a glance
                </Typography>
              </Box>

              <Chip
                label="Dashboard Preview"
                color="success"
                size="small"
                variant="outlined"
              />
            </Box>

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: "repeat(2, 1fr)",
                gap: 2,
              }}
            >
              {[
                { label: "Total Revenue", value: "Rp 8.5M", icon: "revenue" },
                { label: "Today's Orders", value: "128", icon: "orders" },
                {
                  label: "Active Restaurants",
                  value: "3",
                  icon: "restaurants",
                },
                { label: "Active Staff", value: "12", icon: "staff" },
              ].map((item) => (
                <Box
                  key={item.label}
                  sx={{
                    p: 2,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 3,
                    minWidth: 0,
                  }}
                >
                  <Typography variant="body2" color="text.secondary">
                    {item.label}
                  </Typography>

                  <Typography
                    variant="h5"
                    sx={{
                      mt: 1,
                      fontSize: { xs: "1.2rem", md: "1.5rem" },
                      fontWeight: 800,
                    }}
                  >
                    {item.value}
                  </Typography>
                </Box>
              ))}
            </Box>

            <Box
              sx={{
                mt: 2,
                p: 2,
                borderRadius: 3,
                bgcolor: "rgba(37, 99, 235, 0.06)",
                display: "flex",
                alignItems: "center",
                gap: 2,
              }}
            >
              <Box
                sx={{
                  width: 42,
                  height: 42,
                  borderRadius: 2,
                  bgcolor: "primary.main",
                  color: "white",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <TrendingUpRoundedIcon />
              </Box>

              <Box>
                <Typography sx={{ fontWeight: 700 }} variant="body2">
                  Multi-Restaurant Management
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Manage all your locations in one place.
                </Typography>
              </Box>
            </Box>
          </Paper>
        </Box>
      </Container>
    </Box>
  );
};

export default HeroSection;

