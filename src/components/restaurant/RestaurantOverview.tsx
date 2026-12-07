import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import AttachMoneyRoundedIcon from "@mui/icons-material/AttachMoneyRounded";
import AutorenewRoundedIcon from "@mui/icons-material/AutorenewRounded";
import CheckCircleOutlineRoundedIcon from "@mui/icons-material/CheckCircleOutlineRounded";
import KitchenOutlinedIcon from "@mui/icons-material/KitchenOutlined";
import PointOfSaleOutlinedIcon from "@mui/icons-material/PointOfSaleOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import RestaurantMenuRoundedIcon from "@mui/icons-material/RestaurantMenuRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";

type DailySale = { sales_date: string; completed_orders: number; net_sales: number };
type TopProduct = { name: string; quantity: number; orders: number };
type RecentOrder = {
  id: string;
  order_number: string;
  customer_name: string | null;
  service_type: string;
  table_name: string | null;
  total_amount: number;
  order_status: string;
  created_at: string;
};

type OverviewData = {
  salesToday: number;
  salesYesterday: number;
  ordersToday: number;
  ordersYesterday: number;
  activeOrders: number;
  week: { day: string; date: string; sales: number }[];
  recentOrders: RecentOrder[];
  topProducts: TopProduct[];
};

const initialData: OverviewData = {
  salesToday: 0,
  salesYesterday: 0,
  ordersToday: 0,
  ordersYesterday: 0,
  activeOrders: 0,
  week: [],
  recentOrders: [],
  topProducts: [],
};

const money = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);

const dateKey = (date: Date, timezone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const localDay = (key: string, timezone: string) =>
  new Intl.DateTimeFormat("id-ID", {
    timeZone: timezone,
    weekday: "short",
  }).format(new Date(key + "T12:00:00Z"));

const orderLabel = (status: string) =>
  ({
    pending: "Baru",
    confirmed: "Siap dimasak",
    preparing: "Sedang disiapkan",
    ready: "Siap disajikan",
    completed: "Selesai",
    cancelled: "Dibatalkan",
  })[status] ?? "Diproses";

const statusTone = (status: string) => {
  if (status === "completed") return { bg: "#eaf5ef", color: "#28744f" };
  if (status === "cancelled") return { bg: "#fff0ef", color: "#ad3c32" };
  if (status === "ready") return { bg: "#fff5d8", color: "#82630e" };
  if (status === "preparing") return { bg: "#eaf3f8", color: "#376b86" };
  return { bg: "#f8edf0", color: "#955765" };
};

const RestaurantOverview = ({ restaurantId }: { restaurantId: string }) => {
  const navigate = useNavigate();
  const { restaurantSlug } = useParams();
  const [data, setData] = useState(initialData);
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!restaurantId) {
      setLoading(false);
      return;
    }
    setRefreshing(true);
    try {
      const { data: settings } = await supabase
        .from("restaurant_settings")
        .select("timezone")
        .eq("restaurant_id", restaurantId)
        .maybeSingle();
      const zone = settings?.timezone || "Asia/Jakarta";
      setTimezone(zone);

      const today = dateKey(new Date(), zone);
      const todayDate = new Date(today + "T12:00:00Z");
      const dayKeys = Array.from({ length: 7 }, (_, index) => {
        const day = new Date(todayDate);
        day.setUTCDate(day.getUTCDate() - (6 - index));
        return day.toISOString().slice(0, 10);
      });
      const yesterday = dayKeys[dayKeys.length - 2];
      const insightStart = new Date(todayDate);
      insightStart.setUTCDate(insightStart.getUTCDate() - 29);
      const insightStartKey = insightStart.toISOString().slice(0, 10);

      const [salesResult, activeResult, recentResult, periodOrdersResult, periodItemsResult] = await Promise.all([
        supabase
          .from("v_daily_sales")
          .select("sales_date, completed_orders, net_sales")
          .eq("restaurant_id", restaurantId)
          .gte("sales_date", insightStartKey)
          .lte("sales_date", today),
        supabase
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("restaurant_id", restaurantId)
          .in("order_status", ["pending", "confirmed", "preparing", "ready"]),
        supabase
          .from("orders")
          .select("id, order_number, customer_name, service_type, table_name, total_amount, order_status, created_at")
          .eq("restaurant_id", restaurantId)
          .order("created_at", { ascending: false })
          .limit(6),
        supabase.from("orders").select("id,order_status").eq("restaurant_id",restaurantId).gte("created_at",insightStartKey+"T00:00:00.000Z").neq("order_status","cancelled"),
        supabase.from("order_items").select("order_id,menu_item_name,quantity").eq("restaurant_id",restaurantId).gte("created_at",insightStartKey+"T00:00:00.000Z"),
      ]);

      if (salesResult.error || activeResult.error || recentResult.error) {
        setError(
          salesResult.error?.message ??
            activeResult.error?.message ??
            recentResult.error?.message ??
            "Ringkasan belum dapat dimuat.",
        );
        return;
      }

      const sales = (salesResult.data ?? []) as DailySale[];
      const todayRow = sales.find((row) => row.sales_date === today);
      const yesterdayRow = sales.find((row) => row.sales_date === yesterday);
      const recent = (recentResult.data ?? []) as RecentOrder[];
      const paidByOrder = new Map<string, number>();

      if (recent.length) {
        const paymentsResult = await supabase
          .from("order_payments")
          .select("order_id, amount")
          .eq("restaurant_id", restaurantId)
          .eq("payment_status", "completed")
          .in("order_id", recent.map((order) => order.id));
        if (!paymentsResult.error) {
          (paymentsResult.data ?? []).forEach((payment) => {
            paidByOrder.set(
              payment.order_id,
              (paidByOrder.get(payment.order_id) ?? 0) + Number(payment.amount),
            );
          });
        }
      }

      const completedOrderIds=new Set((periodOrdersResult.data??[]).filter((order:any)=>order.order_status==="completed").map((order:any)=>order.id));
      const productMap=new Map<string,{quantity:number;orders:Set<string>}>();
      (periodItemsResult.data??[]).forEach((line:any)=>{if(!completedOrderIds.has(line.order_id))return;const key=line.menu_item_name;const value=productMap.get(key)??{quantity:0,orders:new Set<string>()};value.quantity+=Number(line.quantity);value.orders.add(line.order_id);productMap.set(key,value)});
      const topProducts=[...productMap.entries()].map(([name,value])=>({name,quantity:value.quantity,orders:value.orders.size})).sort((a,b)=>b.quantity-a.quantity).slice(0,5);
      const salesByDate = new Map(sales.map((row) => [row.sales_date, row]));
      const week = dayKeys.map((key) => ({
        date: key,
        day: localDay(key, zone),
        sales: Number(salesByDate.get(key)?.net_sales ?? 0),
      }));
      setData({
        salesToday: Number(todayRow?.net_sales ?? 0),
        salesYesterday: Number(yesterdayRow?.net_sales ?? 0),
        ordersToday: Number(todayRow?.completed_orders ?? 0),
        ordersYesterday: Number(yesterdayRow?.completed_orders ?? 0),
        activeOrders: activeResult.count ?? 0,
        week,
        topProducts,
        recentOrders: recent.map((order) =>
          Number(paidByOrder.get(order.id) ?? 0) >= Number(order.total_amount) &&
          order.order_status !== "cancelled"
            ? { ...order, order_status: "completed" }
            : order,
        ),
      });
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Ringkasan belum dapat dimuat.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    const channel = restaurantId
      ? supabase
          .channel("overview-" + restaurantId)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "orders", filter: "restaurant_id=eq." + restaurantId },
            () => void refresh(),
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "order_payments", filter: "restaurant_id=eq." + restaurantId },
            () => void refresh(),
          )
          .subscribe()
      : null;
    return () => {
      window.clearInterval(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [restaurantId, refresh]);

  const numberFormat = useMemo(
    () => new Intl.NumberFormat("id-ID"),
    [],
  );
  const salesChange = data.salesToday - data.salesYesterday;
  const salesChangePercent =
    data.salesYesterday > 0
      ? Math.round((salesChange / data.salesYesterday) * 100)
      : null;
  const weekMax = Math.max(...data.week.map((item) => item.sales), 1);
  const dateLabel = new Intl.DateTimeFormat("id-ID", {
    timeZone: timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const goTo = (section: string) =>
    navigate(restaurantSlug
      ? "/restaurant/" + restaurantSlug + (section ? "/" + section : "")
      : "/restaurants/" + restaurantId + (section ? "/" + section : ""));

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
      <Card
        elevation={0}
        sx={{
          overflow: "hidden",
          border: "1px solid #eadfd3",
          borderRadius: 4,
          background:
            "radial-gradient(circle at 88% 8%, rgba(240,179,111,.24), transparent 27%), linear-gradient(115deg, #fffdf9 0%, #fff7ed 100%)",
        }}
      >
        <CardContent
          sx={{
            p: { xs: 2.25, sm: 3, lg: 3.5 },
            "&:last-child": { pb: { xs: 2.25, sm: 3, lg: 3.5 } },
          }}
        >
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={2}
            sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}
          >
            <Box>
              <Chip
                size="small"
                icon={<RestaurantMenuRoundedIcon />}
                label="RINGKASAN OPERASIONAL"
                sx={{
                  mb: 1.15,
                  bgcolor: "#faead9",
                  color: "#914509",
                  fontWeight: 850,
                  "& .MuiChip-icon": { color: "#a64b0b" },
                }}
              />
              <Typography
                variant="h4"
                sx={{
                  fontWeight: 900,
                  letterSpacing: "-.035em",
                  color: "#202b38",
                  fontSize: { xs: "1.65rem", md: "2.1rem" },
                }}
              >
                Kondisi restoran hari ini
              </Typography>
              <Typography sx={{ mt: 0.55, color: "#685f55" }}>
                {dateLabel} · Pantau penjualan dan aktivitas tim dalam satu tempat.
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Chip
                icon={<AutorenewRoundedIcon />}
                label={refreshing ? "Memperbarui" : "Otomatis diperbarui"}
                sx={{
                  bgcolor: "#eef7f1",
                  color: "#28744f",
                  fontWeight: 750,
                  "& .MuiChip-icon": { color: "#28744f" },
                }}
              />
              <IconButton
                aria-label="Perbarui ringkasan"
                onClick={() => void refresh()}
                disabled={refreshing}
                sx={{
                  width: 42,
                  height: 42,
                  bgcolor: "#fff",
                  border: "1px solid #eadfd3",
                  "&:hover": { bgcolor: "#fff8ef" },
                }}
              >
                {refreshing ? (
                  <CircularProgress size={19} />
                ) : (
                  <AutorenewRoundedIcon fontSize="small" />
                )}
              </IconButton>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {error && <Alert severity="warning">{error}</Alert>}

      <Box
        component="section"
        aria-label="Indikator utama hari ini"
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            xl: "repeat(4, minmax(0, 1fr))",
          },
          gap: 1.5,
        }}
      >
        {[
          {
            label: "Penjualan hari ini",
            value: money(data.salesToday),
            icon: <AttachMoneyRoundedIcon />,
            color: "#a64b0b",
            tint: "#faead9",
            helper:
              salesChangePercent === null
                ? "Belum ada transaksi kemarin untuk dibandingkan"
                : salesChange >= 0
                  ? "Naik " + Math.abs(salesChangePercent) + "% dari kemarin"
                  : "Turun " + Math.abs(salesChangePercent) + "% dari kemarin",
            helperColor: salesChange >= 0 ? "#28744f" : "#a83f45",
          },
          {
            label: "Transaksi selesai",
            value: numberFormat.format(data.ordersToday),
            icon: <CheckCircleOutlineRoundedIcon />,
            color: "#28744f",
            tint: "#eaf5ef",
            helper:
              numberFormat.format(data.ordersToday - data.ordersYesterday) +
              " dibanding kemarin",
            helperColor: "#675f55",
          },
          {
            label: "Pesanan aktif",
            value: numberFormat.format(data.activeOrders),
            icon: <KitchenOutlinedIcon />,
            color: "#8b6710",
            tint: "#fff4d6",
            helper: "Sedang berjalan di operasional",
            helperColor: "#675f55",
          },
          {
            label: "Rata-rata transaksi",
            value: money(
              data.ordersToday > 0 ? data.salesToday / data.ordersToday : 0,
            ),
            icon: <TrendingUpRoundedIcon />,
            color: "#3f6981",
            tint: "#eaf3f8",
            helper: "Nilai penjualan ÷ transaksi selesai",
            helperColor: "#675f55",
          },
        ].map((item) => (
          <Card
            key={item.label}
            elevation={0}
            sx={{
              minHeight: 154,
              border: "1px solid #ebe5dd",
              borderRadius: 3,
              bgcolor: "#fff",
              transition: "transform .18s ease, box-shadow .18s ease",
              "&:hover": {
                transform: "translateY(-2px)",
                boxShadow: "0 12px 28px rgba(38, 31, 24, .07)",
              },
            }}
          >
            <CardContent sx={{ p: 2.25, "&:last-child": { pb: 2.25 } }}>
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
                <Typography variant="body2" sx={{ color: "#625b53", fontWeight: 750 }}>
                  {item.label}
                </Typography>
                <Avatar
                  variant="rounded"
                  sx={{
                    width: 40,
                    height: 40,
                    bgcolor: item.tint,
                    color: item.color,
                    borderRadius: 2,
                  }}
                >
                  {item.icon}
                </Avatar>
              </Stack>
              <Typography
                sx={{
                  mt: 1.65,
                  color: "#202b38",
                  fontWeight: 900,
                  letterSpacing: "-.04em",
                  fontSize: { xs: "1.6rem", md: "1.85rem" },
                  lineHeight: 1.15,
                }}
              >
                {loading ? "—" : item.value}
              </Typography>
              <Typography
                variant="caption"
                sx={{ display: "block", mt: 0.85, color: item.helperColor, fontWeight: 700 }}
              >
                {loading ? "Mengambil data terbaru…" : item.helper}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Box>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.15fr) minmax(360px, .85fr)" },
          gap: 1.5,
          alignItems: "stretch",
        }}
      >
        <Card elevation={0} sx={{ border: "1px solid #ebe5dd", borderRadius: 3.5 }}>
          <CardContent sx={{ p: { xs: 2.25, md: 2.75 } }}>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1 }}
            >
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 850, color: "#202b38" }}>
                  Tren penjualan
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Ringkasan 7 hari terakhir
                </Typography>
              </Box>
              <Chip
                size="small"
                icon={<TrendingUpRoundedIcon />}
                label={money(data.salesToday)}
                sx={{ bgcolor: "#faead9", color: "#914509", fontWeight: 850 }}
              />
            </Stack>
            <Box
              role="img"
              aria-label="Grafik penjualan 7 hari terakhir"
              sx={{
                height: 190,
                mt: 2.5,
                display: "grid",
                gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
                alignItems: "end",
                gap: { xs: 1, sm: 2 },
                borderBottom: "1px solid #e8e1d9",
                background:
                  "repeating-linear-gradient(to bottom, transparent 0, transparent 46px, #f1ede8 47px, transparent 48px)",
              }}
            >
              {data.week.map((item, index) => {
                const height = Math.max(5, Math.round((item.sales / weekMax) * 145));
                const isToday = index === data.week.length - 1;
                return (
                  <Box
                    key={item.date}
                    title={item.day + " " + item.date + ": " + money(item.sales)}
                    sx={{
                      minWidth: 0,
                      height: "100%",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "flex-end",
                      alignItems: "center",
                      gap: 0.85,
                    }}
                  >
                    <Box
                      sx={{
                        width: "min(100%, 42px)",
                        minHeight: 5,
                        height: height,
                        borderRadius: "8px 8px 3px 3px",
                        bgcolor: isToday ? "#b45309" : "#edc49e",
                        transition: "height .35s ease",
                      }}
                    />
                    <Typography
                      variant="caption"
                      sx={{
                        mt: 0.5,
                        color: isToday ? "#8e4307" : "#796f65",
                        fontWeight: isToday ? 850 : 650,
                      }}
                    >
                      {item.day}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2.25 }}>
              Penjualan tercatat setelah pembayaran berhasil. Grafik diperbarui otomatis.
            </Typography>
          </CardContent>
        </Card>

        <Card elevation={0} sx={{ border: "1px solid #ebe5dd", borderRadius: 3.5 }}>
          <CardContent sx={{ p: { xs: 2.25, md: 2.75 } }}>
            <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}>
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 850, color: "#202b38" }}>
                  Pesanan terbaru
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Aktivitas transaksi terkini
                </Typography>
              </Box>
              <Button
                size="small"
                endIcon={<ArrowForwardRoundedIcon />}
                onClick={() => goTo("pesanan")}
                sx={{ minHeight: 40, fontWeight: 800, whiteSpace: "nowrap" }}
              >
                Semua
              </Button>
            </Stack>

            <Stack divider={<Divider flexItem />} sx={{ mt: 1.35 }}>
              {loading ? (
                <Stack direction="row" spacing={1.25} sx={{ alignItems: "center", py: 3 }}>
                  <CircularProgress size={20} />
                  <Typography variant="body2" color="text.secondary">Memuat transaksi…</Typography>
                </Stack>
              ) : data.recentOrders.length === 0 ? (
                <Box sx={{ py: 3, textAlign: "center" }}>
                  <ReceiptLongOutlinedIcon sx={{ color: "#a69b8e", fontSize: 30 }} />
                  <Typography sx={{ mt: 0.75, fontWeight: 800 }}>Belum ada pesanan</Typography>
                  <Typography variant="body2" color="text.secondary">
                    Pesanan baru akan muncul di sini.
                  </Typography>
                  <Button
                    variant="contained"
                    startIcon={<PointOfSaleOutlinedIcon />}
                    onClick={() => goTo("kasir")}
                    sx={{ mt: 1.75, minHeight: 44, bgcolor: "#b45309" }}
                  >
                    Buka kasir
                  </Button>
                </Box>
              ) : (
                data.recentOrders.map((order) => {
                  const tone = statusTone(order.order_status);
                  return (
                    <Box
                      key={order.id}
                      component="button"
                      onClick={() => goTo("pesanan")}
                      sx={{
                        width: "100%",
                        p: 1.2,
                        border: 0,
                        borderRadius: 2,
                        textAlign: "left",
                        bgcolor: "transparent",
                        cursor: "pointer",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 1.25,
                        "&:hover": { bgcolor: "#fbf7f1" },
                        "&:focus-visible": { outline: "3px solid #b45309", outlineOffset: 2 },
                      }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 850, color: "#26313d" }} noWrap>
                          {order.order_number}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" noWrap>
                          {order.customer_name || "Pelanggan"} · {order.service_type === "dine_in" ? "Dine In" + (order.table_name ? " · " + order.table_name : "") : "Takeaway"} ·{" "}
                          {new Intl.DateTimeFormat("id-ID", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(order.created_at))}
                        </Typography>
                      </Box>
                      <Stack sx={{ alignItems: "flex-end", flexShrink: 0 }} spacing={0.45}>
                        <Typography sx={{ fontWeight: 850, color: "#26313d", fontSize: 13 }}>
                          {money(Number(order.total_amount))}
                        </Typography>
                        <Chip
                          size="small"
                          label={orderLabel(order.order_status)}
                          sx={{
                            height: 22,
                            bgcolor: tone.bg,
                            color: tone.color,
                            fontWeight: 800,
                            "& .MuiChip-label": { px: 1 },
                          }}
                        />
                      </Stack>
                    </Box>
                  );
                })
              )}
            </Stack>
          </CardContent>
        </Card>
      </Box>

      <Card elevation={0} sx={{ border: "1px solid #ebe5dd", borderRadius: 3.5 }}><CardContent sx={{ p: { xs: 2.25, md: 2.75 } }}>
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1 }}><Box><Typography variant="h6" sx={{ fontWeight: 850, color: "#202b38" }}>Menu paling diminati</Typography><Typography variant="body2" color="text.secondary">Berdasarkan jumlah item pada transaksi selesai · 30 hari terakhir</Typography></Box><Button size="small" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("menu")} sx={{ minHeight: 40, fontWeight: 800 }}>Kelola menu</Button></Stack>
        {loading ? <Typography color="text.secondary" sx={{ mt: 2 }}>Menganalisis item terjual…</Typography> : data.topProducts.length === 0 ? <Alert severity="info" sx={{ mt: 2 }}>Belum ada transaksi selesai dalam 30 hari terakhir untuk dibandingkan.</Alert> : <Stack spacing={1.25} sx={{ mt: 2 }}>{data.topProducts.map((product, index) => { const maximum = data.topProducts[0]?.quantity ?? 1; return <Stack key={product.name} direction="row" spacing={1.3} sx={{ alignItems: "center" }}><Avatar sx={{ width: 34, height: 34, bgcolor: index === 0 ? "#faead9" : "#f5f2ee", color: index === 0 ? "#a64b0b" : "#756b61", fontSize: 14, fontWeight: 850 }}>{index + 1}</Avatar><Box sx={{ flex: 1, minWidth: 0 }}><Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}><Typography sx={{ fontWeight: 800 }} noWrap>{product.name}</Typography><Typography variant="body2" sx={{ fontWeight: 850, whiteSpace: "nowrap" }}>{numberFormat.format(product.quantity)} terjual</Typography></Stack><Box sx={{ mt: .75, height: 7, bgcolor: "#f1ede8", borderRadius: 99, overflow: "hidden" }}><Box sx={{ width: `${Math.max(5, product.quantity / maximum * 100)}%`, height: "100%", bgcolor: index === 0 ? "#b45309" : "#edc49e", borderRadius: 99 }} /></Box><Typography variant="caption" color="text.secondary">Muncul pada {numberFormat.format(product.orders)} transaksi</Typography></Box></Stack> })}</Stack>}
        <Alert severity="success" sx={{ mt: 2 }}>Gunakan tren ini sebagai sinyal awal untuk menguji stok dan promosi. Popularitas bukan ukuran laba; cek biaya bahan dan margin sebelum mengubah harga.</Alert>
      </CardContent></Card>

      <Box
        component="section"
        aria-label="Akses cepat"
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" },
          gap: 1.5,
        }}
      >
        {[
          {
            label: "Buka kasir",
            detail: "Catat pesanan dan pembayaran",
            path: "kasir",
            icon: <PointOfSaleOutlinedIcon />,
            color: "#a64b0b",
            tint: "#faead9",
          },
          {
            label: "Pantau pesanan",
            detail: "Lihat status dan riwayat transaksi",
            path: "pesanan",
            icon: <ReceiptLongOutlinedIcon />,
            color: "#347653",
            tint: "#eaf5ef",
          },
          {
            label: "Lihat dapur",
            detail: "Pantau antrean dan penyajian",
            path: "dapur",
            icon: <KitchenOutlinedIcon />,
            color: "#3f6981",
            tint: "#eaf3f8",
          },
        ].map((item) => (
          <Card
            key={item.label}
            component="button"
            elevation={0}
            onClick={() => goTo(item.path)}
            sx={{
              minHeight: 96,
              p: 1.8,
              border: "1px solid #ebe5dd",
              borderRadius: 3,
              bgcolor: "#fff",
              cursor: "pointer",
              textAlign: "left",
              display: "flex",
              alignItems: "center",
              gap: 1.5,
              transition: "transform .18s ease, box-shadow .18s ease, border-color .18s ease",
              "&:hover": {
                transform: "translateY(-2px)",
                borderColor: item.color,
                boxShadow: "0 10px 24px rgba(38, 31, 24, .07)",
              },
              "&:focus-visible": { outline: "3px solid #b45309", outlineOffset: 2 },
            }}
          >
            <Avatar
              variant="rounded"
              sx={{ width: 46, height: 46, borderRadius: 2.25, bgcolor: item.tint, color: item.color }}
            >
              {item.icon}
            </Avatar>
            <Box sx={{ flex: 1 }}>
              <Typography sx={{ fontWeight: 850, color: "#26313d" }}>{item.label}</Typography>
              <Typography variant="body2" color="text.secondary">{item.detail}</Typography>
            </Box>
            <ArrowForwardRoundedIcon sx={{ color: "#9b9187" }} />
          </Card>
        ))}
      </Box>
    </Box>
  );
};

export default RestaurantOverview;







