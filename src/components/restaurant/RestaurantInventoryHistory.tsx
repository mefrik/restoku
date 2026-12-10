import { useEffect, useMemo, useState } from "react";
import { Alert, Box, Card, CardContent, Chip, CircularProgress, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from "@mui/material";
import { supabase } from "../../lib/supabase";
import { useListPagination } from "../common/useListPagination";

type UsageRow = { id: string; order_item_id: string; inventory_item_id: string | null; name: string; quantity_per_order: number; unit_cost: number; component_type: string; created_at: string; unit_symbol?: string };
type OrderItem = { id: string; order_id: string; menu_item_name: string; quantity: number };
type Order = { id: string; order_number: string; order_status: string; service_type: string; created_at: string; confirmed_at: string | null };
type OrderOption = { order_item_id: string; name: string; quantity: number };

const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const quantityFormat = (value: number) => value.toLocaleString("id-ID", { maximumFractionDigits: 4 });

const RestaurantInventoryHistory = ({ restaurantId }: { restaurantId: string }) => {
  const [rows, setRows] = useState<Array<{ usage: UsageRow; item: OrderItem; order: Order; selectedOptions: string }>>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setLoading(true); setError("");
      const [recipes, packaging] = await Promise.all([
        supabase.from("order_item_recipe_components").select("id, order_item_id, inventory_item_id, inventory_item_name, quantity_per_order, unit_cost, created_at").eq("restaurant_id", restaurantId).order("created_at", { ascending: false }).limit(1000),
        supabase.from("order_item_packaging").select("id, order_item_id, inventory_item_id, packaging_name, quantity, unit_cost, created_at").eq("restaurant_id", restaurantId).order("created_at", { ascending: false }).limit(1000),
      ]);
      if (recipes.error || packaging.error) { if (alive) { setError(recipes.error?.message ?? packaging.error?.message ?? "Gagal memuat histori inventori."); setLoading(false); } return; }
      const usageRows: UsageRow[] = [
        ...((recipes.data ?? []).map((row) => ({ id: row.id, order_item_id: row.order_item_id, inventory_item_id: row.inventory_item_id, name: row.inventory_item_name, quantity_per_order: Number(row.quantity_per_order), unit_cost: Number(row.unit_cost), component_type: "Stok resep" as const, created_at: row.created_at }))),
        ...((packaging.data ?? []).map((row) => ({ id: row.id, order_item_id: row.order_item_id, inventory_item_id: row.inventory_item_id, name: row.packaging_name, quantity_per_order: Number(row.quantity), unit_cost: Number(row.unit_cost), component_type: "Kemasan" as const, created_at: row.created_at }))),
      ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 1000);
      const itemIds = [...new Set(usageRows.map((row) => row.order_item_id))];
      const inventoryIds = [...new Set(usageRows.map((row) => row.inventory_item_id).filter((id): id is string => Boolean(id)))];
      const inventoryResult = inventoryIds.length ? await supabase.from("inventory_items").select("id,item_type,stock_unit_id").in("id", inventoryIds) : { data: [], error: null };
      if (inventoryResult.error) { if (alive) { setError(inventoryResult.error.message); setLoading(false); } return; }
      const typeByInventory = new Map((inventoryResult.data ?? []).map((row) => [row.id, ({ stock: "Stok", packaging: "Kemasan", operational_supply: "Perlengkapan operasional", equipment: "Peralatan" } as Record<string, string>)[row.item_type] ?? row.item_type]));
      const unitIds = [...new Set((inventoryResult.data ?? []).map((row) => row.stock_unit_id).filter(Boolean))];
      const unitsResult = unitIds.length ? await supabase.from("inventory_units").select("id,symbol").in("id", unitIds) : { data: [], error: null };
      if (unitsResult.error) { if (alive) { setError(unitsResult.error.message); setLoading(false); } return; }
      const unitByInventory = new Map((inventoryResult.data ?? []).map((row) => [row.id, (unitsResult.data ?? []).find((unit) => unit.id === row.stock_unit_id)?.symbol ?? ""]));
      if (!itemIds.length) { if (alive) { setRows([]); setLoading(false); } return; }
      const itemsResult = await supabase.from("order_items").select("id, order_id, menu_item_name, quantity").in("id", itemIds);
      if (itemsResult.error) { if (alive) { setError(itemsResult.error.message); setLoading(false); } return; }
      const itemRows = (itemsResult.data ?? []) as OrderItem[];
      const orderIds = [...new Set(itemRows.map((row) => row.order_id))];
      const [ordersResult, variantsResult, addonsResult] = await Promise.all([
        supabase.from("orders").select("id, order_number, order_status, service_type, created_at, confirmed_at").in("id", orderIds).not("confirmed_at", "is", null),
        supabase.from("order_item_variants").select("order_item_id, variant_name, quantity").in("order_item_id", itemIds),
        supabase.from("order_item_addons").select("order_item_id, addon_name, quantity").in("order_item_id", itemIds),
      ]);
      if (ordersResult.error) { if (alive) { setError(ordersResult.error.message); setLoading(false); } return; }
      const itemById = new Map(itemRows.map((row) => [row.id, row]));
      const orderById = new Map(((ordersResult.data ?? []) as Order[]).map((row) => [row.id, row]));
      const optionByItem = new Map<string, string[]>();
      const addOption = (option: OrderOption) => optionByItem.set(option.order_item_id, [...(optionByItem.get(option.order_item_id) ?? []), `${option.name}${Number(option.quantity) > 1 ? ` × ${Number(option.quantity).toLocaleString("id-ID")}` : ""}`]);
      (variantsResult.data ?? []).forEach((row) => addOption({ order_item_id: row.order_item_id, name: row.variant_name, quantity: Number(row.quantity) }));
      (addonsResult.data ?? []).forEach((row) => addOption({ order_item_id: row.order_item_id, name: row.addon_name, quantity: Number(row.quantity) }));
      const result = usageRows.flatMap((usage) => {
        const item = itemById.get(usage.order_item_id);
        const order = item ? orderById.get(item.order_id) : undefined;
        return item && order ? [{ usage: { ...usage, component_type: usage.inventory_item_id ? (typeByInventory.get(usage.inventory_item_id) ?? "Jenis tidak diketahui") : "Kemasan", unit_symbol: usage.inventory_item_id ? unitByInventory.get(usage.inventory_item_id) ?? "" : "" }, item, order, selectedOptions: optionByItem.get(item.id)?.join(", ") ?? "—" }] : [];
      });
      if (alive) { setRows(result); setLoading(false); }
    };
    void load();
    return () => { alive = false; };
  }, [restaurantId]);

  const visibleRows = useMemo(() => rows.filter(({ order }) => order.order_number.toLowerCase().includes(search.trim().toLowerCase())), [rows, search]);
  const { pageItems, controls: pagination } = useListPagination(visibleRows);
  return <Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3, overflow: "hidden" }}><CardContent sx={{ p: { xs: 1.75, sm: 2.5 } }}>
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", mb: 2 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Riwayat pemakaian inventori</Typography><Typography variant="body2" color="text.secondary">Telusuri stok dan kemasan yang digunakan di setiap pesanan.</Typography></Box><Chip size="small" label={`${visibleRows.length.toLocaleString("id-ID")} komponen`} sx={{ alignSelf: { xs: "flex-start", sm: "center" }, bgcolor: "#f8e8d7", color: "#8f410d", fontWeight: 800 }} /></Stack>
    <TextField fullWidth size="small" label="Cari nomor order" placeholder="Contoh: INV-20261201220927-008" value={search} onChange={(event) => setSearch(event.target.value)} sx={{ mb: 2, "& .MuiOutlinedInput-root": { borderRadius: 2.25, bgcolor: "#fff" } }} />
    {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    {loading ? <Box sx={{ py: 7, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : !visibleRows.length ? <Typography color="text.secondary" sx={{ textAlign: "center", py: 6 }}>{rows.length ? "Tidak ada pemakaian untuk nomor order ini." : "Belum ada histori pemakaian stok atau kemasan."}</Typography> : <TableContainer sx={{ border: "1px solid #eee7df", borderRadius: 2.5 }}><Table size="small" sx={{ minWidth: 1050 }}><TableHead><TableRow sx={{ bgcolor: "#faf8f5" }}><TableCell sx={{ fontWeight: 800 }}>Waktu</TableCell><TableCell sx={{ fontWeight: 800 }}>No. order</TableCell><TableCell sx={{ fontWeight: 800 }}>Menu</TableCell><TableCell sx={{ fontWeight: 800 }}>Varian / add-on</TableCell><TableCell sx={{ fontWeight: 800 }}>Jenis inventori</TableCell><TableCell sx={{ fontWeight: 800 }}>Nama</TableCell><TableCell align="right" sx={{ fontWeight: 800 }}>Terpakai</TableCell><TableCell align="right" sx={{ fontWeight: 800 }}>Biaya</TableCell></TableRow></TableHead><TableBody>{pageItems.map(({ usage, item, order, selectedOptions }) => {
      const quantity = Number(usage.quantity_per_order) * Number(item.quantity);
      const unitSymbol = usage.unit_symbol ?? "";
      const quantityLabel = `${quantityFormat(quantity)}${unitSymbol ? ` ${unitSymbol}` : ""}`;
      return <TableRow key={`${usage.component_type}-${usage.id}`} hover><TableCell sx={{ whiteSpace: "nowrap" }}>{new Date(order.confirmed_at ?? order.created_at).toLocaleString("id-ID")}</TableCell><TableCell sx={{ fontWeight: 800, color: "#8f410d", whiteSpace: "nowrap" }}>{order.order_number}</TableCell><TableCell><Typography variant="body2" sx={{ fontWeight: 750 }}>{item.menu_item_name}</Typography><Typography variant="caption" color="text.secondary">{Number(item.quantity).toLocaleString("id-ID")} porsi</Typography></TableCell><TableCell sx={{ maxWidth: 190 }}>{selectedOptions}</TableCell><TableCell><Chip size="small" label={usage.component_type} variant="outlined" sx={{ fontWeight: 650 }} /></TableCell><TableCell sx={{ fontWeight: 700 }}>{usage.name}</TableCell><TableCell align="right" sx={{ whiteSpace: "nowrap", fontWeight: 750 }}>{quantityLabel}</TableCell><TableCell align="right" sx={{ whiteSpace: "nowrap", fontWeight: 800 }}>{money(quantity * Number(usage.unit_cost))}</TableCell></TableRow>;
    })}</TableBody></Table></TableContainer>}{pagination}
    <Stack direction="row" sx={{ mt: 1.5, justifyContent: "space-between" }}><Typography variant="caption" color="text.secondary">Menampilkan hingga 1.000 komponen terbaru.</Typography><Typography variant="caption" color="text.secondary">{visibleRows.length.toLocaleString("id-ID")} baris</Typography></Stack>
  </CardContent></Card>;
};

export default RestaurantInventoryHistory;
