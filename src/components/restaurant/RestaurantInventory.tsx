import { useEffect, useMemo, useState } from "react";
import {
  Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog,
  DialogActions, DialogContent, DialogTitle, FormControl, InputLabel, MenuItem,
  Select, Stack, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, TextField, Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../contexts/AuthContext";
import RestaurantPurchasing from "./RestaurantPurchasing";
import RestaurantTabs from "./RestaurantTabs";

type Unit = { id: string; name: string; symbol: string };
type Category = { id: string; name: string; item_type: string };
type Item = { id: string; name: string; category_id: string; item_type: string; stock_unit_id: string; sku: string | null; minimum_stock: number; reorder_quantity: number | null; is_active: boolean };
type Balance = { inventory_item_id: string; quantity_on_hand: number; average_unit_cost: number };
const types = [
  { value: "raw_material", label: "Bahan baku" },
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
  const canViewPurchases =
    isOwner || permissionCodes.includes("inventory.purchase.view");
  const [items, setItems] = useState<Item[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [itemDialog, setItemDialog] = useState(false);
  const [categoryDialog, setCategoryDialog] = useState(false);
  const [stockDialog, setStockDialog] = useState<Item | null>(null);
  const [notice, setNotice] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [itemName, setItemName] = useState("");
  const [itemType, setItemType] = useState("raw_material");
  const [categoryId, setCategoryId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [minimumStock, setMinimumStock] = useState("0");
  const [sku, setSku] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [stockQuantity, setStockQuantity] = useState("");
  const [stockNote, setStockNote] = useState("");
  const [tab, setTab] = useState(canViewStock ? "stock" : "purchases");

  const load = async () => {
    if (!canViewStock) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [itemsResult, unitsResult, categoriesResult, balancesResult] = await Promise.all([
      supabase.from("inventory_items").select("id, name, category_id, item_type, stock_unit_id, sku, minimum_stock, reorder_quantity, is_active").eq("restaurant_id", restaurantId).eq("is_active", true).order("name"),
      supabase.from("inventory_units").select("id, name, symbol").eq("is_active", true).order("sort_order"),
      supabase.from("inventory_categories").select("id, name, item_type").eq("restaurant_id", restaurantId).eq("is_active", true).order("sort_order"),
      supabase.from("inventory_stock_balances").select("inventory_item_id, quantity_on_hand, average_unit_cost").eq("restaurant_id", restaurantId),
    ]);
    const error = itemsResult.error ?? unitsResult.error ?? categoriesResult.error ?? balancesResult.error;
    if (error) setNotice({ message: error.message, type: "error" });
    if (!itemsResult.error) setItems(itemsResult.data ?? []);
    if (!unitsResult.error) setUnits(unitsResult.data ?? []);
    if (!categoriesResult.error) setCategories(categoriesResult.data ?? []);
    if (!balancesResult.error) setBalances(balancesResult.data ?? []);
    setLoading(false);
  };
  useEffect(() => { void load(); }, [restaurantId, canViewStock]);

  const balanceFor = (itemId: string) => balances.find((balance) => balance.inventory_item_id === itemId);
  const unitFor = (unitIdValue: string) => units.find((unit) => unit.id === unitIdValue);
  const categoryFor = (id: string) => categories.find((category) => category.id === id);
  const visibleItems = useMemo(() => items.filter((item) => {
    const stock = Number(balanceFor(item.id)?.quantity_on_hand ?? 0);
    const low = stock <= Number(item.minimum_stock);
    return `${item.name} ${item.sku ?? ""}`.toLowerCase().includes(query.toLowerCase()) && (filter === "all" || (filter === "low" ? low : item.item_type === filter));
  }), [items, balances, query, filter]);
  const lowCount = items.filter((item) => Number(balanceFor(item.id)?.quantity_on_hand ?? 0) <= Number(item.minimum_stock)).length;

  const createCategory = async () => {
    if (!user || !categoryName.trim()) return;
    setSaving(true);
    const { error } = await supabase.from("inventory_categories").insert({ restaurant_id: restaurantId, item_type: itemType, name: categoryName.trim(), created_by: user.id });
    if (error) setNotice({ message: error.message, type: "error" });
    else { setNotice({ message: "Kategori inventori berhasil dibuat.", type: "success" }); setCategoryName(""); setCategoryDialog(false); await load(); }
    setSaving(false);
  };

  const createItem = async () => {
    if (!user || !itemName.trim() || !categoryId || !unitId) return;
    setSaving(true);
    const { error } = await supabase.from("inventory_items").insert({ restaurant_id: restaurantId, category_id: categoryId, item_type: itemType, name: itemName.trim(), sku: sku.trim() || null, stock_unit_id: unitId, minimum_stock: Number(minimumStock) || 0, is_stock_tracked: true, created_by: user.id });
    if (error) setNotice({ message: error.message, type: "error" });
    else { setNotice({ message: "Bahan inventori berhasil ditambahkan.", type: "success" }); setItemDialog(false); setItemName(""); setSku(""); setMinimumStock("0"); setCategoryId(""); await load(); }
    setSaving(false);
  };

  const addStock = async () => {
    if (!user || !stockDialog || Number(stockQuantity) <= 0) return;
    setSaving(true);
    const quantity = Number(stockQuantity);
    const quantityAfter = Number(balanceFor(stockDialog.id)?.quantity_on_hand ?? 0) + quantity;
    const { data: adjustmentId, error } = await supabase.rpc("create_inventory_stock_adjustment", { p_restaurant_id: restaurantId, p_inventory_item_id: stockDialog.id, p_quantity_after: quantityAfter, p_reason: "Stok masuk", p_adjustment_type: "increase", p_notes: stockNote.trim() || null });
    if (error || !adjustmentId) setNotice({ message: error?.message ?? "Penyesuaian stok gagal dibuat.", type: "error" });
    else {
      const { error: approvalError } = await supabase.rpc("approve_inventory_stock_adjustment", { p_adjustment_id: adjustmentId });
      if (approvalError) setNotice({ message: `Draft stok dibuat tetapi belum disetujui: ${approvalError.message}`, type: "error" });
      else { setNotice({ message: `Stok ${stockDialog.name} berhasil ditambahkan.`, type: "success" }); setStockDialog(null); setStockQuantity(""); setStockNote(""); }
      await load();
    }
    setSaving(false);
  };

  const stockValue = balances.reduce((sum, balance) => sum + Number(balance.quantity_on_hand) * Number(balance.average_unit_cost), 0);
  return <Box>
    <Card elevation={0} sx={{ mb: 2, overflow: "hidden", border: "1px solid #eadfd3", borderRadius: 3.5, background: "radial-gradient(circle at 90% 12%,rgba(240,179,111,.24),transparent 28%),linear-gradient(115deg,#fffdf9 0%,#fff6eb 100%)" }}><CardContent sx={{ p: { xs: 2.25, md: 3 } }}><Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}><Box><Chip size="small" icon={<Inventory2OutlinedIcon />} label="KENDALI STOK" sx={{ mb: 1, bgcolor: "#faead9", color: "#914509", fontWeight: 850 }} /><Typography variant="h4" sx={{ fontWeight: 900, letterSpacing: "-.035em", color: "#202b38", fontSize: { xs: "1.6rem", md: "2rem" } }}>Inventori restoran</Typography><Typography sx={{ mt: .5, color: "#685f55" }}>Pantau persediaan, temukan risiko kehabisan, dan rencanakan restock.</Typography></Box><Stack direction="row" spacing={1}><Button variant="outlined" onClick={() => { setItemType("raw_material"); setCategoryDialog(true); }}>Kategori</Button><Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => setItemDialog(true)}>Tambah bahan</Button></Stack></Stack></CardContent></Card>
    {notice && <Alert severity={notice.type} onClose={() => setNotice(null)} sx={{ mb: 2 }}>{notice.message}</Alert>}
    <RestaurantTabs
      value={tab}
      onChange={setTab}
      ariaLabel="Bagian inventori"
      tabs={[
        ...(canViewStock ? [{ value: "stock", label: "Bahan & saldo stok" }] : []),
        ...(canViewPurchases
          ? [{ value: "purchases", label: "Pembelian & penerimaan" }]
          : []),
      ]}
    />
    {tab === "purchases" ? <RestaurantPurchasing restaurantId={restaurantId} /> : <>
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" }, gap: 1.5, mb: 2 }}>
      {[{ title: "Bahan aktif", value: items.length.toLocaleString("id-ID"), tone: "#FDF1E7", color: "#B45309" }, { title: "Perlu perhatian", value: lowCount.toLocaleString("id-ID"), tone: lowCount ? "#fff0ef" : "#eef7f1", color: lowCount ? "#b42318" : "#28744f" }, { title: "Perkiraan nilai stok", value: money(stockValue), tone: "#eaf3f8", color: "#3f6981" }].map((stat) => <Card key={stat.title} elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent sx={{ display: "flex", alignItems: "center", gap: 1.5 }}><Box sx={{ width: 42, height: 42, borderRadius: 2, bgcolor: stat.tone, color: stat.color, display: "grid", placeItems: "center" }}><Inventory2OutlinedIcon /></Box><Box><Typography variant="h5" sx={{ fontWeight: 850 }}>{stat.value}</Typography><Typography variant="body2" color="text.secondary">{stat.title}</Typography></Box></CardContent></Card>)}
    </Box>
    {lowCount > 0 && <Alert severity="warning" sx={{ mb: 2, borderRadius: 2.5 }} action={<Button color="inherit" size="small" onClick={() => setFilter("low")}>Lihat stok kritis</Button>}><strong>{lowCount} bahan</strong> sudah menyentuh atau melewati batas minimum. Periksa kebutuhan pembelian sebelum stok menghambat operasional.</Alert>}
    <Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ mb: 2.5 }}><TextField fullWidth size="small" label="Cari bahan atau SKU" value={query} onChange={(event) => setQuery(event.target.value)} /><FormControl size="small" sx={{ minWidth: { md: 220 } }}><InputLabel id="inventory-filter-label">Filter inventori</InputLabel><Select labelId="inventory-filter-label" value={filter} label="Filter inventori" onChange={(event) => setFilter(event.target.value)}><MenuItem value="all">Semua bahan</MenuItem><MenuItem value="low">Stok menipis</MenuItem>{types.map((type) => <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>)}</Select></FormControl></Stack>
      {loading ? <Box sx={{ py: 8, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : !items.length ? <Box sx={{ py: 8, textAlign: "center" }}><Inventory2OutlinedIcon sx={{ fontSize: 42, color: "#94a3b8", mb: 1 }} /><Typography sx={{ fontWeight: 750 }}>Inventori masih kosong</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Buat kategori, tambahkan bahan, lalu catat stok awal.</Typography><Button sx={{ mt: 2 }} variant="contained" onClick={() => setItemDialog(true)}>Tambah bahan pertama</Button></Box> : !visibleItems.length ? <Typography color="text.secondary" sx={{ textAlign: "center", py: 6 }}>Tidak ada bahan yang cocok dengan filter.</Typography> : <TableContainer><Table size="medium"><TableHead><TableRow><TableCell>Bahan</TableCell><TableCell>Kategori</TableCell><TableCell>Stok saat ini</TableCell><TableCell>Batas minimum</TableCell><TableCell align="right">Tindakan</TableCell></TableRow></TableHead><TableBody>{visibleItems.map((item) => { const balance = balanceFor(item.id); const quantity = Number(balance?.quantity_on_hand ?? 0); const low = quantity <= Number(item.minimum_stock); return <TableRow key={item.id} hover><TableCell><Typography sx={{ fontWeight: 750 }}>{item.name}</Typography><Typography variant="caption" color="text.secondary">{item.sku || "Tanpa SKU"} Ã‚Â· {types.find((type) => type.value === item.item_type)?.label ?? item.item_type}</Typography></TableCell><TableCell>{categoryFor(item.category_id)?.name ?? "Ã¢â‚¬â€"}</TableCell><TableCell><Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Typography sx={{ fontWeight: 800 }}>{quantity.toLocaleString("id-ID", { maximumFractionDigits: 3 })} {unitFor(item.stock_unit_id)?.symbol ?? ""}</Typography>{low && <Chip size="small" color={quantity === 0 ? "error" : "warning"} label={quantity === 0 ? "Habis" : "Menipis"} />}</Stack><Typography variant="caption" color="text.secondary">Modal rata-rata {money(Number(balance?.average_unit_cost ?? 0))}</Typography></TableCell><TableCell>{Number(item.minimum_stock).toLocaleString("id-ID")} {unitFor(item.stock_unit_id)?.symbol ?? ""}</TableCell><TableCell align="right"><Button size="small" variant="outlined" onClick={() => setStockDialog(item)}>Catat stok masuk</Button></TableCell></TableRow>; })}</TableBody></Table></TableContainer>}
    </CardContent></Card>

    <Dialog open={itemDialog} onClose={() => !saving && setItemDialog(false)} fullWidth maxWidth="sm"><DialogTitle sx={{ fontWeight: 850 }}>Tambah bahan inventori</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}><TextField label="Nama bahan" required value={itemName} onChange={(event) => setItemName(event.target.value)} /><FormControl fullWidth><InputLabel id="new-item-type">Jenis inventori</InputLabel><Select labelId="new-item-type" label="Jenis inventori" value={itemType} onChange={(event) => { setItemType(event.target.value); setCategoryId(""); }}>{types.map((type) => <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>)}</Select></FormControl><FormControl fullWidth><InputLabel id="new-item-category">Kategori</InputLabel><Select labelId="new-item-category" label="Kategori" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>{categories.filter((category) => category.item_type === itemType).map((category) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}</Select></FormControl><FormControl fullWidth><InputLabel id="new-item-unit">Satuan stok</InputLabel><Select labelId="new-item-unit" label="Satuan stok" value={unitId} onChange={(event) => setUnitId(event.target.value)}>{units.map((unit) => <MenuItem key={unit.id} value={unit.id}>{unit.name} ({unit.symbol})</MenuItem>)}</Select></FormControl><TextField label="SKU (opsional)" value={sku} onChange={(event) => setSku(event.target.value)} /><TextField label="Batas stok minimum" type="number" slotProps={{ htmlInput: { min: 0, step: "any" } }} value={minimumStock} onChange={(event) => setMinimumStock(event.target.value)} />{!categories.some((category) => category.item_type === itemType) && <Alert severity="info">Kategori jenis ini belum ada. Tutup form dan buat kategori terlebih dahulu.</Alert>}</Stack></DialogContent><DialogActions><Button onClick={() => setItemDialog(false)} disabled={saving}>Batal</Button><Button variant="contained" onClick={() => void createItem()} disabled={saving || !itemName.trim() || !categoryId || !unitId}>{saving ? "Menyimpan..." : "Simpan bahan"}</Button></DialogActions></Dialog>
    <Dialog open={categoryDialog} onClose={() => !saving && setCategoryDialog(false)} fullWidth maxWidth="xs"><DialogTitle sx={{ fontWeight: 850 }}>Kategori inventori</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}><FormControl fullWidth><InputLabel id="new-category-type">Jenis</InputLabel><Select labelId="new-category-type" label="Jenis" value={itemType} onChange={(event) => setItemType(event.target.value)}>{types.map((type) => <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>)}</Select></FormControl><TextField label="Nama kategori" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} autoFocus /></Stack></DialogContent><DialogActions><Button onClick={() => setCategoryDialog(false)}>Tutup</Button><Button variant="contained" onClick={() => void createCategory()} disabled={saving || !categoryName.trim()}>{saving ? "Menyimpan..." : "Simpan kategori"}</Button></DialogActions></Dialog>
    <Dialog open={Boolean(stockDialog)} onClose={() => !saving && setStockDialog(null)} fullWidth maxWidth="xs"><DialogTitle sx={{ fontWeight: 850 }}>Stok masuk Ã‚Â· {stockDialog?.name}</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}><Alert severity="info">Saldo saat ini: {Number(balanceFor(stockDialog?.id ?? "")?.quantity_on_hand ?? 0).toLocaleString("id-ID")} {unitFor(stockDialog?.stock_unit_id ?? "")?.symbol ?? "unit"}.</Alert><TextField label={`Jumlah yang ditambahkan (${unitFor(stockDialog?.stock_unit_id ?? "")?.symbol ?? "unit"})`} type="number" slotProps={{ htmlInput: { min: 0.0001, step: "any" } }} value={stockQuantity} onChange={(event) => setStockQuantity(event.target.value)} required /><TextField label="Catatan (opsional)" value={stockNote} onChange={(event) => setStockNote(event.target.value)} /></Stack></DialogContent><DialogActions><Button onClick={() => setStockDialog(null)}>Batal</Button><Button variant="contained" onClick={() => void addStock()} disabled={saving || Number(stockQuantity) <= 0}>{saving ? "Menyimpan..." : "Simpan stok masuk"}</Button></DialogActions></Dialog>
    </>}
  </Box>;
};

export default RestaurantInventory;












