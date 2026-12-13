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
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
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
import ShoppingBagOutlinedIcon from "@mui/icons-material/ShoppingBagOutlined";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import FeedbackSnackbar from "../common/FeedbackSnackbar";

type DailySale = { date: string; orders: number; sales: number };
type TopProduct = { name: string; sku: string | null; quantity: number; orders: number; sales: number; costed_sales: number; gross_profit: number; cost_coverage: number };
type StockAlert = { name: string; quantity: number; minimum: number; days_on_hand: number | null; suggested_reorder: number; estimated_reorder_cost: number };
type RecentOrder = {
  id: string;
  order_number: string;
  service_order_number: string;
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
  week: { day: string; date: string; sales: number; orders: number }[];
  recentOrders: RecentOrder[];
  topProducts: TopProduct[];
  period: { sales: number; orders: number; taxes: number; discounts: number; serviceCharges: number; collected: number; refunds: number };
  previous: { sales: number; orders: number; avg_ticket: number };
  profit: { sales: number; costed_sales: number; gross_profit: number; cost_coverage: number };
  operations: { activeOver30: number; avgCompletion: number; avgPrep: number; peakHour: number | null };
  activeByStatus: Record<string, number>;
  serviceMix: { dineIn: number; takeaway: number };
  dailyOrderMix: { dineIn: number; takeaway: number; cancelled: number };
  lowStock: StockAlert[];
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
  period: { sales: 0, orders: 0, taxes: 0, discounts: 0, serviceCharges: 0, collected: 0, refunds: 0 },
  previous: { sales: 0, orders: 0, avg_ticket: 0 },
  profit: { sales: 0, costed_sales: 0, gross_profit: 0, cost_coverage: 0 },
  operations: { activeOver30: 0, avgCompletion: 0, avgPrep: 0, peakHour: null },
  activeByStatus: {},
  serviceMix: { dineIn: 0, takeaway: 0 },
  dailyOrderMix: { dineIn: 0, takeaway: 0, cancelled: 0 },
  lowStock: [],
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

const RestaurantOverview = ({ restaurantId, canViewInventory, canViewOrders, canViewMenu, canOpenCashier, canViewKitchen, operationalMode }: { restaurantId: string; canViewInventory: boolean; canViewOrders: boolean; canViewMenu: boolean; canOpenCashier: boolean; canViewKitchen: boolean; operationalMode: "modern" | "conventional" }) => {
  const navigate = useNavigate();
  const { restaurantSlug } = useParams();
  const [data, setData] = useState(initialData);
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [dashboardTab, setDashboardTab] = useState("overview");
  const [periodDays, setPeriodDays] = useState(30);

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
      const startDate = new Date(todayDate);
      startDate.setUTCDate(startDate.getUTCDate() - (periodDays - 1));
      const previousEndDate = new Date(startDate);
      previousEndDate.setUTCDate(previousEndDate.getUTCDate() - 1);
      const previousStartDate = new Date(previousEndDate);
      previousStartDate.setUTCDate(previousStartDate.getUTCDate() - (periodDays - 1));
      const from = startDate.toISOString().slice(0, 10);
      const previousTo = previousEndDate.toISOString().slice(0, 10);
      const [reportResult, recentResult, dailyOrderResult] = await Promise.all([
        supabase.rpc("get_restaurant_overview_metrics", {
          p_restaurant_id: restaurantId,
          p_from: from,
          p_to: today,
          p_previous_from: previousStartDate.toISOString().slice(0, 10),
          p_previous_to: previousTo,
          p_include_stock: canViewInventory,
        }),
        canViewOrders
          ? supabase.from("orders").select("id, order_number, service_order_number, customer_name, service_type, table_name, total_amount, order_status, created_at").eq("restaurant_id", restaurantId).order("created_at", { ascending: false }).limit(6)
          : Promise.resolve({ data: [], error: null }),
        supabase.rpc("get_restaurant_daily_order_mix", {
          p_restaurant_id: restaurantId,
          p_business_date: today,
        }),
      ]);
      if (reportResult.error) throw reportResult.error;
      if (recentResult.error) throw recentResult.error;
      if (dailyOrderResult.error) throw dailyOrderResult.error;

      const report = reportResult.data as any;
      const current = report.current ?? {};
      const previous = report.previous ?? {};
      const operations = report.operations ?? {};
      const daily = (report.daily ?? []) as DailySale[];
      const todayRow = daily.find((row) => row.date === today);
      const yesterdayDate = new Date(todayDate);
      yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
      const yesterday = yesterdayDate.toISOString().slice(0, 10);
      const yesterdayRow = daily.find((row) => row.date === yesterday);
      const dayCount = periodDays === 90 ? 13 : periodDays;
      const chartStart = new Date(todayDate);
      chartStart.setUTCDate(chartStart.getUTCDate() - (periodDays - 1));
      const dailyMap = new Map(daily.map((row) => [row.date, row]));
      const chart = Array.from({ length: dayCount }, (_, index) => {
        const date = new Date(chartStart);
        date.setUTCDate(date.getUTCDate() + index * (periodDays === 90 ? 7 : 1));
        const key = date.toISOString().slice(0, 10);
        if (periodDays === 90) {
          const end = new Date(date);
          end.setUTCDate(end.getUTCDate() + 6);
          const weekRows = daily.filter((row) => row.date >= key && row.date <= end.toISOString().slice(0, 10));
          return { date: key, day: `${date.getUTCDate()}/${date.getUTCMonth() + 1}`, sales: weekRows.reduce((sum, row) => sum + Number(row.sales), 0), orders: weekRows.reduce((sum, row) => sum + Number(row.orders), 0) };
        }
        const row = dailyMap.get(key);
        return { date: key, day: localDay(key, zone), sales: Number(row?.sales ?? 0), orders: Number(row?.orders ?? 0) };
      });
      const activeByStatus = operations.active_by_status ?? {};
      const mix = operations.service_mix ?? {};
      setData({
        salesToday: Number(todayRow?.sales ?? 0), salesYesterday: Number(yesterdayRow?.sales ?? 0),
        ordersToday: Number(todayRow?.orders ?? 0), ordersYesterday: Number(yesterdayRow?.orders ?? 0),
        activeOrders: Number(operations.active_orders ?? 0), week: chart,
        topProducts: (report.top_products ?? []) as TopProduct[],
        period: { sales: Number(current.sales ?? 0), orders: Number(current.orders ?? 0), taxes: Number(current.taxes ?? 0), discounts: Number(current.discounts ?? 0), serviceCharges: Number(current.service_charges ?? 0), collected: Number(current.collected ?? 0), refunds: Number(current.refunds ?? 0) },
        previous: { sales: Number(previous.sales ?? 0), orders: Number(previous.orders ?? 0), avg_ticket: Number(previous.avg_ticket ?? 0) },
        profit: { sales: Number(report.profit?.sales ?? 0), costed_sales: Number(report.profit?.costed_sales ?? 0), gross_profit: Number(report.profit?.gross_profit ?? 0), cost_coverage: Number(report.profit?.cost_coverage ?? 0) },
        operations: { activeOver30: Number(operations.active_over_30_minutes ?? 0), avgCompletion: Number(operations.average_completion_minutes ?? 0), avgPrep: Number(operations.average_prep_minutes ?? 0), peakHour: operations.peak_hour == null ? null : Number(operations.peak_hour) },
        activeByStatus,
        serviceMix: { dineIn: Number(mix.dine_in ?? 0), takeaway: Number(mix.takeaway ?? 0) },
        dailyOrderMix: {
          dineIn: Number(dailyOrderResult.data?.dine_in ?? 0),
          takeaway: Number(dailyOrderResult.data?.takeaway ?? 0),
          cancelled: Number(dailyOrderResult.data?.cancelled ?? 0),
        },
        lowStock: (report.low_stock ?? []) as StockAlert[],
        recentOrders: (recentResult.data ?? []) as RecentOrder[],
      });
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Ringkasan belum dapat dimuat.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [restaurantId, canViewInventory, canViewOrders, periodDays]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refresh(), 0);
    const timer = window.setInterval(() => void refresh(), 60_000);
    let refreshDebounce: number | undefined;
    const scheduleRefresh = () => {
      if (refreshDebounce) window.clearTimeout(refreshDebounce);
      refreshDebounce = window.setTimeout(() => void refresh(), 600);
    };
    const channel = restaurantId
      ? supabase
          .channel("overview-" + restaurantId)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "orders", filter: "restaurant_id=eq." + restaurantId },
            scheduleRefresh,
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "order_payments", filter: "restaurant_id=eq." + restaurantId },
            scheduleRefresh,
          )
          .subscribe()
      : null;
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(timer);
      if (refreshDebounce) window.clearTimeout(refreshDebounce);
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

  const tabs = [
    { value: "overview", label: "Ikhtisar" },
    { value: "sales", label: "Penjualan" },
    { value: "menu", label: "Performa menu" },
    { value: "operations", label: "Operasional" },
    ...(canViewInventory ? [{ value: "stock", label: "Stok" }] : []),
  ];
  const maxWeek = Math.max(...data.week.map((item) => item.sales), 1);
  const activeCount = Object.values(data.activeByStatus).reduce((sum, count) => sum + count, 0);
  const periodAverage = data.period.orders > 0 ? data.period.sales / data.period.orders : 0;
  const periodSalesChange = data.previous.sales > 0 ? Math.round(((data.period.sales - data.previous.sales) / data.previous.sales) * 100) : null;
  const periodOrdersChange = data.previous.orders > 0 ? Math.round(((data.period.orders - data.previous.orders) / data.previous.orders) * 100) : null;
  const periodLabel = periodDays === 7 ? "7 hari" : periodDays === 30 ? "30 hari" : "90 hari";
  const topProduct = data.topProducts[0];
  const cardSx = { border: "1px solid #ebe5dd", borderRadius: 3, bgcolor: "#fff" };
  const renderWeekChart = () => (
    <Box sx={{ display: "grid", gridTemplateColumns: `repeat(${data.week.length || 7},minmax(0,1fr))`, alignItems: "end", gap: { xs: .5, sm: 1 }, height: 210, pt: 2, borderBottom: "1px solid #e8e1d9", background: "repeating-linear-gradient(to bottom, transparent 0, transparent 49px, #f1ede8 50px, transparent 51px)" }}>
      {data.week.map((item, index) => {
        const height = Math.max(5, Math.round((item.sales / maxWeek) * 145));
        const todayBar = index === data.week.length - 1;
        return <Box key={item.date} title={`${item.day} ${item.date}: ${money(item.sales)} · ${numberFormat.format(item.orders)} transaksi`} sx={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", gap: .75, minWidth: 0 }}><Typography variant="caption" color="text.secondary" sx={{ fontSize: { xs: 9, sm: 11 }, whiteSpace: "nowrap", overflow: "hidden", maxWidth: "100%" }}>{item.sales > 0 ? money(item.sales).replace(",00", "") : "—"}</Typography><Box sx={{ width: "min(100%,42px)", minHeight: 5, height, borderRadius: "8px 8px 3px 3px", bgcolor: todayBar ? "#b45309" : "#edc49e" }} /><Typography variant="caption" sx={{ color: todayBar ? "#8e4307" : "#796f65", fontWeight: todayBar ? 850 : 650, fontSize: { xs: 9, sm: 11 } }}>{item.day}</Typography></Box>;
      })}
    </Box>
  );
  const renderRecentOrders = () => <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, sm: 2.5 } }}><Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 1, mb: 1 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Pesanan terbaru</Typography><Typography variant="body2" color="text.secondary">Aktivitas transaksi terkini</Typography></Box>{canViewOrders && <Button size="small" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("pesanan")}>Semua</Button>}</Stack>{loading ? <CircularProgress size={20} /> : data.recentOrders.length === 0 ? <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>Belum ada pesanan terbaru.</Typography> : <Stack divider={<Divider flexItem />}>{data.recentOrders.map((order) => { const tone = statusTone(order.order_status); return <Stack key={order.id} direction="row" sx={{ py: 1.15, alignItems: "center", justifyContent: "space-between", gap: 1 }}><Box sx={{ minWidth: 0 }}><Typography sx={{ fontWeight: 850 }} noWrap>{order.service_order_number}</Typography><Typography variant="caption" color="text.secondary" noWrap>{order.customer_name || "Pelanggan"} · {order.service_type === "dine_in" || order.service_type === "dine_in_packaged" ? "Dine In" + (order.table_name ? " · " + order.table_name : "") : "Takeaway"} · {new Intl.DateTimeFormat("id-ID", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(order.created_at))}</Typography></Box><Stack sx={{ alignItems: "flex-end", flexShrink: 0 }} spacing={.45}><Typography sx={{ fontWeight: 850, fontSize: 13 }}>{money(Number(order.total_amount))}</Typography><Chip size="small" label={orderLabel(order.order_status)} sx={{ height: 22, bgcolor: tone.bg, color: tone.color, fontWeight: 800 }} /></Stack></Stack>; })}</Stack>}</CardContent></Card>;
  const renderTopProducts = (limit = 8) => data.topProducts.length === 0 ? <Alert severity="info">Belum ada transaksi selesai pada periode {periodLabel}.</Alert> : <Stack spacing={1.5}>{data.topProducts.slice(0, limit).map((product, index) => { const maximum = data.topProducts[0]?.quantity ?? 1; const fullyCosted = Number(product.cost_coverage) >= 99.9; return <Stack key={`${product.sku ?? product.name}-${index}`} direction="row" spacing={1.3} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ width: 36, height: 36, bgcolor: index === 0 ? "#faead9" : "#f5f2ee", color: index === 0 ? "#a64b0b" : "#756b61", fontSize: 14, fontWeight: 850 }}>{index + 1}</Avatar><Box sx={{ flex: 1, minWidth: 0 }}><Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}><Box sx={{ minWidth: 0 }}><Typography sx={{ fontWeight: 800 }} noWrap>{product.name}</Typography>{product.sku && <Typography variant="caption" color="text.secondary">SKU {product.sku}</Typography>}</Box><Typography variant="body2" sx={{ fontWeight: 850, whiteSpace: "nowrap" }}>{numberFormat.format(product.quantity)} terjual</Typography></Stack><Box sx={{ mt: .75, height: 8, bgcolor: "#f1ede8", borderRadius: 99, overflow: "hidden" }}><Box sx={{ width: `${Math.max(5, product.quantity / maximum * 100)}%`, height: "100%", background: index === 0 ? "linear-gradient(90deg,#b45309,#e6a15e)" : "#edc49e", borderRadius: 99 }} /></Box><Stack direction="row" sx={{ justifyContent: "space-between", flexWrap: "wrap", columnGap: 1 }}><Typography variant="caption" color="text.secondary">{numberFormat.format(product.orders)} transaksi · omzet {money(Number(product.sales))}</Typography><Typography variant="caption" sx={{ color: fullyCosted ? "#28744f" : "#8b6710", fontWeight: 750 }}>{fullyCosted ? `Laba kotor ${money(Number(product.gross_profit))}` : `HPP terukur ${Math.round(Number(product.cost_coverage))}%`}</Typography></Stack></Box></Stack>; })}</Stack>;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
      <Card elevation={0} sx={{ overflow: "hidden", border: "1px solid #eadfd3", borderRadius: 4, background: "radial-gradient(circle at 88% 8%, rgba(240,179,111,.28), transparent 27%), linear-gradient(115deg,#fffdf9 0%,#fff4e7 100%)" }}>
        <CardContent sx={{ p: { xs: 2.25, sm: 3, lg: 3.5 } }}><Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}><Box><Chip size="small" icon={<RestaurantMenuRoundedIcon />} label="PUSAT INFORMASI BISNIS" sx={{ mb: 1.1, bgcolor: "#faead9", color: "#914509", fontWeight: 850, "& .MuiChip-icon": { color: "#a64b0b" } }} /><Typography variant="h4" sx={{ fontWeight: 900, letterSpacing: "-.035em", color: "#202b38", fontSize: { xs: "1.65rem", md: "2.1rem" } }}>Ringkasan restoran</Typography><Typography sx={{ mt: .55, color: "#685f55" }}>{dateLabel} · Angka penjualan memakai tanggal operasional restoran.</Typography></Box><Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Chip icon={<AutorenewRoundedIcon />} label={refreshing ? "Memperbarui" : "Live · perbarui otomatis"} sx={{ bgcolor: "#eef7f1", color: "#28744f", fontWeight: 750, "& .MuiChip-icon": { color: "#28744f" } }} /><IconButton aria-label="Perbarui ringkasan" onClick={() => void refresh()} disabled={refreshing} sx={{ width: 42, height: 42, bgcolor: "#fff", border: "1px solid #eadfd3" }}>{refreshing ? <CircularProgress size={19} /> : <AutorenewRoundedIcon fontSize="small" />}</IconButton></Stack></Stack></CardContent>
      </Card>
      <FeedbackSnackbar open={Boolean(error)} severity="warning" message={error} onClose={() => setError("")} />
      <Box sx={{ display: "flex", gap: .75, overflowX: "auto", p: .65, border: "1px solid #eee7df", borderRadius: 2.75, bgcolor: "#fff", alignSelf: "flex-start", maxWidth: "100%" }} role="tablist" aria-label="Bagian ringkasan">
        {tabs.map((tab) => <Button key={tab.value} role="tab" aria-selected={dashboardTab === tab.value} onClick={() => setDashboardTab(tab.value)} sx={{ minWidth: "max-content", px: 1.8, borderRadius: 2, fontWeight: 800, color: dashboardTab === tab.value ? "#fff" : "#655b50", bgcolor: dashboardTab === tab.value ? "#a64b0b" : "transparent", "&:hover": { bgcolor: dashboardTab === tab.value ? "#8f410d" : "#fff8ef" } }}>{tab.label}</Button>)}
      </Box>
      <Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1 }}>
        <Typography variant="body2" color="text.secondary">Perbandingan memakai periode sebelumnya dengan panjang yang sama.</Typography>
        <FormControl size="small" sx={{ minWidth: 150, bgcolor: "#fff" }}>
          <InputLabel id="overview-period-label">Periode laporan</InputLabel>
          <Select labelId="overview-period-label" label="Periode laporan" value={periodDays} onChange={(event) => setPeriodDays(Number(event.target.value))}>
            <MenuItem value={7}>7 hari terakhir</MenuItem><MenuItem value={30}>30 hari terakhir</MenuItem><MenuItem value={90}>90 hari terakhir</MenuItem>
          </Select>
        </FormControl>
      </Stack>

      {dashboardTab === "overview" && <>
        <Box component="section" aria-label="Indikator utama hari ini" sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", lg: "repeat(4,minmax(0,1fr))" }, gap: 1.35 }}>
          {[
            { label: "Penjualan hari ini", value: money(data.salesToday), icon: <AttachMoneyRoundedIcon />, color: "#a64b0b", tint: "#faead9", helper: salesChangePercent === null ? "Belum ada transaksi kemarin untuk dibandingkan" : `${salesChange >= 0 ? "Naik" : "Turun"} ${Math.abs(salesChangePercent)}% dari kemarin` },
            { label: "Transaksi selesai", value: numberFormat.format(data.ordersToday), icon: <CheckCircleOutlineRoundedIcon />, color: "#28744f", tint: "#eaf5ef", helper: `${numberFormat.format(data.ordersToday - data.ordersYesterday)} dibanding kemarin` },
            { label: "Pesanan aktif", value: numberFormat.format(data.activeOrders), icon: <KitchenOutlinedIcon />, color: "#8b6710", tint: "#fff4d6", helper: "Perlu dipantau tim operasional" },
            { label: "Rata-rata transaksi", value: money(data.ordersToday > 0 ? data.salesToday / data.ordersToday : 0), icon: <TrendingUpRoundedIcon />, color: "#3f6981", tint: "#eaf3f8", helper: "Nilai penjualan per transaksi selesai" },
          ].map((item) => <Card key={item.label} elevation={0} sx={{ ...cardSx, minHeight: 145, transition: "transform .18s ease,box-shadow .18s ease", "&:hover": { transform: "translateY(-2px)", boxShadow: "0 12px 28px rgba(38,31,24,.07)" } }}><CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}><Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}><Typography variant="body2" sx={{ color: "#625b53", fontWeight: 750 }}>{item.label}</Typography><Avatar variant="rounded" sx={{ width: 38, height: 38, bgcolor: item.tint, color: item.color, borderRadius: 2 }}>{item.icon}</Avatar></Stack><Typography sx={{ mt: 1.2, color: "#202b38", fontWeight: 900, letterSpacing: "-.04em", fontSize: { xs: "1.25rem", sm: "1.7rem" }, lineHeight: 1.15 }}>{loading ? "—" : item.value}</Typography><Typography variant="caption" sx={{ display: "block", mt: .7, color: "#675f55", fontWeight: 650 }}>{loading ? "Mengambil data terbaru…" : item.helper}</Typography></CardContent></Card>)}
        </Box>
        <Card elevation={0} sx={cardSx}>
          <CardContent sx={{ p: { xs: 1.75, sm: 2.25 }, display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "center", justifyContent: "space-between" }}>
            <Box>
              <Typography sx={{ fontWeight: 850 }}>Pesanan dibuat hari ini</Typography>
              <Typography variant="caption" color="text.secondary">Mengikuti tanggal operasional restoran{data.dailyOrderMix.cancelled ? ` · termasuk ${numberFormat.format(data.dailyOrderMix.cancelled)} dibatalkan` : ""}</Typography>
            </Box>
            <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
              <Chip icon={<RestaurantMenuRoundedIcon />} label={`Dine In · ${loading ? "—" : numberFormat.format(data.dailyOrderMix.dineIn)}`} sx={{ bgcolor: "#eaf5ef", color: "#347653", fontWeight: 850, "& .MuiChip-icon": { color: "#347653" } }} />
              <Chip icon={<ShoppingBagOutlinedIcon />} label={`Takeaway · ${loading ? "—" : numberFormat.format(data.dailyOrderMix.takeaway)}`} sx={{ bgcolor: "#fff4e5", color: "#a64b0b", fontWeight: 850, "& .MuiChip-icon": { color: "#a64b0b" } }} />
            </Stack>
          </CardContent>
        </Card>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: canViewOrders ? "minmax(0,1.1fr) minmax(340px,.9fr)" : "1fr" }, gap: 1.5 }}>
          <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}><Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Tren penjualan</Typography><Typography variant="body2" color="text.secondary">{periodLabel} terakhir · nilai bersih</Typography></Box><Chip size="small" icon={<TrendingUpRoundedIcon />} label={money(data.salesToday)} sx={{ bgcolor: "#faead9", color: "#914509", fontWeight: 850 }} /></Stack>{renderWeekChart()}<Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>Penjualan menggunakan subtotal setelah diskon pada pesanan selesai.</Typography></CardContent></Card>
          {canViewOrders && renderRecentOrders()}
        </Box>
          <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}><Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1, mb: 2 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Kontributor omzet menu</Typography><Typography variant="body2" color="text.secondary">Diurutkan menurut penjualan bersih · {periodLabel} terakhir</Typography></Box>{canViewMenu && <Button size="small" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("menu")}>Kelola menu</Button>}</Stack>{loading ? <CircularProgress size={20} /> : renderTopProducts(5)}{topProduct && <Alert severity="info" sx={{ mt: 2 }}>Omzet dan jumlah terjual membantu membaca performa menu dari dua sisi. Laba kotor memakai snapshot biaya transaksi; biaya tetap operasional belum dikurangkan.</Alert>}</CardContent></Card>
      </>}

      {dashboardTab === "sales" && <>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", lg: "repeat(4,minmax(0,1fr))" }, gap: 1.35 }}>
          {[{ label: "Penjualan bersih", value: money(data.period.sales), icon: <AttachMoneyRoundedIcon />, tint: "#faead9", color: "#a64b0b", change: periodSalesChange }, { label: "Transaksi selesai", value: numberFormat.format(data.period.orders), icon: <ReceiptLongOutlinedIcon />, tint: "#eaf3f8", color: "#3f6981", change: periodOrdersChange }, { label: "Rata-rata transaksi", value: money(periodAverage), icon: <TrendingUpRoundedIcon />, tint: "#eaf5ef", color: "#28744f", change: null }, { label: "Laba kotor terukur", value: money(data.profit.gross_profit), icon: <AttachMoneyRoundedIcon />, tint: "#fff4d6", color: "#8b6710", change: null }].map((item) => <Card key={item.label} elevation={0} sx={cardSx}><CardContent sx={{ p: 2 }}><Avatar variant="rounded" sx={{ bgcolor: item.tint, color: item.color, borderRadius: 2 }}>{item.icon}</Avatar><Typography variant="body2" color="text.secondary" sx={{ mt: 1.3 }}>{item.label}</Typography><Typography variant="h5" sx={{ mt: .5, fontWeight: 900 }}>{loading ? "—" : item.value}</Typography><Typography variant="caption" color="text.secondary">{item.label === "Laba kotor terukur" ? `HPP tersedia ${Math.round(data.profit.cost_coverage)}%` : item.label === "Rata-rata transaksi" ? `${periodLabel} terakhir` : item.change == null ? "Belum ada transaksi pada periode pembanding" : `${item.change >= 0 ? "Naik" : "Turun"} ${Math.abs(item.change)}% dari periode sebelumnya`}</Typography></CardContent></Card>)}
        </Box>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0,1.2fr) minmax(300px,.8fr)" }, gap: 1.5 }}>
          <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}><Typography variant="h6" sx={{ fontWeight: 850 }}>Pergerakan penjualan</Typography><Typography variant="body2" color="text.secondary">Penjualan bersih sepanjang {periodLabel} terakhir.</Typography>{renderWeekChart()}</CardContent></Card>
          <Card elevation={0} sx={cardSx}><CardContent sx={{ p: 2.5 }}><Typography variant="h6" sx={{ fontWeight: 850 }}>Rincian tagihan</Typography><Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Penjualan bersih dihitung dari pesanan selesai; pembayaran masuk dan pengembalian dana mengikuti status pembayaran selama {periodLabel}.</Typography>{[{ label: "Pembayaran masuk", value: data.period.collected, color: "#28744f" }, { label: "Pajak", value: data.period.taxes, color: "#8b6710" }, { label: "Diskon", value: data.period.discounts, color: "#a64b0b" }, { label: "Biaya layanan", value: data.period.serviceCharges, color: "#3f6981" }, { label: "Pengembalian dana", value: data.period.refunds, color: "#ad3c32" }].map((row) => <Stack key={row.label} direction="row" sx={{ py: 1.1, justifyContent: "space-between", borderBottom: "1px solid #f0ece7" }}><Typography variant="body2" color="text.secondary">{row.label}</Typography><Typography sx={{ fontWeight: 850, color: row.color }}>{loading ? "—" : money(row.value)}</Typography></Stack>)}<Alert severity="info" sx={{ mt: 2 }}>Penjualan bersih adalah subtotal setelah diskon; pajak dan biaya layanan disajikan terpisah.</Alert></CardContent></Card>
        </Box>
      </>}

      {dashboardTab === "menu" && <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, md: 2.75 } }}><Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1, mb: 2 }}><Box><Typography variant="h5" sx={{ fontWeight: 900 }}>Performa menu</Typography><Typography variant="body2" color="text.secondary">Penjualan, jumlah terjual, dan HPP transaksi · {periodLabel}.</Typography></Box>{canViewMenu && <Button variant="outlined" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("menu")}>Kelola menu</Button>}</Stack>{loading ? <CircularProgress size={20} /> : renderTopProducts(20)}{topProduct && <Alert severity="warning" sx={{ mt: 2 }}>Laba kotor memakai snapshot komposisi dan kemasan pada transaksi. Persentase cakupan HPP menunjukkan kelengkapan data; laba bersih belum mengurangi biaya tetap seperti gaji dan sewa.</Alert>}</CardContent></Card>}

      {dashboardTab === "operations" && <>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", md: "repeat(4,minmax(0,1fr))" }, gap: 1.35 }}>
          {operationalMode === "modern" ? [{ status: "pending", label: "Menunggu" }, { status: "confirmed", label: "Siap dimasak" }, { status: "preparing", label: "Sedang disiapkan" }, { status: "ready", label: "Siap disajikan" }].map((item) => <Card key={item.status} elevation={0} sx={cardSx}><CardContent sx={{ p: 2 }}><Typography variant="body2" color="text.secondary">{item.label}</Typography><Typography variant="h4" sx={{ mt: .8, fontWeight: 900 }}>{loading ? "—" : numberFormat.format(data.activeByStatus[item.status] ?? 0)}</Typography><Typography variant="caption" color="text.secondary">Pesanan aktif</Typography></CardContent></Card>) : <Card elevation={0} sx={cardSx}><CardContent sx={{ p: 2 }}><Typography variant="body2" color="text.secondary">Pesanan berjalan</Typography><Typography variant="h4" sx={{ mt: .8, fontWeight: 900 }}>{loading ? "—" : numberFormat.format(data.activeOrders)}</Typography><Typography variant="caption" color="text.secondary">Mode operasional konvensional</Typography></CardContent></Card>}
        </Box>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", md: canViewKitchen ? "repeat(4,minmax(0,1fr))" : "repeat(3,minmax(0,1fr))" }, gap: 1.35 }}>
          {[{ label: "Perlu perhatian", value: numberFormat.format(data.operations.activeOver30), helper: "Pesanan aktif lebih dari 30 menit", color: data.operations.activeOver30 ? "#ad3c32" : "#28744f" }, { label: "Rata-rata selesai", value: data.operations.avgCompletion ? `${Math.round(data.operations.avgCompletion)} menit` : "—", helper: `Dari masuk hingga selesai · ${periodLabel}`, color: "#3f6981" }, ...(canViewKitchen && operationalMode === "modern" ? [{ label: "Waktu persiapan", value: data.operations.avgPrep ? `${Math.round(data.operations.avgPrep)} menit` : "—", helper: "Mulai dimasak hingga siap", color: "#8b6710" }] : []), { label: "Jam tersibuk", value: data.operations.peakHour == null ? "—" : `${String(data.operations.peakHour).padStart(2, "0")}:00`, helper: `Paling banyak pesanan · ${periodLabel}`, color: "#a64b0b" }].map((item) => <Card key={item.label} elevation={0} sx={cardSx}><CardContent sx={{ p: 2 }}><Typography variant="body2" color="text.secondary">{item.label}</Typography><Typography variant="h5" sx={{ mt: .8, fontWeight: 900, color: item.color }}>{loading ? "—" : item.value}</Typography><Typography variant="caption" color="text.secondary">{item.helper}</Typography></CardContent></Card>)}
        </Box>
        {data.operations.activeOver30 > 0 && <Alert severity="warning">Ada {numberFormat.format(data.operations.activeOver30)} pesanan aktif yang sudah lebih dari 30 menit. Periksa antrean dan status pesanan.</Alert>}
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: canViewOrders ? "minmax(0,.8fr) minmax(0,1.2fr)" : "1fr" }, gap: 1.5 }}>
          <Card elevation={0} sx={cardSx}><CardContent sx={{ p: 2.5 }}><Typography variant="h6" sx={{ fontWeight: 850 }}>Komposisi layanan</Typography><Typography variant="body2" color="text.secondary">Transaksi selesai dalam {periodLabel} terakhir.</Typography>{[{ label: "Dine in", count: data.serviceMix.dineIn, tint: "#b45309" }, { label: "Takeaway", count: data.serviceMix.takeaway, tint: "#3f6981" }].map((item) => { const total = data.serviceMix.dineIn + data.serviceMix.takeaway; const ratio = total ? item.count / total * 100 : 0; return <Box key={item.label} sx={{ mt: 2 }}><Stack direction="row" sx={{ justifyContent: "space-between", mb: .7 }}><Typography variant="body2" sx={{ fontWeight: 750 }}>{item.label}</Typography><Typography variant="body2" sx={{ fontWeight: 850 }}>{numberFormat.format(item.count)} · {Math.round(ratio)}%</Typography></Stack><Box sx={{ height: 10, borderRadius: 99, bgcolor: "#f1ede8", overflow: "hidden" }}><Box sx={{ width: `${ratio}%`, height: "100%", bgcolor: item.tint, borderRadius: 99 }} /></Box></Box>; })}<Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>Pesanan aktif saat ini: {numberFormat.format(activeCount)}.</Typography></CardContent></Card>
          {canViewOrders && renderRecentOrders()}
        </Box>
        <Stack direction="row" spacing={1}>{canOpenCashier && <Button variant="contained" startIcon={<PointOfSaleOutlinedIcon />} onClick={() => goTo("kasir")} sx={{ bgcolor: "#a64b0b" }}>Buka kasir</Button>}{canViewOrders && <Button variant="outlined" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("pesanan")}>Pantau pesanan</Button>}{canViewKitchen && <Button variant="outlined" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("dapur")}>Lihat dapur</Button>}</Stack>
      </>}

      {dashboardTab === "stock" && canViewInventory && <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, md: 2.75 } }}><Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1, mb: 2 }}><Box><Typography variant="h5" sx={{ fontWeight: 900 }}>Perhatian stok</Typography><Typography variant="body2" color="text.secondary">Perkiraan lama stok bertahan memakai pemakaian 30 hari terakhir.</Typography></Box><Button variant="outlined" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("inventori")}>Buka inventori</Button></Stack>{loading ? <CircularProgress size={20} /> : data.lowStock.length === 0 ? <Alert severity="success">Tidak ada stok di bawah minimum atau diperkirakan habis dalam 14 hari.</Alert> : <Stack spacing={1}>{data.lowStock.map((item) => <Stack key={item.name} direction={{ xs: "column", md: "row" }} sx={{ p: 1.5, border: "1px solid #eee7df", borderRadius: 2.5, alignItems: { md: "center" }, justifyContent: "space-between", gap: 1.5 }}><Stack direction="row" spacing={1.2} sx={{ alignItems: "center", minWidth: 230 }}><Avatar variant="rounded" sx={{ bgcolor: item.quantity <= 0 ? "#fff0ef" : "#fff5d8", color: item.quantity <= 0 ? "#ad3c32" : "#8b6710" }}><KitchenOutlinedIcon /></Avatar><Box><Typography sx={{ fontWeight: 850 }}>{item.name}</Typography><Typography variant="caption" color="text.secondary">Minimum {numberFormat.format(item.minimum)} · stok {numberFormat.format(item.quantity)}</Typography></Box></Stack><Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}><Chip size="small" label={item.quantity <= 0 ? "Habis" : item.days_on_hand == null ? "Di bawah minimum" : `±${Math.max(0, Math.floor(item.days_on_hand))} hari`} color={item.quantity <= 0 ? "error" : "warning"} sx={{ fontWeight: 800 }} /><Chip size="small" variant="outlined" label={`Saran restok ${numberFormat.format(item.suggested_reorder)}`} sx={{ fontWeight: 750 }} /><Chip size="small" variant="outlined" label={`Est. ${money(item.estimated_reorder_cost)}`} sx={{ fontWeight: 750 }} /></Stack></Stack>)}</Stack>}</CardContent></Card>}
    </Box>
  );
};

export default RestaurantOverview;







