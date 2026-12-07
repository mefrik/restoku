import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, InputLabel, MenuItem, Select, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../contexts/AuthContext";

type Item = { id: string; name: string; stock_unit_id: string };
type Supplier = { id: string; name: string };
type Purchase = { id: string; purchase_number: string; status: string; purchase_date: string; expected_date: string | null; total_amount: number; supplier_id: string | null };
type Line = { inventory_item_id: string; unit_id: string; quantity: string; unit_price: string };
const money = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n || 0);
const uid = () => crypto.randomUUID();

export default function RestaurantPurchasing({ restaurantId }: { restaurantId: string }) {
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([{ inventory_item_id: "", unit_id: "", quantity: "1", unit_price: "0" }]);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    const [i, s, p] = await Promise.all([
      supabase.from("inventory_items").select("id,name,stock_unit_id").eq("restaurant_id", restaurantId).eq("is_active", true).eq("is_stock_tracked", true).order("name"),
      supabase.from("inventory_suppliers").select("id,name").eq("restaurant_id", restaurantId).eq("is_active", true).order("name"),
      supabase.from("inventory_purchases").select("id,purchase_number,status,purchase_date,expected_date,total_amount,supplier_id").eq("restaurant_id", restaurantId).order("created_at", { ascending: false }).limit(100),
    ]);
    const err = i.error ?? s.error ?? p.error;
    if (err) setNotice({ text: err.message, error: true });
    if (!i.error) setItems(i.data ?? []); if (!s.error) setSuppliers(s.data ?? []); if (!p.error) setPurchases(p.data ?? []);
    setLoading(false);
  }, [restaurantId]);
  useEffect(() => { void load(); }, [load]);
  const supplierName = (id: string | null) => suppliers.find((s) => s.id === id)?.name ?? "Tanpa pemasok";
  const pending = useMemo(() => purchases.filter((p) => ["draft", "ordered", "partially_received"].includes(p.status)), [purchases]);
  const updateLine = (index: number, key: keyof Line, value: string) => setLines((old) => old.map((line, i) => i === index ? { ...line, [key]: value, ...(key === "inventory_item_id" ? { unit_id: items.find((item) => item.id === value)?.stock_unit_id ?? "" } : {}) } : line));
  const createPurchase = async () => {
    if (!user || !lines.length || lines.some((l) => !l.inventory_item_id || !l.unit_id || Number(l.quantity) <= 0 || Number(l.unit_price) < 0)) return;
    setSaving(true);
    const { data, error } = await supabase.rpc("create_inventory_purchase", { p_restaurant_id: restaurantId, p_supplier_id: supplierId || null, p_purchase_date: new Date().toISOString().slice(0, 10), p_expected_date: expectedDate || null, p_discount_amount: 0, p_tax_amount: 0, p_additional_cost: 0, p_notes: notes.trim() || null, p_idempotency_key: uid(), p_items: lines.map((l) => ({ inventory_item_id: l.inventory_item_id, unit_id: l.unit_id, quantity: Number(l.quantity), unit_price: Number(l.unit_price), discount_amount: 0, tax_amount: 0 })) });
    if (error || !data) setNotice({ text: error?.message ?? "Pembelian gagal dibuat.", error: true });
    else { setNotice({ text: "Draft pembelian dibuat.", error: false }); setDialog(false); setLines([{ inventory_item_id: "", unit_id: "", quantity: "1", unit_price: "0" }]); setNotes(""); await load(); }
    setSaving(false);
  };
  const orderPurchase = async (purchase: Purchase) => {
    setSaving(true); const { error } = await supabase.rpc("order_inventory_purchase", { p_purchase_id: purchase.id });
    setNotice({ text: error?.message ?? `Pesanan ${purchase.purchase_number} dikirim ke pemasok.`, error: Boolean(error) }); if (!error) await load(); setSaving(false);
  };
  const receivePurchase = async (purchase: Purchase) => {
    setSaving(true);
    const { data: rows, error: rowsError } = await supabase.from("inventory_purchase_items").select("id,quantity,received_quantity").eq("purchase_id", purchase.id).eq("restaurant_id", restaurantId);
    if (rowsError) { setNotice({ text: rowsError.message, error: true }); setSaving(false); return; }
    const receipts = (rows ?? []).map((r) => ({ purchase_item_id: r.id, quantity: Number(r.quantity) - Number(r.received_quantity) })).filter((r) => r.quantity > 0);
    if (!receipts.length) { setNotice({ text: "Semua barang sudah diterima.", error: false }); setSaving(false); await load(); return; }
    const { error } = await supabase.rpc("receive_inventory_purchase", { p_purchase_id: purchase.id, p_receipts: receipts, p_idempotency_key: uid(), p_notes: "Penerimaan barang" });
    setNotice({ text: error?.message ?? `Barang dari ${purchase.purchase_number} berhasil diterima dan masuk ke stok.`, error: Boolean(error) }); if (!error) await load(); setSaving(false);
  };
  return <Box>
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, mb: 2 }}><Box><Typography variant="h5" sx={{ fontWeight: 850 }}>Pembelian stok</Typography><Typography color="text.secondary" variant="body2">Buat pesanan pemasok, lalu terima barang agar saldo inventori terbarui.</Typography></Box><Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => setDialog(true)}>Buat pembelian</Button></Stack>
    {notice && <Alert severity={notice.error ? "error" : "success"} onClose={() => setNotice(null)} sx={{ mb: 2 }}>{notice.text}</Alert>}
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3,1fr)" }, gap: 1.5, mb: 2 }}>{[{ label: "Semua pembelian", value: purchases.length }, { label: "Menunggu penerimaan", value: pending.filter((p) => p.status !== "draft").length }, { label: "Total nilai tercatat", value: money(purchases.reduce((sum, p) => sum + Number(p.total_amount), 0)) }].map((x) => <Card key={x.label} elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent><Typography variant="h5" sx={{ fontWeight: 850 }}>{x.value}</Typography><Typography variant="body2" color="text.secondary">{x.label}</Typography></CardContent></Card>)}</Box>
    <Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent><Typography sx={{ fontWeight: 800, mb: 1.5 }}>Alur pembelian</Typography>{loading ? <Box sx={{ display: "grid", placeItems: "center", py: 5 }}><CircularProgress /></Box> : !purchases.length ? <Box sx={{ py: 5, textAlign: "center" }}><Typography sx={{ fontWeight: 750 }}>Belum ada pembelian</Typography><Typography color="text.secondary" variant="body2" sx={{ mt: .5 }}>Buat pesanan pembelian untuk mencatat biaya dan penerimaan stok.</Typography><Button variant="outlined" sx={{ mt: 2 }} onClick={() => setDialog(true)}>Buat pembelian pertama</Button></Box> : <TableContainer><Table><TableHead><TableRow><TableCell>Nomor</TableCell><TableCell>Pemasok</TableCell><TableCell>Tanggal</TableCell><TableCell>Status</TableCell><TableCell>Total</TableCell><TableCell align="right">Tindakan</TableCell></TableRow></TableHead><TableBody>{purchases.map((p) => <TableRow key={p.id} hover><TableCell sx={{ fontWeight: 750 }}>{p.purchase_number}</TableCell><TableCell>{supplierName(p.supplier_id)}</TableCell><TableCell>{new Date(`${p.purchase_date}T00:00:00`).toLocaleDateString("id-ID")}{p.expected_date && <Typography variant="caption" sx={{ display: "block" }} color="text.secondary">Estimasi {new Date(`${p.expected_date}T00:00:00`).toLocaleDateString("id-ID")}</Typography>}</TableCell><TableCell><Chip size="small" label={{ draft: "Draft", ordered: "Dipesan", partially_received: "Diterima sebagian", received: "Selesai", cancelled: "Dibatalkan" }[p.status] ?? p.status} color={p.status === "received" ? "success" : p.status === "cancelled" ? "default" : "warning"} /></TableCell><TableCell>{money(Number(p.total_amount))}</TableCell><TableCell align="right"><Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>{p.status === "draft" && <Button size="small" variant="outlined" disabled={saving} onClick={() => void orderPurchase(p)}>Pesan</Button>}{["ordered", "partially_received"].includes(p.status) && <Button size="small" variant="contained" disabled={saving} onClick={() => void receivePurchase(p)}>Terima sisa barang</Button>}</Stack></TableCell></TableRow>)}</TableBody></Table></TableContainer>}</CardContent></Card>
    <Dialog open={dialog} onClose={() => !saving && setDialog(false)} fullWidth maxWidth="md"><DialogTitle sx={{ fontWeight: 850 }}>Buat pembelian inventori</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}><FormControl fullWidth><InputLabel id="purchase-supplier">Pemasok (opsional)</InputLabel><Select labelId="purchase-supplier" label="Pemasok (opsional)" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}><MenuItem value="">Tanpa pemasok</MenuItem>{suppliers.map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}</Select></FormControl>{!suppliers.length && <Alert severity="info">Belum ada pemasok aktif; pembelian tetap bisa dicatat tanpa pemasok.</Alert>}<TextField label="Estimasi tanggal tiba" type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />{lines.map((line, index) => <Stack key={index} direction={{ xs: "column", md: "row" }} spacing={1.2} sx={{ p: 1.5, border: "1px solid #e5ebf2", borderRadius: 2 }}><FormControl fullWidth><InputLabel id={`purchase-item-${index}`}>Bahan</InputLabel><Select labelId={`purchase-item-${index}`} label="Bahan" value={line.inventory_item_id} onChange={(e) => updateLine(index, "inventory_item_id", e.target.value)}><MenuItem value="">Pilih bahan</MenuItem>{items.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}</Select></FormControl><TextField label="Jumlah" type="number" slotProps={{ htmlInput: { min: .001, step: "any" } }} value={line.quantity} onChange={(e) => updateLine(index, "quantity", e.target.value)} /><TextField label="Harga satuan (Rp)" type="number" slotProps={{ htmlInput: { min: 0, step: "any" } }} value={line.unit_price} onChange={(e) => updateLine(index, "unit_price", e.target.value)} /><Button color="error" disabled={lines.length === 1} onClick={() => setLines((old) => old.filter((_, i) => i !== index))}>Hapus</Button></Stack>)}<Button variant="outlined" onClick={() => setLines((old) => [...old, { inventory_item_id: "", unit_id: "", quantity: "1", unit_price: "0" }])}>Tambah baris bahan</Button><TextField label="Catatan" multiline minRows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Stack></DialogContent><DialogActions><Button onClick={() => setDialog(false)} disabled={saving}>Batal</Button><Button variant="contained" onClick={() => void createPurchase()} disabled={saving || !items.length || lines.some((l) => !l.inventory_item_id || Number(l.quantity) <= 0)}>{saving ? "Menyimpan..." : "Simpan draft"}</Button></DialogActions></Dialog>
  </Box>;
}


