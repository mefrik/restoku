import { Box, Card, CardContent, Container, Typography } from "@mui/material";

import PointOfSaleRoundedIcon from "@mui/icons-material/PointOfSaleRounded";
import QrCode2RoundedIcon from "@mui/icons-material/QrCode2Rounded";
import KitchenRoundedIcon from "@mui/icons-material/KitchenRounded";
import Inventory2RoundedIcon from "@mui/icons-material/Inventory2Rounded";
import GroupsRoundedIcon from "@mui/icons-material/GroupsRounded";
import StoreRoundedIcon from "@mui/icons-material/StoreRounded";

const features = [
  {
    icon: <PointOfSaleRoundedIcon />,
    title: "Smart POS",
    description:
      "Manage sales, payments, and transactions through an intuitive point-of-sale system.",
  },
  {
    icon: <QrCode2RoundedIcon />,
    title: "QR Ordering",
    description:
      "Let customers browse your menu and place orders directly from their smartphones.",
  },
  {
    icon: <KitchenRoundedIcon />,
    title: "Kitchen Display",
    description:
      "Connect front-of-house operations with your kitchen through centralized order management.",
  },
  {
    icon: <Inventory2RoundedIcon />,
    title: "Inventory Management",
    description:
      "Monitor ingredients, stock movements, and inventory levels across your restaurant.",
  },
  {
    icon: <GroupsRoundedIcon />,
    title: "Staff Management",
    description:
      "Manage employees, restaurant assignments, and role-based access permissions.",
  },
  {
    icon: <StoreRoundedIcon />,
    title: "Multi-Restaurant",
    description:
      "Control multiple restaurant locations from a single owner account and dashboard.",
  },
];

const FeaturesSection = () => {
  return (
    <Box id="features" sx={{ py: { xs: 8, md: 12 }, bgcolor: "white" }}>
      <Container maxWidth="lg">
        <Box sx={{ textAlign: "center", maxWidth: 650, mx: "auto", mb: 7 }}>
          <Typography
            variant="overline"
            color="primary"
            sx={{ fontWeight: 700, LetterSpacing: 1.5, mb: 1 }}
          >
            POWERFUL FEATURES
          </Typography>

          <Typography
            variant="h2"
            sx={{
              fontSize: { xs: "2rem", md: "2.8rem" },
              mt: 1,
              mb: 2,
            }}
          >
            Everything Your Restaurant Needs
          </Typography>

          <Typography color="text.secondary" sx={{ lineHeight: 1.8 }}>
            One integrated platform to simplify daily operations, improve
            efficiency, and help your restaurant business grow.
          </Typography>
        </Box>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              sm: "repeat(2, 1fr)",
              md: "repeat(3, 1fr)",
            },
            gap: 3,
          }}
        >
          {features.map((feature) => (
            <Card
              key={feature.title}
              elevation={0}
              sx={{
                height: "100%",
                transition: "all 0.25s ease",
                "&:hover": {
                  transform: "translateY(-5px)",
                  boxShadow: "0 16px 35px rgba(15, 23, 42, 0.08)",
                  borderColor: "primary.light",
                },
              }}
            >
              <CardContent sx={{ p: 3 }}>
                <Box
                  sx={{
                    width: 52,
                    height: 52,
                    borderRadius: 3,
                    bgcolor: "rgba(37, 99, 235, 0.08)",
                    color: "primary.main",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    mb: 3,
                    "& svg": { fontSize: 28 },
                  }}
                >
                  {feature.icon}
                </Box>

                <Typography
                  variant="h6"
                  sx={{
                    fontWeight: 700,
                    mb: 1.5,
                  }}
                >
                  {feature.title}
                </Typography>

                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    lineHeight: 1.8,
                  }}
                >
                  {feature.description}
                </Typography>
              </CardContent>
            </Card>
          ))}
        </Box>
      </Container>
    </Box>
  );
};

export default FeaturesSection;

