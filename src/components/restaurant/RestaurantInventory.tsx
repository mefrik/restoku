import { useEffect, useMemo, useState } from "react";
import {
  Alert, Avatar, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog,
  DialogActions, DialogContent, DialogTitle, FormControl, InputLabel, MenuItem,
  Paper, Select, Stack, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, TextField, Typography, IconButton,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../contexts/AuthContext";
import { useListPagination } from "../common/useListPagination";
import { generateSkuPrefix, makeMenuSku } from "../../lib/sku";
import { InputAdornment, Tooltip } from "@mui/material";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import RestaurantPurchasing from "./RestaurantPurchasing";
import RestaurantTabs from "./RestaurantTabs";
import RestaurantInventoryHistory from "./RestaurantInventoryHistory";
import RestaurantStocktakes from "./RestaurantStocktakes";

type Unit = { id: string; name: string; symbol: string };
type Item = { id: string; name: string; item_type: string; stock_unit_id: string; sku: string | null; minimum_stock: number; reorder_quantity: number | null; is_active: boolean };
type Balance = { inventory_item_id: string; quantity_on_hand: number; average_unit_cost: number };
const types = [
  { value: "stock", label: "Stok" },
  { value: "packaging", label: "Kemasan" },
  { value: "operational_supply", label: "Perlengkapan operasional" },
  { value: "equipment", label: "Peralatan" },
];
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

const RestaurantInventory = ({
  restaurantId,
  permissionCodes,
  isOwner,
}: {
  restaurantId: string;
  permissionCodes: string[];
  isOwner: boolean;
}) => {
  const { user } = useAuth();
  const canViewStock =
    isOwner ||
    permissionCodes.some((code) =>
      ["inventory.view", "inventory.stock.view"].includes(code),
    );
  const canUpdateInventory = isOwner || permissionCodes.includes("inventory.update");
  const canViewPurchases =
    isOwner || permissionCodes.includes("inventory.purchase.view");
  const canViewStocktakes = isOwner || permissionCodes.includes("inventory.stocktake.view");
  const canCreateStocktakes = isOwner || permissionCodes.includes("inventory.stocktake.create");
  const canCompleteStocktakes = isOwner || permissionCodes.includes("inventory.stocktake.complete");
  const [items, setItems] = useState<Item[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [itemDialog, setItemDialog] = useState(false);
  const [editingSkuItem, setEditingSkuItem] = useState<Item | null>(null);
  const [skuEditDialog, setSkuEditDialog] = useState(false);
  const [skuLocked, setSkuLocked] = useState(false);
  const [stockDialog, setStockDialog] = useState<Item | null>(null);
  const [purchaseCreateRequest, setPurchaseCreateRequest] = useState(0);
  const [stocktakeCreateRequest, setStocktakeCreateRequest] = useState(0);
  const [notice, setNotice] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [itemName, setItemName] = useState("");
  const [itemType, setItemType] = useState("stock");
  const [unitId, setUnitId] = useState("");
  const [minimumStock, setMinimumStock] = useState("0");
  const [sku, setSku] = useState("");
  const [stockQuantity, setStockQuantity] = useState("");
  const [stockNote, setStockNote] = useState("");
  const [tab, setTab] = useState(canViewStock ? "stock" : canViewStocktakes ? "stocktakes" : "purchases");

  const load = async () => {
    if (!canViewStock) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [itemsResult, unitsResult, balancesResult] = await Promise.all([
      supabase.from("inventory_items").select("id, name, item_type, stock_unit_id, sku, minimum_stock, reorder_quantity, is_active").eq("restaurant_id", restaurantId).eq("is_active", true).order("name"),
      supabase.from("inventory_units").select("id, name, symbol").eq("is_active", true).order("sort_order"),
      supabase.from("inventory_stock_balances").select("inventory_item_id, quantity_on_hand, average_unit_cost").eq("restaurant_id", restaurantId),
    ]);
    const error = itemsResult.error ?? unitsResult.error ?? balancesResult.error;
    if (error) setNotice({ message: error.message, type: "error" });
    if (!itemsResult.error) setItems(itemsResult.data ?? []);
    if (!unitsResult.error) setUnits(unitsResult.data ?? []);
    if (!balancesResult.error) setBalances(balancesResult.data ?? []);
    setLoading(false);
  };
  useEffect(() => { void load(); }, [restaurantId, canViewStock]);

  const balanceFor = (itemId: string) => balances.find((balance) => balance.inventory_item_id === itemId);
  const unitFor = (unitIdValue: string) => units.find((unit) => unit.id === unitIdValue);
  const visibleItems = useMemo(() => items.filter((item) => {
    const stock = Number(balanceFor(item.id)?.quantity_on_hand ?? 0);
    const low = stock <= Number(item.minimum_stock);
    return `${item.name} ${item.sku ?? ""}`.toLowerCase().includes(query.toLowerCase()) && (filter === "all" || (filter === "low" ? low : item.item_type === filter));
  }), [items, balances, query, filter]);
  const { pageItems: pagedItems, controls: pagination } = useListPagination(visibleItems);
  const lowCount = items.filter((item) => Number(balanceFor(item.id)?.quantity_on_hand ?? 0) <= Number(item.minimum_stock)).length;

  const createItem = async () => {
    if (!user || !itemName.trim() || !unitId) return;
    setSaving(true);
    const generatedSku = makeMenuSku(generateSkuPrefix(itemName, items.map((item) => item.sku)));
    const { error } = await supabase.from("inventory_items").insert({ restaurant_id: restaurantId, item_type: itemType, name: itemName.trim(), sku: sku.trim() || generatedSku, stock_unit_id: unitId, minimum_stock: Number(minimumStock) || 0, is_stock_tracked: true, created_by: user.id });
    if (error) setNotice({ message: error.message, type: "error" });
    else { setNotice({ message: "Stok berhasil ditambahkan.", type: "success" }); setItemDialog(false); setItemName(""); setSku(""); setMinimumStock("0"); await load(); }
    setSaving(false);
  };

  const editStockSku = async (item: Item) => {
    const { count, error } = await supabase.from("inventory_stock_movements").select("id", { count: "exact", head: true }).eq("restaurant_id", restaurantId).eq("inventory_item_id", item.id);
    setEditingSkuItem(item);
    setItemName(item.name);
    setSku(item.sku ?? "");
    setSkuLocked(Boolean(error) || (count ?? 0) > 0);
    setSkuEditDialog(true);
  };

  const saveExistingStockSku = async () => {
    if (!editingSkuItem) return;
    setSaving(true);
    const { error } = await supabase.from("inventory_items").update({ sku: sku.trim() || null }).eq("id", editingSkuItem.id).eq("restaurant_id", restaurantId);
    if (error) setNotice({ message: error.message, type: "error" });
    else { setNotice({ message: "SKU stok berhasil diperbarui.", type: "success" }); setSkuEditDialog(false); setEditingSkuItem(null); await load(); }
    setSaving(false);
  };

  const addStock = async () => {
    if (!user || !stockDialog || stockQuantity === "" || Number(stockQuantity) < 0) return;
    setSaving(true);
    const quantity = Number(stockQuantity);
    const { data: adjustmentId, error } = await supabase.rpc("create_inventory_stock_adjustment", { p_restaurant_id: restaurantId, p_inventory_item_id: stockDialog.id, p_quantity_after: quantity, p_reason: "Koreksi saldo fisik", p_adjustment_type: "correction", p_notes: stockNote.trim() || null });
    if (error || !adjustmentId) setNotice({ message: error?.message ?? "Penyesuaian stok gagal dibuat.", type: "error" });
    else {
      const { error: approvalError } = await supabase.rpc("approve_inventory_stock_adjustment", { p_adjustment_id: adjustmentId });
      if (approvalError) setNotice({ message: `Draft stok dibuat tetapi belum disetujui: ${approvalError.message}`, type: "error" });
      else { setNotice({ message: `Saldo ${stockDialog.name} berhasil dikoreksi.`, type: "success" }); setStockDialog(null); setStockQuantity(""); setStockNote(""); }
      await load();
    }
    setSaving(false);
  };

  const stockValue = balances.reduce((sum, balance) => sum + Number(balance.quantity_on_hand) * Number(balance.average_unit_cost), 0);
  const bannerContent = tab === "stock"
    ? { title: "Stok", description: "Lihat saldo, stok menipis, dan koreksi stok stok.", action: canViewStock ? "Tambah Stok" : null, onAction: () => setItemDialog(true) }
    : tab === "history"
      ? { title: "Histori Stok", description: "Telusuri pemakaian stok dan kemasan dari setiap pesanan.", action: null, onAction: () => undefined }
      : tab === "stocktakes"
        ? { title: "Stok opname", description: "Cocokkan hitungan fisik dengan saldo sistem dan terapkan selisihnya.", action: canCreateStocktakes ? "Mulai stok opname" : null, onAction: () => setStocktakeCreateRequest((value) => value + 1) }
        : { title: "Pembelian Stok", description: "Catat pembelian, pemasok, dan penerimaan barang ke stok.", action: canViewPurchases ? "Buat pembelian" : null, onAction: () => setPurchaseCreateRequest((value) => value + 1) };
  return <Box>
    <Box sx={{ mb: 2.25 }}>
      <RestaurantTabs
        value={tab}
        onChange={(nextTab) => { setTab(nextTab); setPurchaseCreateRequest(0); setStocktakeCreateRequest(0); }}
        ariaLabel="Bagian inventori"
        tabs={[
          ...(canViewStock ? [{ value: "stock", label: "Stok" }] : []),
          ...(canViewStock ? [{ value: "history", label: "Histori Stok" }] : []),
          ...(canViewStocktakes ? [{ value: "stocktakes", label: "Stok opname" }] : []),
          ...(canViewPurchases ? [{ value: "purchases", label: "Pembelian Stok" }] : []),
        ]}
      />
    </Box>
    <Paper elevation={0} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: { xs: 1.75, sm: 2.25 }, mb: 2.25, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)", flexWrap: { xs: "wrap", sm: "nowrap" } }}>
      <Avatar sx={{ width: 48, height: 48, bgcolor: "#f8e8d7", color: "#a64b0b" }}><Inventory2OutlinedIcon /></Avatar>
      <Box sx={{ flex: 1, minWidth: 160 }}><Typography variant="h5" sx={{ fontWeight: 850, color: "#29231e" }}>{bannerContent.title}</Typography><Typography variant="body2" color="text.secondary">{bannerContent.description}</Typography></Box>
      {bannerContent.action && <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={bannerContent.onAction} sx={{ minHeight: 42, borderRadius: 2.25, px: 2, fontWeight: 800, whiteSpace: "nowrap", ml: { xs: "auto", sm: 0 } }}>{bannerContent.action}</Button>}
    </Paper>
    {notice && <Alert severity={notice.type} onClose={() => setNotice(null)} sx={{ mb: 2 }}>{notice.message}</Alert>}
    {tab === "purchases" ? <RestaurantPurchasing restaurantId={restaurantId} createRequest={purchaseCreateRequest} compactHeader /> : tab === "history" ? <RestaurantInventoryHistory restaurantId={restaurantId} /> : tab === "stocktakes" ? <RestaurantStocktakes restaurantId={restaurantId} canView={canViewStocktakes} canCreate={canCreateStocktakes} canComplete={canCompleteStocktakes} createRequest={stocktakeCreateRequest} compactHeader /> : <>
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" }, gap: 1.5, mb: 2 }}>
      {[{ title: "Stok aktif", value: items.length.toLocaleString("id-ID"), tone: "#FDF1E7", color: "#B45309" }, { title: "Perlu perhatian", value: lowCount.toLocaleString("id-ID"), tone: lowCount ? "#fff0ef" : "#eef7f1", color: lowCount ? "#b42318" : "#28744f" }, { title: "Perkiraan nilai stok", value: money(stockValue), tone: "#eaf3f8", color: "#3f6981" }].map((stat) => <Card key={stat.title} elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent sx={{ display: "flex", alignItems: "center", gap: 1.5 }}><Box sx={{ width: 42, height: 42, borderRadius: 2, bgcolor: stat.tone, color: stat.color, display: "grid", placeItems: "center" }}><Inventory2OutlinedIcon /></Box><Box><Typography variant="h5" sx={{ fontWeight: 850 }}>{stat.value}</Typography><Typography variant="body2" color="text.secondary">{stat.title}</Typography></Box></CardContent></Card>)}
    </Box>
    {lowCount > 0 && <Alert severity="warning" sx={{ mb: 2, borderRadius: 2.5 }} action={<Button color="inherit" size="small" onClick={() => setFilter("low")}>Lihat stok kritis</Button>}><strong>{lowCount} stok</strong> sudah menyentuh atau melewati batas minimum. Periksa kebutuhan pembelian sebelum stok menghambat operasional.</Alert>}
      <Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3, overflow: "hidden" }}><CardContent sx={{ p: { xs: 1.75, sm: 2.5 } }}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ mb: 2, alignItems: { md: "center" }, justifyContent: "space-between" }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Daftar stok</Typography><Typography variant="body2" color="text.secondary">Pantau saldo saat ini dan batas minimum setiap stok.</Typography></Box><Chip size="small" label={`${visibleItems.length.toLocaleString("id-ID")} stok`} sx={{ alignSelf: { xs: "flex-start", md: "center" }, bgcolor: "#f8e8d7", color: "#8f410d", fontWeight: 800 }} /></Stack>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.25} sx={{ mb: 2 }}><TextField fullWidth size="small" label="Cari stok atau SKU" value={query} onChange={(event) => setQuery(event.target.value)} sx={{ "& .MuiOutlinedInput-root": { borderRadius: 2.25, bgcolor: "#fff" } }} /><FormControl size="small" sx={{ minWidth: { md: 240 } }}><InputLabel id="inventory-filter-label">Filter inventori</InputLabel><Select labelId="inventory-filter-label" value={filter} label="Filter inventori" onChange={(event) => setFilter(event.target.value)} sx={{ borderRadius: 2.25, bgcolor: "#fff" }}><MenuItem value="all">Semua stok</MenuItem><MenuItem value="low">Stok menipis</MenuItem>{types.map((type) => <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>)}</Select></FormControl></Stack>
      {loading ? <Box sx={{ py: 8, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : !items.length ? <Box sx={{ py: 8, textAlign: "center" }}><Inventory2OutlinedIcon sx={{ fontSize: 42, color: "#94a3b8", mb: 1 }} /><Typography sx={{ fontWeight: 750 }}>Inventori masih kosong</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Tambahkan stok, lalu catat stok awal.</Typography><Button sx={{ mt: 2 }} variant="contained" onClick={() => setItemDialog(true)}>Tambah stok pertama</Button></Box> : !visibleItems.length ? <Typography color="text.secondary" sx={{ textAlign: "center", py: 6 }}>Tidak ada stok yang cocok dengan filter.</Typography> : <TableContainer sx={{ border: "1px solid #eee7df", borderRadius: 2.5 }}><Table size="medium" sx={{ minWidth: 1240 }}><TableHead><TableRow sx={{ bgcolor: "#faf8f5" }}><TableCell sx={{ fontWeight: 850 }}>Stok</TableCell><TableCell sx={{ fontWeight: 850 }}>SKU</TableCell><TableCell sx={{ fontWeight: 850 }}>Jenis inventori</TableCell><TableCell sx={{ fontWeight: 850 }}>Stok saat ini</TableCell><TableCell sx={{ fontWeight: 850 }}>Batas minimum</TableCell><TableCell align="right" sx={{ fontWeight: 850 }}>Harga total</TableCell><TableCell align="right" sx={{ fontWeight: 850 }}>Modal rata-rata</TableCell><TableCell align="right" sx={{ fontWeight: 850 }}>Tindakan</TableCell></TableRow></TableHead><TableBody>{pagedItems.map((item) => { const balance = balanceFor(item.id); const quantity = Number(balance?.quantity_on_hand ?? 0); const averageUnitCost = Number(balance?.average_unit_cost ?? 0); const unitSymbol = unitFor(item.stock_unit_id)?.symbol ?? ""; const low = quantity <= Number(item.minimum_stock); return <TableRow key={item.id} hover sx={{ "&:last-child td": { borderBottom: 0 } }}><TableCell sx={{ py: 1.5, fontWeight: 800 }}>{item.name}</TableCell><TableCell sx={{ whiteSpace: "nowrap", color: item.sku ? "text.primary" : "text.secondary" }}>{item.sku || "—"}</TableCell><TableCell><Chip size="small" label={types.find((type) => type.value === item.item_type)?.label ?? item.item_type} variant="outlined" sx={{ fontWeight: 650 }} /></TableCell><TableCell><Stack direction="row" spacing={1} sx={{ alignItems: "center", whiteSpace: "nowrap" }}><Typography sx={{ fontWeight: 850, fontSize: 15 }}>{quantity.toLocaleString("id-ID", { maximumFractionDigits: 3 })} {unitSymbol}</Typography>{low && <Chip size="small" color={quantity === 0 ? "error" : "warning"} label={quantity === 0 ? "Habis" : "Menipis"} sx={{ fontWeight: 750 }} />}</Stack></TableCell><TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{Number(item.minimum_stock).toLocaleString("id-ID")} {unitSymbol}</TableCell><TableCell align="right" sx={{ fontWeight: 750, whiteSpace: "nowrap" }}>{money(quantity * averageUnitCost)}</TableCell><TableCell align="right" sx={{ whiteSpace: "nowrap", fontWeight: 750 }}>{money(averageUnitCost)} /{unitSymbol || "unit"}</TableCell><TableCell align="right"><Stack direction="row" spacing={.5} sx={{ justifyContent: "flex-end" }}>{canUpdateInventory && <IconButton aria-label="Edit SKU stok" onClick={() => void editStockSku(item)}><EditOutlinedIcon /></IconButton>}<Button size="small" variant="outlined" onClick={() => setStockDialog(item)} sx={{ borderRadius: 2, whiteSpace: "nowrap", borderColor: "#ded6cd", color: "#51463d" }}>Koreksi stok</Button></Stack></TableCell></TableRow>; })}</TableBody></Table></TableContainer>}{pagination}
    </CardContent></Card>

    <Dialog open={itemDialog} onClose={() => !saving && setItemDialog(false)} fullWidth maxWidth="sm" slotProps={{ paper: { sx: { borderRadius: 3.5, overflow: "hidden" } } }}><DialogTitle component="div" sx={{ p: 2.5, background: "linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}><Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}><AddRoundedIcon /></Avatar><Box><Typography component="div" variant="h6" sx={{ fontWeight: 900 }}>Tambah stok</Typography><Typography variant="body2" color="text.secondary">Isi identitas stok dan satuan untuk pencatatan stok.</Typography></Box></Stack></DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 2.25 }}><TextField label="Nama stok" required value={itemName} onChange={(event) => setItemName(event.target.value)} /><FormControl fullWidth><InputLabel id="new-item-type">Jenis inventori</InputLabel><Select labelId="new-item-type" label="Jenis inventori" value={itemType} onChange={(event) => setItemType(event.target.value)}>{types.map((type) => <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>)}</Select></FormControl><FormControl fullWidth><InputLabel id="new-item-unit">Satuan stok</InputLabel><Select labelId="new-item-unit" label="Satuan stok" value={unitId} onChange={(event) => setUnitId(event.target.value)}>{units.map((unit) => <MenuItem key={unit.id} value={unit.id}>{unit.name} ({unit.symbol})</MenuItem>)}</Select></FormControl><TextField label="SKU" value={sku || (itemName.trim() ? makeMenuSku(generateSkuPrefix(itemName, items.map((item) => item.sku))) : "")} onChange={(event) => setSku(event.target.value.toUpperCase())} helperText="Dibuat otomatis dari nama stok. Dapat dikustomisasi sebelum digunakan." slotProps={{ input: { endAdornment: <InputAdornment position="end"><Tooltip title="SKU yang sudah digunakan dalam pergerakan stok tidak dapat diubah agar histori tetap konsisten."><InfoOutlinedIcon fontSize="small" color="action" /></Tooltip></InputAdornment> } }} /><TextField label="Batas stok minimum" type="number" slotProps={{ htmlInput: { min: 0, step: "any" } }} value={minimumStock} onChange={(event) => setMinimumStock(event.target.value)} /></Stack></DialogContent><DialogActions sx={{ px: 2.5, pb: 2.25 }}><Button onClick={() => setItemDialog(false)} disabled={saving}>Batal</Button><Button variant="contained" onClick={() => void createItem()} disabled={saving || !itemName.trim() || !unitId} sx={{ borderRadius: 2, bgcolor: "#a64b0b", "&:hover": { bgcolor: "#883d0a" } }}>{saving ? "Menyimpan..." : "Simpan stok"}</Button></DialogActions></Dialog>
    <Dialog open={skuEditDialog} onClose={() => !saving && setSkuEditDialog(false)} fullWidth maxWidth="xs" slotProps={{ paper: { sx: { borderRadius: 3.5 } } }}><DialogTitle>Edit SKU Stok</DialogTitle><DialogContent><Stack spacing={1.5} sx={{ pt: 1 }}><Typography variant="body2" color="text.secondary">{editingSkuItem?.name}</Typography><TextField label="SKU" value={sku} onChange={(event) => setSku(event.target.value.toUpperCase())} disabled={skuLocked} helperText={skuLocked ? "SKU terkunci karena stok sudah memiliki histori pergerakan." : "SKU masih dapat dikustomisasi sebelum stok digunakan."} slotProps={{ input: { endAdornment: <InputAdornment position="end"><Tooltip title="SKU tidak dapat diubah setelah stok tercatat dalam pergerakan inventori."><InfoOutlinedIcon fontSize="small" color="action" /></Tooltip></InputAdornment> } }} /><Alert severity="info">SKU yang sudah digunakan pada histori tidak dapat diubah agar laporan tetap konsisten.</Alert></Stack></DialogContent><DialogActions sx={{ px: 3, pb: 2 }}><Button onClick={() => setSkuEditDialog(false)} disabled={saving}>Batal</Button><Button variant="contained" onClick={() => void saveExistingStockSku()} disabled={saving || skuLocked}>{saving ? "Menyimpan…" : "Simpan SKU"}</Button></DialogActions></Dialog>
    <Dialog open={Boolean(stockDialog)} onClose={() => !saving && setStockDialog(null)} fullWidth maxWidth="xs" slotProps={{ paper: { sx: { borderRadius: 3.5, overflow: "hidden" } } }}><DialogTitle component="div" sx={{ p: 2.5, background: "linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}><Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}><Inventory2OutlinedIcon /></Avatar><Box><Typography component="div" variant="h6" sx={{ fontWeight: 900 }}>Tambah Stok</Typography><Typography variant="body2" color="text.secondary">Koreksi saldo · {stockDialog?.name}</Typography></Box></Stack></DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 2.25 }}><Alert severity="info" sx={{ borderRadius: 2.25 }}>Saldo sistem: <b>{Number(balanceFor(stockDialog?.id ?? "")?.quantity_on_hand ?? 0).toLocaleString("id-ID")} {unitFor(stockDialog?.stock_unit_id ?? "")?.symbol ?? "unit"}</b>. Untuk penyesuaian beberapa stok sekaligus, gunakan Stok opname.</Alert><TextField label={`Saldo fisik saat ini (${unitFor(stockDialog?.stock_unit_id ?? "")?.symbol ?? "unit"})`} type="number" slotProps={{ htmlInput: { min: 0, step: "any" } }} value={stockQuantity} onChange={(event) => setStockQuantity(event.target.value)} required /><TextField label="Alasan koreksi" value={stockNote} onChange={(event) => setStockNote(event.target.value)} placeholder="Contoh: stok awal atau selisih hitung" /></Stack></DialogContent><DialogActions sx={{ px: 2.5, pb: 2.25 }}><Button onClick={() => setStockDialog(null)}>Batal</Button><Button variant="contained" onClick={() => void addStock()} disabled={saving || stockQuantity === "" || Number(stockQuantity) < 0} sx={{ borderRadius: 2, bgcolor: "#a64b0b", "&:hover": { bgcolor: "#883d0a" } }}>{saving ? "Menyimpan..." : "Simpan koreksi"}</Button></DialogActions></Dialog>
    </>}
  </Box>;
};

export default RestaurantInventory;












