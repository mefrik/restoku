import { Box, Container, Typography } from "@mui/material";

import RestaurantRoundedIcon from "@mui/icons-material/RestaurantRounded";

const Footer = () => {
  return (
    <Box
      component="footer"
      sx={{
        bgcolor: "#0F172A",
        color: "white",
        pt: 7,
        pb: 3,
      }}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "flex",
            flexDirection: { xs: "column", md: "row" },
            justifyContent: "space-between",
            gap: 5,
            pb: 5,
          }}
        >
          {/* Brand */}
          <Box sx={{ maxWidth: 340 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
              <RestaurantRoundedIcon sx={{ color: "#60A5FA", fontSize: 30 }} />

              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                Restoku
              </Typography>
            </Box>

            <Typography
              variant="body2"
              sx={{ color: "#94A3B8", lineHeight: 1.8 }}
            >
              A smarter way to manage restaurant operations, empower your team,
              and grow your business.
            </Typography>
          </Box>

          {/* Product */}
          <Box>
            <Typography sx={{ mb: 2, fontWeight: 700 }}>Product</Typography>

            {["Features", "Solutions", "Dashboard"].map((item) => (
              <Typography
                key={item}
                variant="body2"
                sx={{ color: "#94A3B8", mb: 1.5 }}
              >
                {item}
              </Typography>
            ))}
          </Box>

          {/* Company */}
          <Box>
            <Typography sx={{ mb: 2, fontWeight: 700 }}>Company</Typography>

            {["About Us", "Contact", "Privacy Policy"].map((item) => (
              <Typography
                key={item}
                variant="body2"
                sx={{ color: "#94A3B8", mb: 1.5 }}
              >
                {item}
              </Typography>
            ))}
          </Box>
        </Box>

        <Box
          sx={{
            borderTop: "1px solid rgba(255,255,255,0.12)",
            pt: 3,
            textAlign: "center",
          }}
        >
          <Typography variant="caption" sx={{ color: "#94A3B8" }}>
            Â© {new Date().getFullYear()} Restoku. All rights reserved.
          </Typography>
        </Box>
      </Container>
    </Box>
  );
};

export default Footer;

