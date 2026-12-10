import { useEffect, useMemo, useState } from "react";
import { Box, Button, Card, CardContent, CircularProgress, Divider, MenuItem, Select, Stack, Typography } from "@mui/material";
import AssessmentOutlinedIcon from "@mui/icons-material/AssessmentOutlined";
import { supabase } from "../../lib/supabase";
import FeedbackSnackbar from "../common/FeedbackSnackbar";

type DailySale = { sales_date: string; completed_orders: number; gross_sales: number; discounts: number; taxes: number; service_charges: number; net_sales: number; collected_payments: number; refunds: number };
type TopItem = { menu_item_id: string; menu_item_name: string; quantity_sold: number; gross_item_sales: number; order_count: number };
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

const RestaurantReports = ({ restaurantId }: { restaurantId: string }) => {
  const [days, setDays] = useState(7);
  const [sales, setSales] = useState<DailySale[]>([]);
  const [topItems, setTopItems] = useState<TopItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = async () => {
    setLoading(true); setError("");
    const from = new Date(); from.setDate(from.getDate() - days + 1);
    const [salesResult, itemsResult] = await Promise.all([
      supabase.from("v_daily_sales").select("sales_date, completed_orders, gross_sales, discounts, taxes, service_charges, net_sales, collected_payments, refunds").eq("restaurant_id", restaurantId).gte("sales_date", from.toISOString().slice(0, 10)).order("sales_date", { ascending: true }),
      supabase.from("v_top_selling_menu_items").select("menu_item_id, menu_item_name, quantity_sold, gross_item_sales, order_count").eq("restaurant_id", restaurantId).order("quantity_sold", { ascending: false }).limit(8),
    ]);
    if (salesResult.error || itemsResult.error) setError(salesResult.error?.message ?? itemsResult.error?.message ?? "Laporan gagal dimuat.");
    setSales(salesResult.data ?? []); setTopItems(itemsResult.data ?? []); setLoading(false);
  };
  useEffect(() => { void load(); }, [restaurantId, days]);
  const totals = useMemo(() => sales.reduce((sum, day) => ({ orders: sum.orders + Number(day.completed_orders), sales: sum.sales + Number(day.net_sales), payments: sum.payments + Number(day.collected_payments), refunds: sum.refunds + Number(day.refunds) }), { orders: 0, sales: 0, payments: 0, refunds: 0 }), [sales]);
  const maxSales = Math.max(1, ...sales.map((day) => Number(day.net_sales)));
  return <Box>
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, mb: 3 }}><Stack direction="row" spacing={1}><Select size="small" value={days} onChange={(event) => setDays(Number(event.target.value))}><MenuItem value={7}>7 hari</MenuItem><MenuItem value={30}>30 hari</MenuItem><MenuItem value={90}>90 hari</MenuItem></Select><Button variant="outlined" onClick={() => void load()}>Muat ulang</Button></Stack></Stack>
    <FeedbackSnackbar open={Boolean(error)} severity="error" message={error} onClose={() => setError("")} />
    {loading ? <Box sx={{ py: 9, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : <>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", xl: "repeat(4, minmax(0, 1fr))" }, gap: 1.5, mb: 2.5 }}>{[{ label: "Penjualan bersih", value: money(totals.sales) }, { label: "Pesanan selesai", value: totals.orders.toLocaleString("id-ID") }, { label: "Pembayaran masuk", value: money(totals.payments) }, { label: "Pengembalian dana", value: money(totals.refunds) }].map((item) => <Card key={item.label} elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent><Typography variant="body2" color="text.secondary">{item.label}</Typography><Typography variant="h5" sx={{ mt: 1, fontWeight: 850, color: "#17283f" }}>{item.value}</Typography></CardContent></Card>)}</Box>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.35fr) minmax(320px, .8fr)" }, gap: 2.5 }}>
        <Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}><Typography variant="h6" sx={{ fontWeight: 850 }}>Penjualan per hari</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .4 }}>Nilai bersih per tanggal operasional restoran.</Typography>{!sales.length ? <Box sx={{ py: 7, textAlign: "center" }}><AssessmentOutlinedIcon sx={{ fontSize: 40, color: "#94a3b8" }} /><Typography sx={{ mt: 1, fontWeight: 750 }}>Belum ada penjualan di periode ini</Typography><Typography variant="body2" color="text.secondary">Selesaikan pesanan untuk mulai mengisi laporan.</Typography></Box> : <Stack spacing={1.6} sx={{ mt: 3 }}>{sales.map((day) => <Box key={day.sales_date} sx={{ display: "grid", gridTemplateColumns: "94px minmax(0,1fr) auto", alignItems: "center", gap: 1.5 }}><Typography variant="body2" color="text.secondary">{new Date(`${day.sales_date}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}</Typography><Box sx={{ height: 12, bgcolor: "#FDF1E7", borderRadius: 9, overflow: "hidden" }}><Box sx={{ height: "100%", width: `${(Number(day.net_sales) / maxSales) * 100}%`, bgcolor: "#B45309", borderRadius: 9, minWidth: Number(day.net_sales) > 0 ? 4 : 0 }} /></Box><Typography variant="body2" sx={{ fontWeight: 750, textAlign: "right" }}>{money(Number(day.net_sales))}</Typography></Box>)}</Stack> }</CardContent></Card>
        <Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}><Typography variant="h6" sx={{ fontWeight: 850 }}>Menu terlaris</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .4, mb: 2 }}>Produk dengan jumlah terjual terbanyak.</Typography>{!topItems.length ? <Typography color="text.secondary" variant="body2" sx={{ py: 4, textAlign: "center" }}>Data menu terlaris akan muncul setelah ada transaksi.</Typography> : <Stack divider={<Divider flexItem />} spacing={1.5}>{topItems.map((item, index) => <Stack key={item.menu_item_id} direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Box sx={{ width: 30, height: 30, flexShrink: 0, borderRadius: 1.5, bgcolor: index === 0 ? "#FDF1E7" : "#f8fafc", color: index === 0 ? "#B45309" : "#64748b", display: "grid", placeItems: "center", fontSize: 13, fontWeight: 850 }}>{index + 1}</Box><Box sx={{ flexGrow: 1, minWidth: 0 }}><Typography variant="body2" sx={{ fontWeight: 750 }} noWrap>{item.menu_item_name}</Typography><Typography variant="caption" color="text.secondary">{Number(item.order_count)} pesanan</Typography></Box><Box sx={{ textAlign: "right" }}><Typography variant="body2" sx={{ fontWeight: 800 }}>{Number(item.quantity_sold).toLocaleString("id-ID")}</Typography><Typography variant="caption" color="text.secondary">terjual</Typography></Box></Stack>)}</Stack>}</CardContent></Card>
      </Box>
    </>}
  </Box>;
};
export default RestaurantReports;



