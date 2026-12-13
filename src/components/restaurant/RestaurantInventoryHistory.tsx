import { useEffect, useMemo, useState } from "react";
import { Box, Card, CardContent, Chip, CircularProgress, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tab, Tabs, TextField, Typography } from "@mui/material";
import { supabase } from "../../lib/supabase";
import { useListPagination } from "../common/useListPagination";
import FeedbackSnackbar from "../common/FeedbackSnackbar";

type UsageRow = { id: string; order_item_id: string; inventory_item_id: string | null; name: string; quantity_per_order: number; unit_cost: number; component_type: string; created_at: string; unit_symbol?: string };
type OrderItem = { id: string; order_id: string; menu_item_name: string; quantity: number };
type Order = { id: string; order_number: string; service_order_number: string; order_status: string; service_type: string; created_at: string; confirmed_at: string | null };
type OrderOption = { order_item_id: string; name: string; quantity: number };
type StockMovement = { id: string; inventory_item_id: string; movement_type: string; quantity_change: number; unit_cost: number; total_cost: number; reference_type: string | null; reference_id: string | null; notes: string | null; created_at: string; item_name: string; unit_symbol: string; order_number: string; service_order_number: string };

const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const quantityFormat = (value: number) => value.toLocaleString("id-ID", { maximumFractionDigits: 4 });
const movementSource = (row: StockMovement) => {
  const source = row.reference_type === "purchase_receipt" ? "Pembelian stok"
    : row.reference_type === "order_cancellation" ? "Cancel order"
      : row.reference_type === "order" ? "Orderan"
        : row.reference_type === "stocktake" || row.movement_type === "stocktake" ? "Penyesuaian stok opname"
          : row.reference_type === "stock_adjustment" ? "Penyesuaian stok"
            : row.movement_type === "initial_stock" ? "Stok awal"
              : row.movement_type === "return" ? "Pengembalian stok"
                : row.movement_type === "waste" ? "Stok terbuang"
                  : row.movement_type === "transfer_in" || row.movement_type === "transfer_out" ? "Transfer stok"
                    : "Penyesuaian stok";
  return row.service_order_number || row.order_number ? `${source} · ${row.service_order_number || row.order_number}` : source;
};

const RestaurantInventoryHistory = ({ restaurantId }: { restaurantId: string }) => {
  const [rows, setRows] = useState<Array<{ usage: UsageRow; item: OrderItem; order: Order; selectedOptions: string }>>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"usage" | "movement">("usage");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setLoading(true); setError("");
      const [recipes, packaging, movementResult] = await Promise.all([
        supabase.from("order_item_recipe_components").select("id, order_item_id, inventory_item_id, inventory_item_name, quantity_per_order, unit_cost, created_at").eq("restaurant_id", restaurantId).order("created_at", { ascending: false }).limit(1000),
        supabase.from("order_item_packaging").select("id, order_item_id, inventory_item_id, packaging_name, quantity, unit_cost, created_at").eq("restaurant_id", restaurantId).order("created_at", { ascending: false }).limit(1000),
        supabase.from("inventory_stock_movements").select("id, inventory_item_id, movement_type, quantity_change, unit_cost, total_cost, reference_type, reference_id, notes, created_at").eq("restaurant_id", restaurantId).order("created_at", { ascending: false }).limit(1000),
      ]);
      if (recipes.error || packaging.error || movementResult.error) { if (alive) { setError(recipes.error?.message ?? packaging.error?.message ?? movementResult.error?.message ?? "Gagal memuat histori inventori."); setLoading(false); } return; }
      const movementData = (movementResult.data ?? []) as Array<Omit<StockMovement, "item_name" | "unit_symbol" | "order_number" | "service_order_number">>;
      const usageRows: UsageRow[] = [
        ...((recipes.data ?? []).map((row) => ({ id: row.id, order_item_id: row.order_item_id, inventory_item_id: row.inventory_item_id, name: row.inventory_item_name, quantity_per_order: Number(row.quantity_per_order), unit_cost: Number(row.unit_cost), component_type: "Stok resep" as const, created_at: row.created_at }))),
        ...((packaging.data ?? []).map((row) => ({ id: row.id, order_item_id: row.order_item_id, inventory_item_id: row.inventory_item_id, name: row.packaging_name, quantity_per_order: Number(row.quantity), unit_cost: Number(row.unit_cost), component_type: "Kemasan" as const, created_at: row.created_at }))),
      ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 1000);
      const itemIds = [...new Set(usageRows.map((row) => row.order_item_id))];
      const inventoryIds = [...new Set([...usageRows.map((row) => row.inventory_item_id), ...movementData.map((row) => row.inventory_item_id)].filter((id): id is string => Boolean(id)))];
      const inventoryResult = inventoryIds.length ? await supabase.from("inventory_items").select("id,name,item_type,stock_unit_id").in("id", inventoryIds) : { data: [], error: null };
      if (inventoryResult.error) { if (alive) { setError(inventoryResult.error.message); setLoading(false); } return; }
      const typeByInventory = new Map((inventoryResult.data ?? []).map((row) => [row.id, ({ stock: "Bahan Baku", packaging: "Kemasan", operational_supply: "Perlengkapan operasional", equipment: "Peralatan" } as Record<string, string>)[row.item_type] ?? row.item_type]));
      const unitIds = [...new Set((inventoryResult.data ?? []).map((row) => row.stock_unit_id).filter(Boolean))];
      const unitsResult = unitIds.length ? await supabase.from("inventory_units").select("id,symbol").in("id", unitIds) : { data: [], error: null };
      if (unitsResult.error) { if (alive) { setError(unitsResult.error.message); setLoading(false); } return; }
      const unitByInventory = new Map((inventoryResult.data ?? []).map((row) => [row.id, (unitsResult.data ?? []).find((unit) => unit.id === row.stock_unit_id)?.symbol ?? ""]));
      const movementOrderIds = [...new Set(movementData.filter((row) => row.reference_type === "order" || row.reference_type === "order_cancellation").map((row) => row.reference_id).filter((id): id is string => Boolean(id)))];
      const movementOrdersResult = movementOrderIds.length ? await supabase.from("orders").select("id,order_number,service_order_number").in("id", movementOrderIds) : { data: [], error: null };
      if (movementOrdersResult.error) { if (alive) { setError(movementOrdersResult.error.message); setLoading(false); } return; }
      const movementOrderById = new Map((movementOrdersResult.data ?? []).map((order) => [order.id, order]));
      const inventoryById = new Map((inventoryResult.data ?? []).map((item) => [item.id, item]));
      const enrichedMovements: StockMovement[] = movementData.map((row) => { const order = row.reference_id ? movementOrderById.get(row.reference_id) : undefined; return { ...row, quantity_change: Number(row.quantity_change), unit_cost: Number(row.unit_cost), total_cost: Number(row.total_cost), item_name: inventoryById.get(row.inventory_item_id)?.name ?? "Item inventori", unit_symbol: unitByInventory.get(row.inventory_item_id) ?? "", order_number: order?.order_number ?? "", service_order_number: order?.service_order_number ?? "" }; });
      if (!itemIds.length) { if (alive) { setRows([]); setMovements(enrichedMovements); setLoading(false); } return; }
      const itemsResult = await supabase.from("order_items").select("id, order_id, menu_item_name, quantity").in("id", itemIds);
      if (itemsResult.error) { if (alive) { setError(itemsResult.error.message); setLoading(false); } return; }
      const itemRows = (itemsResult.data ?? []) as OrderItem[];
      const orderIds = [...new Set(itemRows.map((row) => row.order_id))];
      const [ordersResult, variantsResult, addonsResult] = await Promise.all([
        supabase.from("orders").select("id, order_number, service_order_number, order_status, service_type, created_at, confirmed_at").in("id", orderIds).not("confirmed_at", "is", null),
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
      if (alive) { setRows(result); setMovements(enrichedMovements); setLoading(false); }
    };
    void load();
    return () => { alive = false; };
  }, [restaurantId]);

  const visibleRows = useMemo(() => rows.filter(({ order }) => `${order.service_order_number} ${order.order_number}`.toLowerCase().includes(search.trim().toLowerCase())), [rows, search]);
  const visibleMovements = useMemo(() => movements.filter((row) => `${row.service_order_number} ${row.order_number} ${row.notes ?? ""} ${row.item_name} ${movementSource({ ...row, order_number: row.service_order_number || row.order_number })}`.toLowerCase().includes(search.trim().toLowerCase())), [movements, search]);
  const { pageItems, controls: pagination } = useListPagination(visibleRows);
  const { pageItems: movementPageItems, controls: movementPagination } = useListPagination(visibleMovements);
  return <Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3, overflow: "hidden" }}><CardContent sx={{ p: { xs: 1.75, sm: 2.5 } }}>
    <TextField fullWidth size="small" label="Cari histori stok" placeholder="Nomor order, sumber, atau nama stok" value={search} onChange={(event) => setSearch(event.target.value)} sx={{ mb: 2, "& .MuiOutlinedInput-root": { borderRadius: 2.25, bgcolor: "#fff" } }} />
    <FeedbackSnackbar open={Boolean(error)} severity="error" message={error} onClose={() => setError("")} />
    <Tabs value={activeTab} onChange={(_, value: "usage" | "movement") => setActiveTab(value)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2, borderBottom: "1px solid #eee7df", "& .MuiTab-root": { minHeight: 46, textTransform: "none", fontWeight: 750 } }}>
      <Tab value="usage" label="Riwayat pemakaian inventori" />
      <Tab value="movement" label="Pergerakan stok" />
    </Tabs>
    {activeTab === "movement" && <Box sx={{ mb: 1 }}>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Pergerakan stok masuk dan keluar beserta sumber transaksinya.</Typography>
      {!visibleMovements.length ? <Typography color="text.secondary" sx={{ textAlign: "center", py: 4 }}>Belum ada pergerakan stok untuk pencarian ini.</Typography> : <TableContainer sx={{ border: "1px solid #eee7df", borderRadius: 2.5 }}><Table size="small" sx={{ minWidth: 850 }}><TableHead><TableRow sx={{ bgcolor: "#faf8f5" }}><TableCell sx={{ fontWeight: 800 }}>Waktu</TableCell><TableCell sx={{ fontWeight: 800 }}>Status</TableCell><TableCell sx={{ fontWeight: 800 }}>Sumber</TableCell><TableCell sx={{ fontWeight: 800 }}>Nama stok</TableCell><TableCell align="right" sx={{ fontWeight: 800 }}>Jumlah</TableCell><TableCell align="right" sx={{ fontWeight: 800 }}>Biaya</TableCell></TableRow></TableHead><TableBody>{movementPageItems.map((row) => {
        const isIn = row.quantity_change > 0;
        const quantity = `${quantityFormat(Math.abs(row.quantity_change))}${row.unit_symbol ? ` ${row.unit_symbol}` : ""}`;
        return <TableRow key={row.id} hover><TableCell sx={{ whiteSpace: "nowrap" }}>{new Date(row.created_at).toLocaleString("id-ID")}</TableCell><TableCell><Chip size="small" label={isIn ? "In" : "Out"} sx={{ minWidth: 54, fontWeight: 800, bgcolor: isIn ? "#e8f5ed" : "#fff0ed", color: isIn ? "#247443" : "#b33b2e" }} /></TableCell><TableCell sx={{ fontWeight: 700 }}>{movementSource(row)}</TableCell><TableCell sx={{ fontWeight: 700 }}>{row.item_name}</TableCell><TableCell align="right" sx={{ whiteSpace: "nowrap", fontWeight: 750 }}>{quantity}</TableCell><TableCell align="right" sx={{ whiteSpace: "nowrap", fontWeight: 800 }}>{money(row.total_cost)}</TableCell></TableRow>;
      })}</TableBody></Table></TableContainer>}{movementPagination}
    </Box>
    }
    {activeTab === "usage" && <Box>
    <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Telusuri stok dan kemasan yang digunakan di setiap pesanan.</Typography>
    {loading ? <Box sx={{ py: 7, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : !visibleRows.length ? <Typography color="text.secondary" sx={{ textAlign: "center", py: 6 }}>{rows.length ? "Tidak ada pemakaian untuk nomor order ini." : "Belum ada histori pemakaian stok atau kemasan."}</Typography> : <TableContainer sx={{ border: "1px solid #eee7df", borderRadius: 2.5 }}><Table size="small" sx={{ minWidth: 1050 }}><TableHead><TableRow sx={{ bgcolor: "#faf8f5" }}><TableCell sx={{ fontWeight: 800 }}>Waktu</TableCell><TableCell sx={{ fontWeight: 800 }}>No. order</TableCell><TableCell sx={{ fontWeight: 800 }}>Menu</TableCell><TableCell sx={{ fontWeight: 800 }}>Varian / add-on</TableCell><TableCell sx={{ fontWeight: 800 }}>Jenis inventori</TableCell><TableCell sx={{ fontWeight: 800 }}>Nama</TableCell><TableCell align="right" sx={{ fontWeight: 800 }}>Terpakai</TableCell><TableCell align="right" sx={{ fontWeight: 800 }}>Biaya</TableCell></TableRow></TableHead><TableBody>{pageItems.map(({ usage, item, order, selectedOptions }) => {
      const quantity = Number(usage.quantity_per_order) * Number(item.quantity);
      const unitSymbol = usage.unit_symbol ?? "";
      const quantityLabel = `${quantityFormat(quantity)}${unitSymbol ? ` ${unitSymbol}` : ""}`;
      return <TableRow key={`${usage.component_type}-${usage.id}`} hover><TableCell sx={{ whiteSpace: "nowrap" }}>{new Date(order.confirmed_at ?? order.created_at).toLocaleString("id-ID")}</TableCell><TableCell sx={{ fontWeight: 800, color: "#8f410d", whiteSpace: "nowrap" }} title={order.order_number}>{order.service_order_number}</TableCell><TableCell><Typography variant="body2" sx={{ fontWeight: 750 }}>{item.menu_item_name}</Typography><Typography variant="caption" color="text.secondary">{Number(item.quantity).toLocaleString("id-ID")} porsi</Typography></TableCell><TableCell sx={{ maxWidth: 190 }}>{selectedOptions}</TableCell><TableCell><Chip size="small" label={usage.component_type} variant="outlined" sx={{ fontWeight: 650 }} /></TableCell><TableCell sx={{ fontWeight: 700 }}>{usage.name}</TableCell><TableCell align="right" sx={{ whiteSpace: "nowrap", fontWeight: 750 }}>{quantityLabel}</TableCell><TableCell align="right" sx={{ whiteSpace: "nowrap", fontWeight: 800 }}>{money(quantity * Number(usage.unit_cost))}</TableCell></TableRow>;
    })}</TableBody></Table></TableContainer>}{pagination}
    <Stack direction="row" sx={{ mt: 1.5, justifyContent: "space-between" }}><Typography variant="caption" color="text.secondary">Menampilkan hingga 1.000 komponen terbaru.</Typography><Typography variant="caption" color="text.secondary">{visibleRows.length.toLocaleString("id-ID")} baris</Typography></Stack>
    </Box>}
  </CardContent></Card>;
};

export default RestaurantInventoryHistory;
