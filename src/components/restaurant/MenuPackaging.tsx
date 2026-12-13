import { useCallback, useEffect, useState } from "react";
import { AddRounded, DeleteOutlineRounded, Inventory2Outlined, SaveRounded } from "@mui/icons-material";
import { Alert, Avatar, Box, Button, Card, CardContent, CircularProgress, FormControl, IconButton, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from "@mui/material";
import CurrencyTextField from "../common/CurrencyTextField";
import RestaurantTabs from "./RestaurantTabs";
import { supabase } from "../../lib/supabase";
import FeedbackSnackbar from "../common/FeedbackSnackbar";
import { submitOnEnter } from "../common/submitOnEnter";

type Category = { id: string; name: string };
type StockItem = { id: string; name: string; stock_unit_id: string };
type Unit = { id: string; symbol: string };
type Row = { id?: string; inventory_item_id: string; quantity: string; unit_price: string };

export default function MenuPackaging({ restaurantId }: { restaurantId: string }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<StockItem[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    void (async () => {
      const [c, i, u] = await Promise.all([
        supabase.from("menu_categories").select("id,name").eq("restaurant_id", restaurantId).order("sort_order"),
        supabase.from("inventory_items").select("id,name,stock_unit_id").eq("restaurant_id", restaurantId).eq("is_active", true).eq("is_stock_tracked", true).eq("item_type", "packaging").order("name"),
        supabase.from("inventory_units").select("id,symbol").eq("is_active", true),
      ]);
      const error = c.error ?? i.error ?? u.error;
      if (error) setMessage({ text: error.message, error: true });
      setCategories(c.data ?? []); setItems(i.data ?? []); setUnits(u.data ?? []);
      setCategoryId(c.data?.[0]?.id ?? ""); setLoading(false);
    })();
  }, [restaurantId]);

  const loadRows = useCallback(async () => {
    if (!categoryId) { setRows([]); return; }
    setLoading(true);
    const { data, error } = await supabase.from("menu_category_packaging_components").select("id,inventory_item_id,quantity,unit_price").eq("restaurant_id", restaurantId).eq("category_id", categoryId).eq("service_type", "takeaway").order("sort_order");
    if (error) setMessage({ text: error.message, error: true });
    else setRows((data ?? []).map((row) => ({ id: row.id, inventory_item_id: row.inventory_item_id, quantity: String(row.quantity), unit_price: String(row.unit_price) })));
    setLoading(false);
  }, [categoryId, restaurantId]);
  useEffect(() => { void loadRows(); }, [loadRows]);

  const save = async () => {
    if (!categoryId) return;
    const clean = rows.filter((r) => r.inventory_item_id && Number(r.quantity) > 0 && Number(r.unit_price) >= 0);
    if (clean.length !== rows.length || new Set(clean.map((r) => r.inventory_item_id)).size !== clean.length) {
      setMessage({ text: "Pilih kemasan berbeda dan isi jumlah lebih dari nol serta harga yang valid.", error: true }); return;
    }
    setSaving(true); setMessage(null);
    const { error: deleteError } = await supabase.from("menu_category_packaging_components").delete().eq("restaurant_id", restaurantId).eq("category_id", categoryId);
    if (deleteError) { setMessage({ text: deleteError.message, error: true }); setSaving(false); return; }
    if (clean.length) {
      const { error } = await supabase.from("menu_category_packaging_components").insert(clean.map((r, sort_order) => ({ restaurant_id: restaurantId, category_id: categoryId, inventory_item_id: r.inventory_item_id, service_type: "takeaway", quantity: Number(r.quantity), unit_price: Number(r.unit_price), is_default: true, is_optional: false, sort_order: sort_order * 10 })));
      if (error) { setMessage({ text: error.message, error: true }); setSaving(false); return; }
    }
    setMessage({ text: "Kemasan kategori berhasil disimpan.", error: false });
    setSaving(false); await loadRows();
  };

  const add = () => setRows((current) => [...current, { inventory_item_id: "", quantity: "1", unit_price: "0" }]);
  const update = (index: number, changes: Partial<Row>) => setRows((current) => current.map((row, i) => i === index ? { ...row, ...changes } : row));
  const unitById = new Map(units.map((u) => [u.id, u.symbol]));

  return <Stack spacing={2} onKeyDown={(event) => submitOnEnter(event, () => { if (!saving && !loading && categoryId) void save(); })}>
    <FeedbackSnackbar open={Boolean(message)} severity={message?.error ? "error" : "success"} message={message?.text} onClose={() => setMessage(null)} />
    <Paper elevation={0} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: { xs: 1.75, sm: 2.25 }, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)", flexWrap: { xs: "wrap", sm: "nowrap" } }}>
      <Avatar sx={{ width: 48, height: 48, bgcolor: "#f8e8d7", color: "#a64b0b" }}><Inventory2Outlined /></Avatar>
      <Box sx={{ flex: 1, minWidth: 170 }}><Typography variant="h5" sx={{ fontWeight: 850, color: "#29231e" }}>Kemasan</Typography><Typography variant="body2" color="text.secondary">Atur kemasan takeaway dan biayanya untuk setiap kategori menu.</Typography></Box>
      <Button variant="contained" startIcon={<AddRounded />} onClick={add} disabled={!categoryId} sx={{ minHeight: 42, borderRadius: 2.25, px: 2, fontWeight: 800, whiteSpace: "nowrap", ml: { xs: "auto", sm: 0 } }}>Tambah kemasan</Button>
    </Paper>
    {loading && !categories.length ? <Box sx={{ py: 7, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : !categories.length ? <Alert severity="info">Tambahkan kategori menu terlebih dahulu.</Alert> : <>
      <RestaurantTabs value={categoryId} onChange={setCategoryId} ariaLabel="Kategori kemasan" tabs={categories.map((category) => ({ value: category.id, label: category.name }))} />
      <Card variant="outlined" sx={{ borderRadius: 3 }}><CardContent>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Kemasan takeaway · {categories.find((category) => category.id === categoryId)?.name}</Typography><Typography variant="body2" color="text.secondary">Kemasan yang tersedia untuk produk di kategori ini. Pemilihan produk dapat disesuaikan di Edit Menu.</Typography></Box></Stack>
      {loading ? <Box sx={{ py: 3, display: "grid", placeItems: "center" }}><CircularProgress size={24}/></Box> : rows.length === 0 ? <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>Belum ada kemasan untuk kategori ini.</Typography> : <Stack spacing={1.25} sx={{ mt: 2 }}>{rows.map((row, index) => {
        const selected = items.find((i) => i.id === row.inventory_item_id); const symbol = selected ? unitById.get(selected.stock_unit_id) : "";
        return <Stack key={row.id ?? index} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" } }}>
          <FormControl size="small" fullWidth><InputLabel id={`package-${index}`}>Stok kemasan</InputLabel><Select labelId={`package-${index}`} label="Stok kemasan" value={row.inventory_item_id} onChange={(e) => update(index, { inventory_item_id: e.target.value })}>{items.map((i) => <MenuItem key={i.id} value={i.id}>{i.name}</MenuItem>)}</Select></FormControl>
          <TextField size="small" type="number" label={`Jumlah${symbol ? ` (${symbol})` : ""}`} value={row.quantity} onChange={(e) => update(index, { quantity: e.target.value })} slotProps={{ htmlInput: { min: 0.0001, step: 0.0001 } }} sx={{ minWidth: { sm: 150 } }}/>
          <CurrencyTextField size="small" label="Biaya per unit (Rp)" value={row.unit_price} onValueChange={(unit_price) => update(index, { unit_price })} sx={{ minWidth: { sm: 190 } }}/>
          <IconButton aria-label="Hapus kemasan" color="error" onClick={() => setRows((current) => current.filter((_, i) => i !== index))}><DeleteOutlineRounded/></IconButton>
        </Stack>;
      })}</Stack>}
      <Stack direction="row" sx={{ justifyContent: "flex-end", mt: 2 }}><Button variant="contained" startIcon={<SaveRounded/>} onClick={save} disabled={saving || loading || !categoryId}>{saving ? "Menyimpan…" : "Simpan Perubahan"}</Button></Stack>
      </CardContent></Card>
    </>}
  </Stack>;
}
