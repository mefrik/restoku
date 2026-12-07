import { Box, Button, Container, Typography } from "@mui/material";

import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";

const CTASection = () => {
  return (
    <Box sx={{ py: { xs: 8, md: 10 }, bgcolor: "white" }}>
      <Container maxWidth="lg">
        <Box
          sx={{
            bgcolor: "primary.main",
            borderRadius: 5,
            px: { xs: 3, md: 8 },
            py: { xs: 6, md: 8 },
            textAlign: "center",
            color: "white",
          }}
        >
          <Typography
            variant="h2"
            sx={{
              fontSize: { xs: "2rem", md: "3rem" },
              fontWeight: 800,
              mb: 2,
            }}
          >
            Ready to Simplify Your Restaurant Operations?
          </Typography>

          <Typography
            sx={{
              color: "rgba(255,255,255,0.85)",
              maxWidth: 620,
              mx: "auto",
              lineHeight: 1.8,
              mb: 4,
            }}
          >
            Bring your restaurant operations together with one powerful
            platform. Start building a smarter way to manage your business.
          </Typography>

          <Button
            variant="contained"
            color="inherit"
            size="large"
            endIcon={<ArrowForwardRoundedIcon />}
            sx={{
              bgcolor: "white",
              color: "primary.main",
              px: 4,
              py: 1.5,
              "&:hover": {
                bgcolor: "#EFF6FF",
              },
            }}
          >
            Get Started
          </Button>
        </Box>
      </Container>
    </Box>
  );
};

export default CTASection;

