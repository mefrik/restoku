import { Box, Card, CardContent, Typography } from "@mui/material";

interface RestaurantModulePlaceholderProps {
  title: string;
  description: string;
}

const RestaurantModulePlaceholder = ({
  title,
  description,
}: RestaurantModulePlaceholderProps) => {
  return (
    <Box>
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>
        {title}
      </Typography>

      <Typography color="text.secondary" sx={{ mb: 3 }}>
        {description}
      </Typography>

      <Card elevation={1} sx={{ borderRadius: 3 }}>
        <CardContent sx={{ p: 3 }}>
          <Typography sx={{ fontWeight: 600 }}>Modul {title}</Typography>

          <Typography color="text.secondary" sx={{ mt: 1 }}>
            Modul ini sedang dalam tahap pengembangan.
          </Typography>
        </CardContent>
      </Card>
    </Box>
  );
};

export default RestaurantModulePlaceholder;

