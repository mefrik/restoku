import { Box, Container, Paper, Typography } from "@mui/material";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
} from "@mui/material";

import DashboardRoundedIcon from "@mui/icons-material/DashboardRounded";
import StoreRoundedIcon from "@mui/icons-material/StoreRounded";
import ReceiptLongRoundedIcon from "@mui/icons-material/ReceiptLongRounded";
import BarChartRoundedIcon from "@mui/icons-material/BarChartRounded";
import GroupsRoundedIcon from "@mui/icons-material/GroupsRounded";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import ShoppingBagRoundedIcon from "@mui/icons-material/ShoppingBagRounded";
import StorefrontRoundedIcon from "@mui/icons-material/StorefrontRounded";
import PeopleAltRoundedIcon from "@mui/icons-material/PeopleAltRounded";

const menuItems = [
  { label: "Overview", icon: <DashboardRoundedIcon /> },
  { label: "Restaurants", icon: <StoreRoundedIcon /> },
  { label: "Orders", icon: <ReceiptLongRoundedIcon /> },
  { label: "Analytics", icon: <BarChartRoundedIcon /> },
  { label: "Staff", icon: <GroupsRoundedIcon /> },
  { label: "Settings", icon: <SettingsRoundedIcon /> },
];

const statistics = [
  {
    label: "Total Revenue",
    value: "Rp 128.5M",
    growth: "+12.8%",
    icon: <TrendingUpRoundedIcon />,
  },
  {
    label: "Total Orders",
    value: "2,845",
    growth: "+8.2%",
    icon: <ShoppingBagRoundedIcon />,
  },
  {
    label: "Active Restaurants",
    value: "8",
    growth: "+2 locations",
    icon: <StorefrontRoundedIcon />,
  },
  {
    label: "Total Staff",
    value: "64",
    growth: "+6 employees",
    icon: <PeopleAltRoundedIcon />,
  },
];

const revenueData = [
  { day: "Mon", revenue: 45 },
  { day: "Tue", revenue: 65 },
  { day: "Wed", revenue: 52 },
  { day: "Thu", revenue: 80 },
  { day: "Fri", revenue: 68 },
  { day: "Sat", revenue: 95 },
  { day: "Sun", revenue: 75 },
];

const recentOrders = [
  {
    id: "#ORD-1024",
    customer: "Andi Pratama",
    restaurant: "Restoku Jakarta",
    amount: "Rp 245.000",
    status: "Completed",
  },
  {
    id: "#ORD-1023",
    customer: "Siti Rahma",
    restaurant: "Restoku Bandung",
    amount: "Rp 185.000",
    status: "Preparing",
  },
  {
    id: "#ORD-1022",
    customer: "Budi Santoso",
    restaurant: "Restoku Jakarta",
    amount: "Rp 320.000",
    status: "Completed",
  },
  {
    id: "#ORD-1021",
    customer: "Dewi Anggraini",
    restaurant: "Restoku Surabaya",
    amount: "Rp 156.000",
    status: "Pending",
  },
];

const restaurants = [
  {
    name: "Restoku Jakarta",
    location: "Jakarta, Indonesia",
    revenue: "Rp 58.5M",
    orders: 1245,
    status: "Active",
  },
  {
    name: "Restoku Bandung",
    location: "Bandung, Indonesia",
    revenue: "Rp 42.8M",
    orders: 985,
    status: "Active",
  },
  {
    name: "Restoku Surabaya",
    location: "Surabaya, Indonesia",
    revenue: "Rp 27.2M",
    orders: 615,
    status: "Active",
  },
];

const DashboardSection = () => {
  return (
    <Box id="solutions" sx={{ py: { xs: 8, md: 12 } }}>
      <Container maxWidth="lg">
        <Box sx={{ textAlign: "center", maxWidth: 650, mx: "auto", mb: 6 }}>
          <Typography
            variant="overline"
            color="primary"
            sx={{ fontWeight: 700, letterSpacing: 1.5 }}
          >
            POWERFUL DASHBOARD
          </Typography>

          <Typography
            variant="h2"
            sx={{
              fontSize: { xs: "2rem", md: "2.8rem" },
              mt: 1,
              mb: 2,
            }}
          >
            Your Entire Business, One Dashboard
          </Typography>

          <Typography color="text.secondary" sx={{ lineHeight: 1.8 }}>
            Monitor your restaurant operations, track performance, and manage
            multiple locations from one centralized workspace.
          </Typography>
        </Box>

        {/* Dashboard Window */}
        <Paper
          elevation={0}
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "220px 1fr" },
            overflow: "hidden",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 3,
            boxShadow: "0 24px 80px rgba(15, 23, 42, 0.08)",
            minHeight: 620,
          }}
        >
          {/* Sidebar */}
          <Box
            sx={{
              bgcolor: "#0F172A",
              color: "white",
              p: 2.5,
            }}
          >
            <Typography variant="h6" sx={{ fontWeight: 800, mb: 4 }}>
              Restoku
            </Typography>

            <Typography
              variant="caption"
              sx={{ color: "#94A3B8", mb: 2, display: "block" }}
            >
              MAIN MENU
            </Typography>

            {menuItems.map((item, index) => (
              <Box
                key={item.label}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.5,
                  p: 1.5,
                  mb: 0.75,
                  borderRadius: 2,
                  bgcolor: index === 0 ? "#2563EB" : "transparent",
                  color: index === 0 ? "white" : "#CBD5E1",
                }}
              >
                {item.icon}
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {item.label}
                </Typography>
              </Box>
            ))}
          </Box>

          {/* Main Dashboard */}
          <Box sx={{ p: { xs: 2, md: 3 }, bgcolor: "#F8FAFC" }}>
            <Typography variant="h5" sx={{ fontWeight: 800 }}>
              Dashboard Overview
            </Typography>

            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              Welcome back! Here is your business performance.
            </Typography>

            {/* Statistics */}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2, 1fr)",
                  xl: "repeat(4, 1fr)",
                },
                gap: 2,
                mt: 3,
              }}
            >
              {statistics.map((item) => (
                <Paper
                  key={item.label}
                  elevation={0}
                  sx={{
                    p: 2,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 3,
                  }}
                >
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <Typography variant="body2" color="text.secondary">
                      {item.label}
                    </Typography>

                    <Box sx={{ color: "primary.main" }}>{item.icon}</Box>
                  </Box>

                  <Typography variant="h5" sx={{ fontWeight: 800, mt: 2 }}>
                    {item.value}
                  </Typography>

                  <Typography
                    variant="caption"
                    sx={{ color: "success.main", fontWeight: 600 }}
                  >
                    {item.growth}
                  </Typography>
                </Paper>
              ))}
            </Box>
            {/* Revenue Chart */}
            <Paper
              elevation={0}
              sx={{
                mt: 3,
                p: 2.5,
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 3,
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
                    Revenue Overview
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Weekly revenue performance
                  </Typography>
                </Box>

                <Typography
                  variant="body2"
                  color="primary"
                  sx={{ fontWeight: 700 }}
                >
                  This Week
                </Typography>
              </Box>

              <Box sx={{ width: "100%", overflow: "hidden" }}>
                <svg
                  viewBox="0 0 700 240"
                  width="100%"
                  role="img"
                  aria-label="Weekly revenue chart"
                >
                  {[40, 90, 140, 190].map((y) => (
                    <line
                      key={y}
                      x1="40"
                      y1={y}
                      x2="680"
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="5 5"
                    />
                  ))}

                  <path
                    d="M40 150 L146 110 L253 130 L360 75 L466 100 L573 40 L680 85 L680 190 L40 190 Z"
                    fill="rgba(37, 99, 235, 0.10)"
                  />

                  <polyline
                    points="40,150 146,110 253,130 360,75 466,100 573,40 680,85"
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {revenueData.map((item, index) => {
                    const x = 40 + index * (640 / 6);
                    const y = 190 - item.revenue * 1.5;

                    return (
                      <circle
                        key={item.day}
                        cx={x}
                        cy={y}
                        r="5"
                        fill="#2563EB"
                        stroke="white"
                        strokeWidth="2"
                      />
                    );
                  })}

                  {revenueData.map((item, index) => (
                    <text
                      key={item.day}
                      x={40 + index * (640 / 6)}
                      y="220"
                      fontSize="12"
                      fill="#64748B"
                      textAnchor="middle"
                    >
                      {item.day}
                    </text>
                  ))}
                </svg>

                {/* Recent Orders */}
                <Paper
                  elevation={0}
                  sx={{
                    mt: 3,
                    p: 2.5,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 3,
                  }}
                >
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      mb: 2,
                    }}
                  >
                    <Box>
                      <Typography variant="h6" sx={{ fontWeight: 700 }}>
                        Recent Orders
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Latest transactions across your restaurants
                      </Typography>
                    </Box>

                    <Typography
                      variant="body2"
                      color="primary"
                      sx={{ fontWeight: 700 }}
                    >
                      View All
                    </Typography>
                  </Box>

                  <TableContainer sx={{ overflowX: "auto" }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Order ID</TableCell>
                          <TableCell>Customer</TableCell>
                          <TableCell>Restaurant</TableCell>
                          <TableCell>Amount</TableCell>
                          <TableCell>Status</TableCell>
                        </TableRow>
                      </TableHead>

                      <TableBody>
                        {recentOrders.map((order) => (
                          <TableRow key={order.id} hover>
                            <TableCell sx={{ fontWeight: 700 }}>
                              {order.id}
                            </TableCell>

                            <TableCell>{order.customer}</TableCell>
                            <TableCell>{order.restaurant}</TableCell>

                            <TableCell sx={{ fontWeight: 600 }}>
                              {order.amount}
                            </TableCell>

                            <TableCell>
                              <Chip
                                label={order.status}
                                size="small"
                                color={
                                  order.status === "Completed"
                                    ? "success"
                                    : order.status === "Preparing"
                                      ? "info"
                                      : "warning"
                                }
                                variant="outlined"
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Paper>

                {/* Restaurant Overview */}
                <Paper
                  elevation={0}
                  sx={{
                    mt: 3,
                    p: 2.5,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 3,
                  }}
                >
                  <Box sx={{ mb: 3 }}>
                    <Typography variant="h6" sx={{ fontWeight: 700 }}>
                      Your Restaurants
                    </Typography>

                    <Typography variant="caption" color="text.secondary">
                      Manage and monitor all your restaurant locations
                    </Typography>
                  </Box>

                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: {
                        xs: "1fr",
                        sm: "repeat(2, 1fr)",
                        xl: "repeat(3, 1fr)",
                      },
                      gap: 2,
                    }}
                  >
                    {restaurants.map((restaurant) => (
                      <Box
                        key={restaurant.name}
                        sx={{
                          p: 2,
                          border: "1px solid",
                          borderColor: "divider",
                          borderRadius: 3,
                        }}
                      >
                        <Box
                          sx={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            mb: 2,
                          }}
                        >
                          <Box
                            sx={{
                              width: 42,
                              height: 42,
                              borderRadius: 2,
                              bgcolor: "rgba(37, 99, 235, 0.08)",
                              color: "primary.main",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <StorefrontRoundedIcon />
                          </Box>

                          <Chip
                            label={restaurant.status}
                            color="success"
                            size="small"
                            variant="outlined"
                          />
                        </Box>

                        <Typography
                          variant="subtitle1"
                          sx={{ fontWeight: 700 }}
                        >
                          {restaurant.name}
                        </Typography>

                        <Typography variant="caption" color="text.secondary">
                          {restaurant.location}
                        </Typography>

                        <Box
                          sx={{
                            mt: 2,
                            pt: 2,
                            borderTop: "1px solid",
                            borderColor: "divider",
                          }}
                        >
                          <Typography variant="caption" color="text.secondary">
                            Total Revenue
                          </Typography>

                          <Typography variant="h6" sx={{ fontWeight: 800 }}>
                            {restaurant.revenue}
                          </Typography>

                          <Typography variant="caption" color="text.secondary">
                            {restaurant.orders.toLocaleString("en-US")} orders
                          </Typography>
                        </Box>
                      </Box>
                    ))}
                  </Box>
                </Paper>
              </Box>
            </Paper>
          </Box>
        </Paper>
      </Container>
    </Box>
  );
};

export default DashboardSection;

