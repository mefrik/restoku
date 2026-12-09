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

type DailySale = { sales_date: string; completed_orders: number; gross_sales: number; discounts: number; taxes: number; service_charges: number; net_sales: number; collected_payments: number; refunds: number };
type TopProduct = { name: string; quantity: number; orders: number };
type StockAlert = { name: string; quantity: number; minimum: number };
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
  period: { sales: number; orders: number; taxes: number; discounts: number; serviceCharges: number; collected: number; refunds: number };
  activeByStatus: Record<string, number>;
  serviceMix: { dineIn: number; takeaway: number };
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
  activeByStatus: {},
  serviceMix: { dineIn: 0, takeaway: 0 },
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

const RestaurantOverview = ({ restaurantId, canViewInventory, canViewOrders, canViewMenu, canOpenCashier, canViewKitchen }: { restaurantId: string; canViewInventory: boolean; canViewOrders: boolean; canViewMenu: boolean; canOpenCashier: boolean; canViewKitchen: boolean }) => {
  const navigate = useNavigate();
  const { restaurantSlug } = useParams();
  const [data, setData] = useState(initialData);
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [dashboardTab, setDashboardTab] = useState("overview");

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
          .select("sales_date, completed_orders, gross_sales, discounts, taxes, service_charges, net_sales, collected_payments, refunds")
          .eq("restaurant_id", restaurantId)
          .gte("sales_date", insightStartKey)
          .lte("sales_date", today),
        supabase
          .from("orders")
          .select("order_status", { count: "exact" })
          .eq("restaurant_id", restaurantId)
          .in("order_status", ["pending", "confirmed", "preparing", "ready"]),
        supabase
          .from("orders")
          .select("id, order_number, customer_name, service_type, table_name, total_amount, order_status, created_at")
          .eq("restaurant_id", restaurantId)
          .order("created_at", { ascending: false })
          .limit(6),
        supabase.from("orders").select("id,order_status,service_type").eq("restaurant_id",restaurantId).gte("created_at",insightStartKey+"T00:00:00.000Z").neq("order_status","cancelled"),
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

      const periodOrders = periodOrdersResult.data ?? [];
      const completedOrderIds = new Set(periodOrders.filter((order) => order.order_status === "completed").map((order) => order.id));
      const productMap=new Map<string,{quantity:number;orders:Set<string>}>();
      (periodItemsResult.data ?? []).forEach((line)=>{if(!completedOrderIds.has(line.order_id))return;const key=line.menu_item_name;const value=productMap.get(key)??{quantity:0,orders:new Set<string>()};value.quantity+=Number(line.quantity);value.orders.add(line.order_id);productMap.set(key,value)});
      const topProducts=[...productMap.entries()].map(([name,value])=>({name,quantity:value.quantity,orders:value.orders.size})).sort((a,b)=>b.quantity-a.quantity).slice(0,8);
      const periodSales = sales.filter((row) => row.sales_date >= insightStartKey && row.sales_date <= today);
      const periodSummary = periodSales.reduce((sum, row) => ({ sales: sum.sales + Number(row.net_sales), orders: sum.orders + Number(row.completed_orders), taxes: sum.taxes + Number(row.taxes), discounts: sum.discounts + Number(row.discounts), serviceCharges: sum.serviceCharges + Number(row.service_charges), collected: sum.collected + Number(row.collected_payments), refunds: sum.refunds + Number(row.refunds) }), { sales: 0, orders: 0, taxes: 0, discounts: 0, serviceCharges: 0, collected: 0, refunds: 0 });
      const activeByStatus = (activeResult.data ?? []).reduce((counts: Record<string, number>, order: { order_status: string }) => { counts[order.order_status] = (counts[order.order_status] ?? 0) + 1; return counts; }, {});
      const serviceMix = periodOrders.filter((order) => order.order_status === "completed").reduce((counts: { dineIn: number; takeaway: number }, order) => { if (order.service_type === "dine_in") counts.dineIn += 1; else counts.takeaway += 1; return counts; }, { dineIn: 0, takeaway: 0 });
      let lowStock: StockAlert[] = [];
      if (canViewInventory) {
        const [inventoryResult, balanceResult] = await Promise.all([
          supabase.from("inventory_items").select("id,name,minimum_stock").eq("restaurant_id", restaurantId).eq("is_active", true).eq("is_stock_tracked", true).limit(500),
          supabase.from("inventory_stock_balances").select("inventory_item_id,quantity_on_hand").eq("restaurant_id", restaurantId).limit(500),
        ]);
        if (!inventoryResult.error && !balanceResult.error) {
          const balances = new Map((balanceResult.data ?? []).map((row) => [row.inventory_item_id, Number(row.quantity_on_hand)]));
          lowStock = (inventoryResult.data ?? []).map((item) => ({ name: item.name, quantity: balances.get(item.id) ?? 0, minimum: Number(item.minimum_stock) })).filter((item) => item.quantity <= item.minimum).sort((a, b) => (a.quantity - a.minimum) - (b.quantity - b.minimum)).slice(0, 6);
        }
      }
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
        period: periodSummary,
        activeByStatus,
        serviceMix,
        lowStock,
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
  }, [restaurantId, canViewInventory]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refresh(), 0);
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
      window.clearTimeout(initialRefresh);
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
  const topProduct = data.topProducts[0];
  const cardSx = { border: "1px solid #ebe5dd", borderRadius: 3, bgcolor: "#fff" };
  const renderWeekChart = () => (
    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", alignItems: "end", gap: { xs: .75, sm: 1.5 }, height: 210, pt: 2, borderBottom: "1px solid #e8e1d9", background: "repeating-linear-gradient(to bottom, transparent 0, transparent 49px, #f1ede8 50px, transparent 51px)" }}>
      {data.week.map((item, index) => {
        const height = Math.max(5, Math.round((item.sales / maxWeek) * 145));
        const todayBar = index === data.week.length - 1;
        return <Box key={item.date} title={`${item.day} ${item.date}: ${money(item.sales)}`} sx={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", gap: .75 }}><Typography variant="caption" color="text.secondary" sx={{ fontSize: { xs: 9, sm: 11 }, whiteSpace: "nowrap" }}>{item.sales > 0 ? money(item.sales).replace(",00", "") : "—"}</Typography><Box sx={{ width: "min(100%,42px)", minHeight: 5, height, borderRadius: "8px 8px 3px 3px", bgcolor: todayBar ? "#b45309" : "#edc49e" }} /><Typography variant="caption" sx={{ color: todayBar ? "#8e4307" : "#796f65", fontWeight: todayBar ? 850 : 650 }}>{item.day}</Typography></Box>;
      })}
    </Box>
  );
  const renderRecentOrders = () => <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, sm: 2.5 } }}><Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 1, mb: 1 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Pesanan terbaru</Typography><Typography variant="body2" color="text.secondary">Aktivitas transaksi terkini</Typography></Box>{canViewOrders && <Button size="small" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("pesanan")}>Semua</Button>}</Stack>{loading ? <CircularProgress size={20} /> : data.recentOrders.length === 0 ? <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>Belum ada pesanan terbaru.</Typography> : <Stack divider={<Divider flexItem />}>{data.recentOrders.map((order) => { const tone = statusTone(order.order_status); return <Stack key={order.id} direction="row" sx={{ py: 1.15, alignItems: "center", justifyContent: "space-between", gap: 1 }}><Box sx={{ minWidth: 0 }}><Typography sx={{ fontWeight: 850 }} noWrap>{order.order_number}</Typography><Typography variant="caption" color="text.secondary" noWrap>{order.customer_name || "Pelanggan"} · {order.service_type === "dine_in" ? "Dine In" + (order.table_name ? " · " + order.table_name : "") : "Takeaway"} · {new Intl.DateTimeFormat("id-ID", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(order.created_at))}</Typography></Box><Stack sx={{ alignItems: "flex-end", flexShrink: 0 }} spacing={.45}><Typography sx={{ fontWeight: 850, fontSize: 13 }}>{money(Number(order.total_amount))}</Typography><Chip size="small" label={orderLabel(order.order_status)} sx={{ height: 22, bgcolor: tone.bg, color: tone.color, fontWeight: 800 }} /></Stack></Stack>; })}</Stack>}</CardContent></Card>;
  const renderTopProducts = (limit = 8) => data.topProducts.length === 0 ? <Alert severity="info">Belum ada transaksi selesai dalam 30 hari terakhir untuk dibandingkan.</Alert> : <Stack spacing={1.5}>{data.topProducts.slice(0, limit).map((product, index) => { const maximum = data.topProducts[0]?.quantity ?? 1; return <Stack key={product.name} direction="row" spacing={1.3} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ width: 36, height: 36, bgcolor: index === 0 ? "#faead9" : "#f5f2ee", color: index === 0 ? "#a64b0b" : "#756b61", fontSize: 14, fontWeight: 850 }}>{index + 1}</Avatar><Box sx={{ flex: 1, minWidth: 0 }}><Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}><Typography sx={{ fontWeight: 800 }} noWrap>{product.name}</Typography><Typography variant="body2" sx={{ fontWeight: 850, whiteSpace: "nowrap" }}>{numberFormat.format(product.quantity)} terjual</Typography></Stack><Box sx={{ mt: .75, height: 8, bgcolor: "#f1ede8", borderRadius: 99, overflow: "hidden" }}><Box sx={{ width: `${Math.max(5, product.quantity / maximum * 100)}%`, height: "100%", background: index === 0 ? "linear-gradient(90deg,#b45309,#e6a15e)" : "#edc49e", borderRadius: 99 }} /></Box><Typography variant="caption" color="text.secondary">Muncul pada {numberFormat.format(product.orders)} transaksi</Typography></Box></Stack>; })}</Stack>;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
      <Card elevation={0} sx={{ overflow: "hidden", border: "1px solid #eadfd3", borderRadius: 4, background: "radial-gradient(circle at 88% 8%, rgba(240,179,111,.28), transparent 27%), linear-gradient(115deg,#fffdf9 0%,#fff4e7 100%)" }}>
        <CardContent sx={{ p: { xs: 2.25, sm: 3, lg: 3.5 } }}><Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}><Box><Chip size="small" icon={<RestaurantMenuRoundedIcon />} label="PUSAT INFORMASI BISNIS" sx={{ mb: 1.1, bgcolor: "#faead9", color: "#914509", fontWeight: 850, "& .MuiChip-icon": { color: "#a64b0b" } }} /><Typography variant="h4" sx={{ fontWeight: 900, letterSpacing: "-.035em", color: "#202b38", fontSize: { xs: "1.65rem", md: "2.1rem" } }}>Ringkasan restoran</Typography><Typography sx={{ mt: .55, color: "#685f55" }}>{dateLabel} · Angka penjualan memakai tanggal operasional restoran.</Typography></Box><Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Chip icon={<AutorenewRoundedIcon />} label={refreshing ? "Memperbarui" : "Live · perbarui otomatis"} sx={{ bgcolor: "#eef7f1", color: "#28744f", fontWeight: 750, "& .MuiChip-icon": { color: "#28744f" } }} /><IconButton aria-label="Perbarui ringkasan" onClick={() => void refresh()} disabled={refreshing} sx={{ width: 42, height: 42, bgcolor: "#fff", border: "1px solid #eadfd3" }}>{refreshing ? <CircularProgress size={19} /> : <AutorenewRoundedIcon fontSize="small" />}</IconButton></Stack></Stack></CardContent>
      </Card>
      {error && <Alert severity="warning">{error}</Alert>}
      <Box sx={{ display: "flex", gap: .75, overflowX: "auto", p: .65, border: "1px solid #eee7df", borderRadius: 2.75, bgcolor: "#fff", alignSelf: "flex-start", maxWidth: "100%" }} role="tablist" aria-label="Bagian ringkasan">
        {tabs.map((tab) => <Button key={tab.value} role="tab" aria-selected={dashboardTab === tab.value} onClick={() => setDashboardTab(tab.value)} sx={{ minWidth: "max-content", px: 1.8, borderRadius: 2, fontWeight: 800, color: dashboardTab === tab.value ? "#fff" : "#655b50", bgcolor: dashboardTab === tab.value ? "#a64b0b" : "transparent", "&:hover": { bgcolor: dashboardTab === tab.value ? "#8f410d" : "#fff8ef" } }}>{tab.label}</Button>)}
      </Box>

      {dashboardTab === "overview" && <>
        <Box component="section" aria-label="Indikator utama hari ini" sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", lg: "repeat(4,minmax(0,1fr))" }, gap: 1.35 }}>
          {[
            { label: "Penjualan hari ini", value: money(data.salesToday), icon: <AttachMoneyRoundedIcon />, color: "#a64b0b", tint: "#faead9", helper: salesChangePercent === null ? "Belum ada transaksi kemarin untuk dibandingkan" : `${salesChange >= 0 ? "Naik" : "Turun"} ${Math.abs(salesChangePercent)}% dari kemarin` },
            { label: "Transaksi selesai", value: numberFormat.format(data.ordersToday), icon: <CheckCircleOutlineRoundedIcon />, color: "#28744f", tint: "#eaf5ef", helper: `${numberFormat.format(data.ordersToday - data.ordersYesterday)} dibanding kemarin` },
            { label: "Pesanan aktif", value: numberFormat.format(data.activeOrders), icon: <KitchenOutlinedIcon />, color: "#8b6710", tint: "#fff4d6", helper: "Perlu dipantau tim operasional" },
            { label: "Rata-rata transaksi", value: money(data.ordersToday > 0 ? data.salesToday / data.ordersToday : 0), icon: <TrendingUpRoundedIcon />, color: "#3f6981", tint: "#eaf3f8", helper: "Nilai penjualan per transaksi selesai" },
          ].map((item) => <Card key={item.label} elevation={0} sx={{ ...cardSx, minHeight: 145, transition: "transform .18s ease,box-shadow .18s ease", "&:hover": { transform: "translateY(-2px)", boxShadow: "0 12px 28px rgba(38,31,24,.07)" } }}><CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}><Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}><Typography variant="body2" sx={{ color: "#625b53", fontWeight: 750 }}>{item.label}</Typography><Avatar variant="rounded" sx={{ width: 38, height: 38, bgcolor: item.tint, color: item.color, borderRadius: 2 }}>{item.icon}</Avatar></Stack><Typography sx={{ mt: 1.2, color: "#202b38", fontWeight: 900, letterSpacing: "-.04em", fontSize: { xs: "1.25rem", sm: "1.7rem" }, lineHeight: 1.15 }}>{loading ? "—" : item.value}</Typography><Typography variant="caption" sx={{ display: "block", mt: .7, color: "#675f55", fontWeight: 650 }}>{loading ? "Mengambil data terbaru…" : item.helper}</Typography></CardContent></Card>)}
        </Box>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0,1.1fr) minmax(340px,.9fr)" }, gap: 1.5 }}>
          <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}><Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Tren penjualan</Typography><Typography variant="body2" color="text.secondary">7 hari terakhir · nilai bersih</Typography></Box><Chip size="small" icon={<TrendingUpRoundedIcon />} label={money(data.salesToday)} sx={{ bgcolor: "#faead9", color: "#914509", fontWeight: 850 }} /></Stack>{renderWeekChart()}<Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>Penjualan dicatat setelah pembayaran berhasil.</Typography></CardContent></Card>
          {renderRecentOrders()}
        </Box>
        <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}><Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1, mb: 2 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Menu paling diminati</Typography><Typography variant="body2" color="text.secondary">Jumlah item pada transaksi selesai · 30 hari terakhir</Typography></Box>{canViewMenu && <Button size="small" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("menu")}>Kelola menu</Button>}</Stack>{loading ? <CircularProgress size={20} /> : renderTopProducts(5)}{topProduct && <Alert severity="info" sx={{ mt: 2 }}>Menu terlaris saat ini adalah <b>{topProduct.name}</b> dengan {numberFormat.format(topProduct.quantity)} item terjual. Popularitas tidak selalu berarti margin tertinggi.</Alert>}</CardContent></Card>
      </>}

      {dashboardTab === "sales" && <>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", lg: "repeat(4,minmax(0,1fr))" }, gap: 1.35 }}>
          {[{ label: "Penjualan bersih", value: money(data.period.sales), icon: <AttachMoneyRoundedIcon />, tint: "#faead9", color: "#a64b0b" }, { label: "Transaksi selesai", value: numberFormat.format(data.period.orders), icon: <ReceiptLongOutlinedIcon />, tint: "#eaf3f8", color: "#3f6981" }, { label: "Rata-rata transaksi", value: money(periodAverage), icon: <TrendingUpRoundedIcon />, tint: "#eaf5ef", color: "#28744f" }, { label: "Pajak terkumpul", value: money(data.period.taxes), icon: <AttachMoneyRoundedIcon />, tint: "#fff4d6", color: "#8b6710" }].map((item) => <Card key={item.label} elevation={0} sx={cardSx}><CardContent sx={{ p: 2 }}><Avatar variant="rounded" sx={{ bgcolor: item.tint, color: item.color, borderRadius: 2 }}>{item.icon}</Avatar><Typography variant="body2" color="text.secondary" sx={{ mt: 1.3 }}>{item.label}</Typography><Typography variant="h5" sx={{ mt: .5, fontWeight: 900 }}>{loading ? "—" : item.value}</Typography><Typography variant="caption" color="text.secondary">30 hari terakhir</Typography></CardContent></Card>)}
        </Box>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0,1.2fr) minmax(300px,.8fr)" }, gap: 1.5 }}>
          <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}><Typography variant="h6" sx={{ fontWeight: 850 }}>Pergerakan penjualan</Typography><Typography variant="body2" color="text.secondary">Lihat hari ramai dan hari yang perlu dorongan promosi.</Typography>{renderWeekChart()}</CardContent></Card>
          <Card elevation={0} sx={cardSx}><CardContent sx={{ p: 2.5 }}><Typography variant="h6" sx={{ fontWeight: 850 }}>Rincian tagihan</Typography><Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Akumulasi dari transaksi selesai selama 30 hari.</Typography>{[{ label: "Pembayaran masuk", value: data.period.collected, color: "#28744f" }, { label: "Diskon", value: data.period.discounts, color: "#a64b0b" }, { label: "Biaya layanan", value: data.period.serviceCharges, color: "#3f6981" }, { label: "Pengembalian dana", value: data.period.refunds, color: "#ad3c32" }].map((row) => <Stack key={row.label} direction="row" sx={{ py: 1.1, justifyContent: "space-between", borderBottom: "1px solid #f0ece7" }}><Typography variant="body2" color="text.secondary">{row.label}</Typography><Typography sx={{ fontWeight: 850, color: row.color }}>{loading ? "—" : money(row.value)}</Typography></Stack>)}<Alert severity="info" sx={{ mt: 2 }}>Gunakan angka ini untuk membandingkan pemasukan, diskon, dan biaya yang ditanggung pelanggan.</Alert></CardContent></Card>
        </Box>
      </>}

      {dashboardTab === "menu" && <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, md: 2.75 } }}><Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1, mb: 2 }}><Box><Typography variant="h5" sx={{ fontWeight: 900 }}>Performa menu</Typography><Typography variant="body2" color="text.secondary">Menu dengan penjualan terbanyak dalam 30 hari terakhir.</Typography></Box>{canViewMenu && <Button variant="outlined" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("menu")}>Kelola menu</Button>}</Stack>{loading ? <CircularProgress size={20} /> : renderTopProducts(8)}{topProduct && <Alert severity="warning" sx={{ mt: 2 }}>Gunakan data ini bersama biaya resep dan harga jual. Ringkasan ini belum menghitung laba per menu.</Alert>}</CardContent></Card>}

      {dashboardTab === "operations" && <>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", md: "repeat(4,minmax(0,1fr))" }, gap: 1.35 }}>
          {[{ status: "pending", label: "Menunggu" }, { status: "confirmed", label: "Siap dimasak" }, { status: "preparing", label: "Sedang disiapkan" }, { status: "ready", label: "Siap disajikan" }].map((item) => <Card key={item.status} elevation={0} sx={cardSx}><CardContent sx={{ p: 2 }}><Typography variant="body2" color="text.secondary">{item.label}</Typography><Typography variant="h4" sx={{ mt: .8, fontWeight: 900 }}>{loading ? "—" : numberFormat.format(data.activeByStatus[item.status] ?? 0)}</Typography><Typography variant="caption" color="text.secondary">Pesanan aktif</Typography></CardContent></Card>)}
        </Box>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0,.8fr) minmax(0,1.2fr)" }, gap: 1.5 }}>
          <Card elevation={0} sx={cardSx}><CardContent sx={{ p: 2.5 }}><Typography variant="h6" sx={{ fontWeight: 850 }}>Komposisi layanan</Typography><Typography variant="body2" color="text.secondary">Transaksi selesai dalam 30 hari terakhir.</Typography>{[{ label: "Dine in", count: data.serviceMix.dineIn, tint: "#b45309" }, { label: "Takeaway", count: data.serviceMix.takeaway, tint: "#3f6981" }].map((item) => { const total = data.serviceMix.dineIn + data.serviceMix.takeaway; const ratio = total ? item.count / total * 100 : 0; return <Box key={item.label} sx={{ mt: 2 }}><Stack direction="row" sx={{ justifyContent: "space-between", mb: .7 }}><Typography variant="body2" sx={{ fontWeight: 750 }}>{item.label}</Typography><Typography variant="body2" sx={{ fontWeight: 850 }}>{numberFormat.format(item.count)} · {Math.round(ratio)}%</Typography></Stack><Box sx={{ height: 10, borderRadius: 99, bgcolor: "#f1ede8", overflow: "hidden" }}><Box sx={{ width: `${ratio}%`, height: "100%", bgcolor: item.tint, borderRadius: 99 }} /></Box></Box>; })}<Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>Pesanan aktif saat ini: {numberFormat.format(activeCount)}.</Typography></CardContent></Card>
          {renderRecentOrders()}
        </Box>
        <Stack direction="row" spacing={1}>{canOpenCashier && <Button variant="contained" startIcon={<PointOfSaleOutlinedIcon />} onClick={() => goTo("kasir")} sx={{ bgcolor: "#a64b0b" }}>Buka kasir</Button>}{canViewOrders && <Button variant="outlined" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("pesanan")}>Pantau pesanan</Button>}{canViewKitchen && <Button variant="outlined" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("dapur")}>Lihat dapur</Button>}</Stack>
      </>}

      {dashboardTab === "stock" && canViewInventory && <Card elevation={0} sx={cardSx}><CardContent sx={{ p: { xs: 2, md: 2.75 } }}><Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1, mb: 2 }}><Box><Typography variant="h5" sx={{ fontWeight: 900 }}>Perhatian stok</Typography><Typography variant="body2" color="text.secondary">Stok di bawah batas minimum, perlu ditinjau untuk pembelian berikutnya.</Typography></Box><Button variant="outlined" endIcon={<ArrowForwardRoundedIcon />} onClick={() => goTo("inventori")}>Buka inventori</Button></Stack>{loading ? <CircularProgress size={20} /> : data.lowStock.length === 0 ? <Alert severity="success">Semua stok terlacak berada di atas batas minimum.</Alert> : <Stack spacing={1}>{data.lowStock.map((item) => <Stack key={item.name} direction={{ xs: "column", sm: "row" }} sx={{ p: 1.5, border: "1px solid #eee7df", borderRadius: 2.5, alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1 }}><Stack direction="row" spacing={1.2} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: item.quantity <= 0 ? "#fff0ef" : "#fff5d8", color: item.quantity <= 0 ? "#ad3c32" : "#8b6710" }}><KitchenOutlinedIcon /></Avatar><Box><Typography sx={{ fontWeight: 850 }}>{item.name}</Typography><Typography variant="caption" color="text.secondary">Batas minimum {numberFormat.format(item.minimum)}</Typography></Box></Stack><Chip size="small" label={item.quantity <= 0 ? "Habis" : `Tersisa ${numberFormat.format(item.quantity)}`} color={item.quantity <= 0 ? "error" : "warning"} sx={{ fontWeight: 800 }} /></Stack>)}</Stack>}</CardContent></Card>}
    </Box>
  );
};

export default RestaurantOverview;







