import { Box, Container, Typography } from "@mui/material";

import DashboardCustomizeRoundedIcon from "@mui/icons-material/DashboardCustomizeRounded";
import AdminPanelSettingsRoundedIcon from "@mui/icons-material/AdminPanelSettingsRounded";
import SyncAltRoundedIcon from "@mui/icons-material/SyncAltRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";

const benefits = [
  {
    icon: <DashboardCustomizeRoundedIcon />,
    title: "Centralized Management",
    description:
      "Manage orders, payments, employees, and business performance from one centralized dashboard.",
  },
  {
    icon: <AdminPanelSettingsRoundedIcon />,
    title: "Role-Based Access",
    description:
      "Give every team member the right access based on their responsibilities and restaurant assignment.",
  },
  {
    icon: <SyncAltRoundedIcon />,
    title: "Connected Operations",
    description:
      "Connect cashier, waiter, and kitchen workflows through one integrated order management system.",
  },
  {
    icon: <TrendingUpRoundedIcon />,
    title: "Built to Scale",
    description:
      "Start with one restaurant and expand to multiple locations without changing your management platform.",
  },
];

const WhyChooseSection = () => {
  return (
    <Box
      id="about"
      sx={{
        py: { xs: 8, md: 12 },
        bgcolor: "background.default",
      }}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "0.9fr 1.1fr" },
            gap: { xs: 5, md: 8 },
            alignItems: "center",
          }}
        >
          {/* Section Heading */}
          <Box>
            <Typography
              variant="overline"
              color="primary"
              sx={{ fontWeight: 700, letterSpacing: 1.5 }}
            >
              WHY RESTOKU
            </Typography>

            <Typography
              variant="h2"
              sx={{
                fontSize: { xs: "2rem", md: "2.8rem" },
                mt: 1,
                mb: 3,
              }}
            >
              More Control.
              <Box
                component="span"
                sx={{ color: "primary.main", display: "block" }}
              >
                Less Complexity.
              </Box>
            </Typography>

            <Typography color="text.secondary" sx={{ lineHeight: 1.9 }}>
              Running a restaurant involves many moving parts. Restoku brings
              your daily operations together in one platform, helping your team
              work efficiently while giving you better visibility over your
              business.
            </Typography>
          </Box>

          {/* Benefits */}
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)" },
              gap: 3,
            }}
          >
            {benefits.map((benefit) => (
              <Box
                key={benefit.title}
                sx={{
                  p: 3,
                  bgcolor: "white",
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 3,
                  transition: "all 0.25s ease",
                  "&:hover": {
                    transform: "translateY(-4px)",
                    boxShadow: "0 12px 30px rgba(15, 23, 42, 0.06)",
                  },
                }}
              >
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: 2,
                    bgcolor: "rgba(37, 99, 235, 0.08)",
                    color: "primary.main",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    mb: 2.5,
                    "& svg": { fontSize: 26 },
                  }}
                >
                  {benefit.icon}
                </Box>

                <Typography variant="h6" sx={{ fontWeight: 700, mb: 1.5 }}>
                  {benefit.title}
                </Typography>

                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ lineHeight: 1.8 }}
                >
                  {benefit.description}
                </Typography>
              </Box>
            ))}
          </Box>
        </Box>
      </Container>
    </Box>
  );
};

export default WhyChooseSection;

