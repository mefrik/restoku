import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Autocomplete, Avatar, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, InputAdornment, MenuItem, Stack, Switch, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import PeopleAltRoundedIcon from "@mui/icons-material/PeopleAltRounded";
import PrintRoundedIcon from "@mui/icons-material/PrintRounded";
import QrCode2RoundedIcon from "@mui/icons-material/QrCode2Rounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import TableRestaurantRoundedIcon from "@mui/icons-material/TableRestaurantRounded";
import { QRCodeSVG } from "qrcode.react";
import { supabase } from "../../lib/supabase";
import FeedbackSnackbar from "../common/FeedbackSnackbar";
import { submitOnEnter } from "../common/submitOnEnter";
import { sortDiningTables, type TableSortMode } from "../../lib/diningTableSort";

type DiningTable = { id: string; table_name: string; area_name: string | null; capacity: number; qr_enabled: boolean; is_active: boolean; created_at: string };
type TableOrder = { table_id: string };
type TableForm = { name: string; area: string; capacity: string };
type Notice = { text: string; severity: "success" | "error" | "warning" };

const RestaurantTables = ({ restaurantId }: { restaurantId: string }) => {
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [activeOrderCounts, setActiveOrderCounts] = useState<Record<string, number>>({});
  const [requireTable, setRequireTable] = useState(false);
  const [allowQr, setAllowQr] = useState(false);
  const [tableSortMode, setTableSortMode] = useState<TableSortMode>("name");
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingTable, setSavingTable] = useState(false);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<DiningTable | null>(null);
  const [form, setForm] = useState<TableForm>({ name: "", area: "", capacity: "2" });
  const [qrTable, setQrTable] = useState<{ name: string; link: string } | null>(null);
  const [qrLoadingId, setQrLoadingId] = useState("");
  const [copied, setCopied] = useState(false);
  const qrRef = useRef<HTMLDivElement>(null);

  const load = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    const [tablesResult, settingsResult, ordersResult] = await Promise.all([
      supabase.from("restaurant_tables").select("id, table_name, area_name, capacity, qr_enabled, is_active, created_at").eq("restaurant_id", restaurantId).order("sort_order").order("table_name"),
      supabase.from("restaurant_settings").select("require_table_for_dine_in, allow_qr_ordering, table_sort_mode").eq("restaurant_id", restaurantId).maybeSingle(),
      supabase.rpc("list_active_dining_table_occupancy", { p_restaurant_id: restaurantId }),
    ]);
    const error = tablesResult.error ?? settingsResult.error ?? ordersResult.error;
    if (error) setNotice({ text: error.message, severity: "error" });
    if (!tablesResult.error) setTables(tablesResult.data ?? []);
    if (!settingsResult.error && settingsResult.data) {
      setRequireTable(Boolean(settingsResult.data.require_table_for_dine_in));
      setAllowQr(Boolean(settingsResult.data.allow_qr_ordering));
      setTableSortMode((settingsResult.data.table_sort_mode ?? "name") as TableSortMode);
    }
    if (!ordersResult.error) {
      const counts: Record<string, number> = {};
      (ordersResult.data ?? []).forEach((order: TableOrder) => { if (order.table_id) counts[order.table_id] = (counts[order.table_id] ?? 0) + 1; });
      setActiveOrderCounts(counts);
    }
    setLoading(false);
  };

  useEffect(() => {
    void load(true);
    const channel = supabase.channel(`table-orders-${restaurantId}`).on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurantId}` }, () => { void load(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [restaurantId]);

  const visibleTables = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("id-ID");
    return sortDiningTables(tables.filter((table) => !term || `${table.table_name} ${table.area_name ?? ""}`.toLocaleLowerCase("id-ID").includes(term)), tableSortMode);
  }, [tables, search, tableSortMode]);
  const areaOptions = useMemo(() => [...new Set(tables.map((table) => table.area_name?.trim()).filter((area): area is string => Boolean(area)))].sort((a, b) => a.localeCompare(b, "id-ID", { sensitivity: "base", numeric: true })), [tables]);
  const occupiedCount = tables.filter((table) => (activeOrderCounts[table.id] ?? 0) > 0).length;

  const savePolicy = async (field: "require_table_for_dine_in" | "allow_qr_ordering", value: boolean) => {
    setSavingSettings(true);
    const { error } = await supabase.from("restaurant_settings").update({ [field]: value }).eq("restaurant_id", restaurantId);
    if (error) setNotice({ text: error.message, severity: "error" });
    else {
      if (field === "require_table_for_dine_in") setRequireTable(value); else setAllowQr(value);
      setNotice({ text: "Pengaturan meja berhasil disimpan.", severity: "success" });
    }
    setSavingSettings(false);
  };
  const saveTableSortMode = async (value: TableSortMode) => {
    const previous = tableSortMode;
    setTableSortMode(value);
    setSavingSettings(true);
    const { error } = await supabase.from("restaurant_settings").update({ table_sort_mode: value }).eq("restaurant_id", restaurantId);
    if (error) { setTableSortMode(previous); setNotice({ text: error.message, severity: "error" }); }
    else setNotice({ text: "Urutan meja berhasil disimpan.", severity: "success" });
    setSavingSettings(false);
  };

  const openCreate = () => { setEditingTable(null); setForm({ name: "", area: "", capacity: "2" }); setFormOpen(true); };
  const openEdit = (table: DiningTable) => { setEditingTable(table); setForm({ name: table.table_name, area: table.area_name ?? "", capacity: String(table.capacity) }); setFormOpen(true); };
  const saveTable = async () => {
    if (!form.name.trim()) return;
    setSavingTable(true);
    const values = { table_name: form.name.trim(), area_name: form.area.trim() || null, capacity: Math.max(1, Number(form.capacity) || 1) };
    const result = editingTable
      ? await supabase.from("restaurant_tables").update(values).eq("id", editingTable.id).eq("restaurant_id", restaurantId)
      : await supabase.from("restaurant_tables").insert({ ...values, restaurant_id: restaurantId, sort_order: tables.length, is_active: true, qr_enabled: false });
    if (result.error) setNotice({ text: result.error.message, severity: "error" });
    else { setNotice({ text: editingTable ? "Meja berhasil diperbarui." : "Meja berhasil ditambahkan.", severity: "success" }); setFormOpen(false); await load(); }
    setSavingTable(false);
  };
  const toggleTable = async (table: DiningTable, patch: Partial<Pick<DiningTable, "is_active" | "qr_enabled">>) => {
    const { error } = await supabase.from("restaurant_tables").update(patch).eq("id", table.id).eq("restaurant_id", restaurantId);
    if (error) setNotice({ text: error.message, severity: "error" }); else await load();
  };

  const createQr = async (table: DiningTable) => {
    if (!allowQr || !table.is_active || !table.qr_enabled) return;
    setQrLoadingId(table.id);
    const { data, error } = await supabase.rpc("create_qr_ordering_session", { p_restaurant_id: restaurantId, p_table_id: table.id, p_expires_at: null });
    const result = data as { token?: string } | null;
    if (error || !result?.token) setNotice({ text: error?.message ?? "QR meja gagal dibuat.", severity: "error" });
    else {
      setQrTable({ name: table.table_name, link: `${window.location.origin}/order?token=${encodeURIComponent(result.token)}` });
      setCopied(false);
    }
    setQrLoadingId("");
  };
  const openLandingPage = () => { if (qrTable) window.open(qrTable.link, "_blank", "noopener,noreferrer"); };
  const printQr = () => {
    const svg = qrRef.current?.querySelector("svg")?.outerHTML;
    const popup = window.open("", "_blank", "width=440,height=620");
    if (!svg || !popup || !qrTable) { setNotice({ text: "Jendela cetak terblokir. Izinkan pop-up lalu coba lagi.", severity: "warning" }); return; }
    const safeName = qrTable.name.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char] ?? char));
    popup.document.write(`<!doctype html><html><head><title>QR Meja ${safeName}</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font:16px Arial,sans-serif;text-align:center;color:#25211e;padding:28px}.sheet{max-width:340px;margin:auto;border:1px solid #ddd;border-radius:20px;padding:24px}.sheet svg{width:240px;height:240px}.name{font-size:26px;font-weight:700;margin:14px 0 6px}</style></head><body><main class="sheet">${svg}<div class="name">Meja ${safeName}</div></main><script>window.onload=()=>{window.focus();window.print()}</script></body></html>`);
    popup.document.close();
  };

  if (loading) return <Box sx={{ py: 10, display: "grid", placeItems: "center" }}><CircularProgress sx={{ color: "#a64b0b" }} /></Box>;
  return <Box>
    <FeedbackSnackbar open={Boolean(notice)} severity={notice?.severity} message={notice?.text} onClose={() => setNotice(null)} />
    <Card elevation={0} sx={{ mb: 2.25, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)" }}><CardContent sx={{ px: { xs: 1.75, sm: 2.25 }, py: { xs: 1.75, sm: 2 }, "&:last-child": { pb: { xs: 1.75, sm: 2 } } }}><Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { xs: "stretch", sm: "center" }, justifyContent: "space-between" }}><Box><Stack direction="row" spacing={1.2} sx={{ alignItems: "center" }}><Avatar sx={{ bgcolor: "#f8e8d7", color: "#a64b0b" }}><TableRestaurantRoundedIcon /></Avatar><Box><Typography variant="h6" sx={{ fontWeight: 900, color: "#302922" }}>Meja restoran</Typography><Typography variant="body2" color="text.secondary">Atur area, kapasitas, layanan QR, dan pantau meja terisi.</Typography></Box></Stack></Box><Button variant="contained" startIcon={<AddRoundedIcon />} onClick={openCreate} sx={{ minHeight: 46, borderRadius: 2.5, bgcolor: "#a64b0b", fontWeight: 850, "&:hover": { bgcolor: "#883d0a" } }}>Tambah meja</Button></Stack></CardContent></Card>
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3,minmax(0,1fr))" }, gap: 1.5, mb: 2.25 }}>
      {[["Total meja", tables.length, <TableRestaurantRoundedIcon />], ["Terisi", occupiedCount, <PeopleAltRoundedIcon />], ["Kosong", Math.max(0, tables.length - occupiedCount), <QrCode2RoundedIcon />]].map(([label, count, icon]) => <Card key={String(label)} elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 2.75 }}><CardContent sx={{ display: "flex", alignItems: "center", gap: 1.5, py: "16px !important" }}><Avatar sx={{ width: 44, height: 44, bgcolor: "#f8e8d7", color: "#a64b0b" }}>{icon}</Avatar><Box><Typography variant="body2" color="text.secondary">{label}</Typography><Typography variant="h5" sx={{ lineHeight: 1.15, fontWeight: 900 }}>{count}</Typography></Box></CardContent></Card>)}
    </Box>
    <Card elevation={0} sx={{ mb: 2.25, border: "1px solid #eee7df", borderRadius: 2.75 }}><CardContent sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3,minmax(0,1fr))" }, gap: 1.25, py: "12px !important" }}><Box sx={{ p: 1.2, borderRadius: 2, bgcolor: "#fbf8f4" }}><FormControlLabel control={<Switch checked={requireTable} disabled={savingSettings} onChange={(event) => void savePolicy("require_table_for_dine_in", event.target.checked)} />} label={<Box><Typography sx={{ fontWeight: 800 }}>Wajib pilih meja</Typography><Typography variant="caption" color="text.secondary">Kasir harus memilih meja untuk pesanan Dine In.</Typography></Box>} /></Box><Box sx={{ p: 1.2, borderRadius: 2, bgcolor: "#fbf8f4" }}><FormControlLabel control={<Switch checked={allowQr} disabled={savingSettings} onChange={(event) => void savePolicy("allow_qr_ordering", event.target.checked)} />} label={<Box><Typography sx={{ fontWeight: 800 }}>Pemesanan melalui QR</Typography><Typography variant="caption" color="text.secondary">Aktifkan layanan QR agar QR meja bisa digunakan pelanggan.</Typography></Box>} /></Box><Box sx={{ p: 1.2, borderRadius: 2, bgcolor: "#fbf8f4" }}><TextField select fullWidth size="small" label="Urutkan meja" value={tableSortMode} disabled={savingSettings} onChange={(event) => void saveTableSortMode(event.target.value as TableSortMode)}><MenuItem value="created_at">Tanggal dibuat (terbaru)</MenuItem><MenuItem value="area">Area</MenuItem><MenuItem value="name">Nama meja</MenuItem></TextField><Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .5 }}>Urutan ini juga digunakan saat kasir memilih meja.</Typography></Box></CardContent></Card>
    <TextField fullWidth value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama meja atau area" slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ color: "#8b7764" }} /></InputAdornment> } }} sx={{ mb: 1.5, "& .MuiOutlinedInput-root": { minHeight: 48, borderRadius: 2.5, bgcolor: "#fff" } }} />
    {!tables.length ? <Card variant="outlined" sx={{ borderRadius: 3, borderStyle: "dashed", textAlign: "center", py: 5 }}><Avatar sx={{ mx: "auto", mb: 1.25, width: 52, height: 52, bgcolor: "#f8e8d7", color: "#a64b0b" }}><TableRestaurantRoundedIcon /></Avatar><Typography variant="h6" sx={{ fontWeight: 850 }}>Belum ada meja</Typography><Typography color="text.secondary" sx={{ mt: .5, mb: 2 }}>Tambahkan meja restoran untuk digunakan di kasir atau pemesanan QR.</Typography><Button variant="contained" startIcon={<AddRoundedIcon />} onClick={openCreate}>Tambah meja pertama</Button></Card> : !visibleTables.length ? <Alert severity="info">Meja tidak ditemukan. Coba kata pencarian lain.</Alert> : <TableContainer component={Card} elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 2.75 }}><Table sx={{ minWidth: 1020 }}><TableHead><TableRow sx={{ bgcolor: "#faf8f5" }}><TableCell sx={{ fontWeight: 850 }}>Meja</TableCell><TableCell sx={{ fontWeight: 850 }}>Area</TableCell><TableCell align="right" sx={{ fontWeight: 850 }}>Kapasitas</TableCell><TableCell sx={{ fontWeight: 850 }}>Ketersediaan</TableCell><TableCell sx={{ fontWeight: 850 }}>Status</TableCell><TableCell sx={{ fontWeight: 850 }}>Pemesanan QR</TableCell><TableCell align="right" sx={{ fontWeight: 850, minWidth: 190 }}>Tindakan</TableCell></TableRow></TableHead><TableBody>{visibleTables.map((table) => {
      const occupiedOrders = activeOrderCounts[table.id] ?? 0;
      const isOccupied = occupiedOrders > 0;
      return <TableRow key={table.id} hover sx={{ opacity: table.is_active ? 1 : .68, "&:last-child td": { borderBottom: 0 } }}>
        <TableCell sx={{ py: 1.5 }}><Stack direction="row" spacing={1.2} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ width: 38, height: 38, borderRadius: 1.75, bgcolor: isOccupied ? "#fff0ed" : "#eaf5ef", color: isOccupied ? "#b42318" : "#347653" }}><TableRestaurantRoundedIcon fontSize="small" /></Avatar><Typography sx={{ fontWeight: 850 }}>{table.table_name}</Typography></Stack></TableCell>
        <TableCell>{table.area_name || <Typography variant="body2" color="text.secondary">Belum diatur</Typography>}</TableCell>
        <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>{table.capacity} orang</TableCell>
        <TableCell><Chip size="small" label={isOccupied ? `Terisi${occupiedOrders > 1 ? ` · ${occupiedOrders} pesanan` : ""}` : "Kosong"} sx={{ fontWeight: 750, bgcolor: isOccupied ? "#fff0ed" : "#eaf5ef", color: isOccupied ? "#b42318" : "#347653" }} /></TableCell>
        <TableCell><FormControlLabel sx={{ m: 0 }} control={<Switch size="small" checked={table.is_active} onChange={(event) => void toggleTable(table, { is_active: event.target.checked })} />} label={<Typography variant="body2" sx={{ fontWeight: 700 }}>{table.is_active ? "Aktif" : "Nonaktif"}</Typography>} /></TableCell>
        <TableCell><FormControlLabel sx={{ m: 0 }} control={<Switch size="small" checked={table.qr_enabled} disabled={!table.is_active} onChange={(event) => void toggleTable(table, { qr_enabled: event.target.checked })} />} label={<Typography variant="body2" sx={{ fontWeight: 700 }}>{table.qr_enabled ? "Aktif" : "Nonaktif"}</Typography>} /></TableCell>
        <TableCell align="right"><Stack direction="row" spacing={.5} sx={{ justifyContent: "flex-end", alignItems: "center" }}><Button size="small" aria-label={`Edit ${table.table_name}`} startIcon={<EditRoundedIcon />} onClick={() => openEdit(table)} sx={{ borderRadius: 1.75, whiteSpace: "nowrap" }}>Edit</Button><Button variant={table.qr_enabled ? "contained" : "outlined"} size="small" startIcon={<QrCode2RoundedIcon />} disabled={!allowQr || !table.is_active || !table.qr_enabled || qrLoadingId === table.id} onClick={() => void createQr(table)} sx={{ minHeight: 36, borderRadius: 1.75, whiteSpace: "nowrap", ...(table.qr_enabled ? { bgcolor: "#a64b0b", "&:hover": { bgcolor: "#883d0a" } } : {}) }}>{qrLoadingId === table.id ? "Membuat…" : "QR"}</Button></Stack></TableCell>
      </TableRow>;
    })}</TableBody></Table></TableContainer>}

    <Dialog open={formOpen} onClose={() => !savingTable && setFormOpen(false)} fullWidth maxWidth="xs" slotProps={{ paper: { sx: { borderRadius: 3.5, overflow: "hidden" } } }}><DialogTitle component="div" sx={{ p: 2.5, background: "linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}><Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}><TableRestaurantRoundedIcon /></Avatar><Box><Typography component="div" variant="h6" sx={{ fontWeight: 900 }}>{editingTable ? "Edit meja" : "Tambah meja"}</Typography><Typography variant="body2" color="text.secondary">Atur nama, area, dan kapasitas meja.</Typography></Box></Stack></DialogTitle><DialogContent sx={{ pt: "20px !important" }} onKeyDown={(event) => submitOnEnter(event, () => { if (!savingTable) void saveTable(); })}><Stack spacing={2} sx={{ mt: .5 }}><TextField autoFocus label="Nama meja" placeholder="Contoh: T001" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><Autocomplete freeSolo options={areaOptions} value={form.area} onChange={(_, value) => setForm((current) => ({ ...current, area: value ?? "" }))} onInputChange={(_, value, reason) => { if (reason === "input") setForm((current) => ({ ...current, area: value })); }} renderInput={(params) => <TextField {...params} label="Area (opsional)" placeholder={areaOptions.length ? "Pilih area atau ketik area baru" : "Contoh: Teras"} />} /><TextField label="Kapasitas" type="number" value={form.capacity} onChange={(event) => setForm({ ...form, capacity: event.target.value })} slotProps={{ htmlInput: { min: 1 } }} /></Stack></DialogContent><DialogActions sx={{ px: 2.5, pb: 2.25 }}><Button onClick={() => setFormOpen(false)} disabled={savingTable}>Batal</Button><Button variant="contained" onClick={() => void saveTable()} disabled={savingTable || !form.name.trim()} sx={{ borderRadius: 2, bgcolor: "#a64b0b", "&:hover": { bgcolor: "#883d0a" } }}>{savingTable ? "Menyimpan…" : editingTable ? "Simpan perubahan" : "Tambah meja"}</Button></DialogActions></Dialog>
    <Dialog open={Boolean(qrTable)} onClose={() => setQrTable(null)} fullWidth maxWidth="sm" sx={{ "& .MuiDialog-paper": { borderRadius: 3.5 } }}><DialogTitle sx={{ fontWeight: 900, pb: 1 }}>QR pemesanan · Meja {qrTable?.name}</DialogTitle><DialogContent><Alert severity="info" sx={{ mb: 2 }}>Pindai QR untuk membuka landing page menu khusus meja ini. Halaman menampilkan menu dan ketersediaan terbaru.</Alert><Box sx={{ display: "grid", placeItems: "center", py: 1.5 }}><Card variant="outlined" sx={{ p: 2.5, borderRadius: 3, textAlign: "center", maxWidth: 320, width: "100%" }}><Box ref={qrRef} sx={{ display: "grid", placeItems: "center", mb: 1.4 }}><QRCodeSVG id="table-qr-code" value={qrTable?.link ?? ""} size={220} level="H" includeMargin /></Box><Typography variant="h6" sx={{ fontWeight: 900 }}>Meja {qrTable?.name}</Typography><Typography variant="body2" color="text.secondary">Pindai untuk melihat menu dan memesan</Typography></Card></Box><TextField fullWidth multiline minRows={2} value={qrTable?.link ?? ""} slotProps={{ input: { readOnly: true } }} /></DialogContent><DialogActions sx={{ p: 2.25, pt: 1, justifyContent: "space-between", flexWrap: "wrap", gap: .75 }}><Button onClick={() => setQrTable(null)}>Tutup</Button><Stack direction="row" spacing={.75} sx={{ flexWrap: "wrap" }}><Button startIcon={<ContentCopyRoundedIcon />} onClick={() => { if (qrTable) void navigator.clipboard.writeText(qrTable.link).then(() => setCopied(true)); }}>{copied ? "Tersalin" : "Salin link"}</Button><Button startIcon={<OpenInNewRoundedIcon />} onClick={openLandingPage}>Lihat landing page</Button><Button variant="contained" startIcon={<PrintRoundedIcon />} onClick={printQr} sx={{ bgcolor: "#a64b0b", "&:hover": { bgcolor: "#883d0a" } }}>Cetak QR</Button></Stack></DialogActions></Dialog>
  </Box>;
};

export default RestaurantTables;
