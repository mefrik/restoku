import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Avatar, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import FactCheckOutlinedIcon from "@mui/icons-material/FactCheckOutlined";
import PendingActionsOutlinedIcon from "@mui/icons-material/PendingActionsOutlined";
import { useListPagination } from "../common/useListPagination";
import { supabase } from "../../lib/supabase";
import FeedbackSnackbar from "../common/FeedbackSnackbar";
import { submitOnEnter } from "../common/submitOnEnter";

type Stocktake = { id: string; stocktake_number: string; title: string; description: string | null; status: string; created_at: string; completed_at: string | null };
type StocktakeLine = { id: string; stocktake_id: string; inventory_item_id: string; system_quantity: number; counted_quantity: number | null; notes: string | null; item?: { name: string; symbol: string } };

const RestaurantStocktakes = ({ restaurantId, canView, canCreate, canComplete, hasInventory = true, createRequest = 0, compactHeader = false }: { restaurantId: string; canView: boolean; canCreate: boolean; canComplete: boolean; hasInventory?: boolean; createRequest?: number; compactHeader?: boolean }) => {
  const [sessions, setSessions] = useState<Stocktake[]>([]);
  const { pageItems: pagedSessions, controls: sessionsPagination } = useListPagination(sessions);
  const [lines, setLines] = useState<StocktakeLine[]>([]);
  const { pageItems: pagedLines, controls: linesPagination } = useListPagination(lines);
  const [active, setActive] = useState<Stocktake | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadSessions = useCallback(async () => {
    if (!canView) { setLoading(false); return; }
    setLoading(true);
    const result = await supabase.from("inventory_stocktakes").select("id, stocktake_number, title, description, status, created_at, completed_at").eq("restaurant_id", restaurantId).order("created_at", { ascending: false });
    if (result.error) setError(result.error.message); else setSessions((result.data ?? []) as Stocktake[]);
    setLoading(false);
  }, [restaurantId, canView]);
  useEffect(() => { void loadSessions(); }, [loadSessions]);
  useEffect(() => { if (createRequest > 0 && canCreate && hasInventory) setDialog(true); }, [createRequest, canCreate, hasInventory]);

  const openSession = async (session: Stocktake) => {
    setActive(session); setError(""); setLines([]);
    const result = await supabase.from("inventory_stocktake_items").select("id, stocktake_id, inventory_item_id, system_quantity, counted_quantity, notes").eq("restaurant_id", restaurantId).eq("stocktake_id", session.id).order("created_at");
    if (result.error) { setError(result.error.message); return; }
    const rows = (result.data ?? []) as StocktakeLine[];
    const ids = [...new Set(rows.map((row) => row.inventory_item_id))];
    const items = ids.length ? await supabase.from("inventory_items").select("id, name, stock_unit_id").in("id", ids) : { data: [], error: null };
    if (items.error) { setError(items.error.message); return; }
    const unitIds = [...new Set((items.data ?? []).map((item) => item.stock_unit_id))];
    const units = unitIds.length ? await supabase.from("inventory_units").select("id, symbol").in("id", unitIds) : { data: [], error: null };
    if (units.error) { setError(units.error.message); return; }
    const unitMap = new Map((units.data ?? []).map((unit) => [unit.id, unit.symbol]));
    const itemMap = new Map((items.data ?? []).map((item) => [item.id, { name: item.name, symbol: unitMap.get(item.stock_unit_id) ?? "" }]));
    setLines(rows.map((row) => ({ ...row, item: itemMap.get(row.inventory_item_id) })));
  };

  const createSession = async () => {
    if (!title.trim()) return;
    setSaving(true); setError("");
    const result = await supabase.rpc("create_inventory_stocktake", { p_restaurant_id: restaurantId, p_title: title.trim(), p_inventory_item_ids: null, p_description: description.trim() || null, p_notes: null });
    if (result.error || !result.data) setError(result.error?.message ?? "Sesi stok opname tidak berhasil dibuat.");
    else { setNotice("Sesi stok opname dibuat. Masukkan jumlah fisik setiap stok."); setDialog(false); setTitle(""); setDescription(""); await loadSessions(); const created = sessions.find((row) => row.id === result.data); if (created) await openSession(created); else { const refreshed = await supabase.from("inventory_stocktakes").select("id, stocktake_number, title, description, status, created_at, completed_at").eq("id", result.data).single(); if (refreshed.data) await openSession(refreshed.data as Stocktake); } }
    setSaving(false);
  };

  const saveCount = async (line: StocktakeLine) => {
    if (!active || line.counted_quantity === null || Number(line.counted_quantity) < 0) return;
    setSaving(true); setError("");
    const { error: saveError } = await supabase.rpc("record_inventory_stocktake_count", { p_stocktake_id: active.id, p_inventory_item_id: line.inventory_item_id, p_counted_quantity: Number(line.counted_quantity), p_notes: line.notes || null });
    if (saveError) setError(saveError.message); else setNotice(`Hitungan ${line.item?.name ?? "stok"} disimpan.`);
    setSaving(false);
  };

  const complete = async () => {
    if (!active) return;
    setSaving(true); setError("");
    const { error: completeError } = await supabase.rpc("complete_inventory_stocktake", { p_stocktake_id: active.id });
    if (completeError) setError(completeError.message); else { setNotice("Stok opname selesai dan selisih sudah diterapkan ke saldo inventori."); setActive(null); await loadSessions(); }
    setSaving(false);
  };

  const allCounted = useMemo(() => lines.length > 0 && lines.every((line) => line.counted_quantity !== null), [lines]);
  return <Stack spacing={2}>
    <FeedbackSnackbar open={Boolean(error || notice)} severity={error ? "error" : "success"} message={error || notice} onClose={() => { setError(""); setNotice(""); }} />
    {!hasInventory && <Alert severity="info" sx={{ borderRadius: 2.5 }}>Tambahkan stok terlebih dahulu sebelum membuat stok opname.</Alert>}
    <Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3, overflow: "hidden" }}>
      <CardContent sx={{ p: { xs: 1.75, sm: 2.5 } }}>
        {!compactHeader&&<Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, mb: 2 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Riwayat stok opname</Typography><Typography variant="body2" color="text.secondary">Lihat sesi, lanjutkan penghitungan, atau periksa hasil opname yang sudah selesai.</Typography></Box>{canCreate && <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => setDialog(true)} disabled={!hasInventory} sx={{ borderRadius: 2.25, minHeight: 42, bgcolor: "#a64b0b", fontWeight: 800, "&:hover": { bgcolor: "#883d0a" } }}>Mulai stok opname</Button>}</Stack>}
        {loading ? <Box sx={{ py: 6, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : !sessions.length ? <Box sx={{ py: 5, textAlign: "center" }}><Typography sx={{ fontWeight: 800 }}>Belum ada sesi stok opname</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Buat sesi untuk membandingkan saldo sistem dengan jumlah fisik.</Typography></Box> : <TableContainer sx={{ border: "1px solid #eee7df", borderRadius: 2.5 }}><Table sx={{ minWidth: 760 }}><TableHead><TableRow sx={{ bgcolor: "#faf8f5" }}><TableCell sx={{ fontWeight: 850 }}>Sesi</TableCell><TableCell sx={{ fontWeight: 850 }}>Dibuat</TableCell><TableCell sx={{ fontWeight: 850 }}>Status</TableCell><TableCell align="right" sx={{ fontWeight: 850, width: 160 }}>Tindakan</TableCell></TableRow></TableHead><TableBody>{pagedSessions.map((session) => { const inProgress = session.status === "in_progress"; return <TableRow key={session.id} hover sx={{ "&:last-child td": { borderBottom: 0 } }}><TableCell sx={{ py: 1.6 }}><Typography sx={{ fontWeight: 850 }}>{session.title}</Typography><Typography variant="caption" color="text.secondary">{session.stocktake_number}{session.description ? ` · ${session.description}` : ""}</Typography></TableCell><TableCell><Typography variant="body2" sx={{ fontWeight: 650 }}>{new Date(session.created_at).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}</Typography><Typography variant="caption" color="text.secondary">{new Date(session.created_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</Typography></TableCell><TableCell><Chip size="small" label={inProgress ? "Berjalan" : session.status === "completed" ? "Selesai" : session.status} color={session.status === "completed" ? "success" : inProgress ? "warning" : "default"} sx={{ fontWeight: 750 }} /></TableCell><TableCell align="right"><Button size="small" variant={inProgress ? "contained" : "outlined"} color={inProgress ? "primary" : "inherit"} startIcon={inProgress ? <PlayArrowRoundedIcon /> : <VisibilityOutlinedIcon />} onClick={() => void openSession(session)} sx={{ borderRadius: 2, whiteSpace: "nowrap", ...(inProgress ? { bgcolor: "#a64b0b", "&:hover": { bgcolor: "#883d0a" } } : { borderColor: "#ded6cd", color: "#51463d" }) }}>{inProgress ? "Lanjutkan" : "Lihat detail"}</Button></TableCell></TableRow>; })}</TableBody></Table></TableContainer>}{sessionsPagination}
      </CardContent>
    </Card>
    {active && <Card elevation={0} sx={{ border: "1px solid #e8e1d9", borderRadius: 3, overflow: "hidden" }}><Box sx={{ p: { xs: 1.75, sm: 2.5 }, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}><Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ justifyContent: "space-between", alignItems: { md: "center" } }}><Box><Typography variant="overline" sx={{ color: "#a64b0b", fontWeight: 850 }}>DETAIL STOK OPNAME</Typography><Typography variant="h6" sx={{ fontWeight: 900 }}>{active.title}</Typography><Typography variant="body2" color="text.secondary">{active.stocktake_number} · {active.completed_at ? `Selesai ${new Date(active.completed_at).toLocaleDateString("id-ID")}` : "Hitung fisik, simpan setiap stok, lalu selesaikan sesi."}</Typography></Box><Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}><Chip label={active.status === "in_progress" ? "Berjalan" : "Selesai"} color={active.status === "completed" ? "success" : "warning"} sx={{ fontWeight: 750 }} />{active.status === "in_progress" && canComplete && <Button variant="contained" color="success" onClick={() => void complete()} disabled={saving || !allCounted} sx={{ borderRadius: 2, fontWeight: 800 }}>Selesaikan opname</Button>}</Stack></Stack></Box><CardContent sx={{ p: { xs: 1.75, sm: 2.5 } }}>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3,minmax(0,1fr))" }, gap: 1.25, mb: 2 }}>{[{label:"Jumlah stok",value:lines.length,icon:<Inventory2OutlinedIcon/>,color:"#a64b0b",bg:"#fbf0e4"},{label:"Sudah dihitung",value:lines.filter((line) => line.counted_quantity !== null).length,icon:<FactCheckOutlinedIcon/>,color:"#347653",bg:"#eaf5ef"},{label:"Belum dihitung",value:lines.filter((line) => line.counted_quantity === null).length,icon:<PendingActionsOutlinedIcon/>,color:"#3f6981",bg:"#eaf3f8"}].map((stat)=><Box key={stat.label} sx={{p:1.5,border:"1px solid #eee7df",borderRadius:2.5,display:"flex",alignItems:"center",gap:1.25}}><Avatar variant="rounded" sx={{width:42,height:42,borderRadius:2,bgcolor:stat.bg,color:stat.color}}>{stat.icon}</Avatar><Box><Typography variant="h6" sx={{fontWeight:850,color:stat.label==="Belum dihitung"&&stat.value>0?"#a64b0b":"inherit",lineHeight:1.1}}>{stat.value}</Typography><Typography variant="caption" color="text.secondary">{stat.label}</Typography></Box></Box>)}</Box>
      {!lines.length ? <Typography color="text.secondary">Sesi ini tidak memiliki stok.</Typography> : <TableContainer sx={{ border: "1px solid #eee7df", borderRadius: 2.5 }}><Table sx={{ minWidth: 900 }}><TableHead><TableRow sx={{ bgcolor: "#faf8f5" }}><TableCell sx={{ fontWeight: 800 }}>Stok</TableCell><TableCell align="right" sx={{ fontWeight: 800 }}>Saldo awal</TableCell><TableCell align="right" sx={{ fontWeight: 800 }}>Hitungan fisik</TableCell><TableCell align="right" sx={{ fontWeight: 800 }}>Selisih</TableCell><TableCell sx={{ fontWeight: 800 }}>Catatan</TableCell><TableCell align="right" sx={{ fontWeight: 800 }}>Tindakan</TableCell></TableRow></TableHead><TableBody>{pagedLines.map((line) => { const difference = line.counted_quantity === null ? null : Number(line.counted_quantity) - Number(line.system_quantity); return <TableRow key={line.id} hover><TableCell sx={{ fontWeight: 750 }}>{line.item?.name ?? "Stok"}</TableCell><TableCell align="right">{Number(line.system_quantity).toLocaleString("id-ID", { maximumFractionDigits: 4 })} {line.item?.symbol}</TableCell><TableCell align="right"><TextField size="small" type="number" disabled={active.status !== "in_progress" || !canCreate} value={line.counted_quantity ?? ""} onChange={(event) => setLines((old) => old.map((row) => row.id === line.id ? { ...row, counted_quantity: event.target.value === "" ? null : Number(event.target.value) } : row))} slotProps={{ htmlInput: { min: 0, step: "any" } }} sx={{ width: 135 }} /></TableCell><TableCell align="right"><Typography variant="body2" sx={{ fontWeight: 800, color: difference === null ? "text.secondary" : difference < 0 ? "error.main" : difference > 0 ? "success.main" : "text.primary" }}>{difference === null ? "—" : `${difference > 0 ? "+" : ""}${difference.toLocaleString("id-ID", { maximumFractionDigits: 4 })}`} {difference !== null ? line.item?.symbol : ""}</Typography></TableCell><TableCell><TextField size="small" disabled={active.status !== "in_progress" || !canCreate} value={line.notes ?? ""} onChange={(event) => setLines((old) => old.map((row) => row.id === line.id ? { ...row, notes: event.target.value } : row))} placeholder="Opsional" /></TableCell><TableCell align="right">{active.status === "in_progress" && canCreate && <Button size="small" variant="outlined" onClick={() => void saveCount(line)} disabled={saving || line.counted_quantity === null} sx={{ borderRadius: 1.75, whiteSpace: "nowrap" }}>Simpan</Button>}</TableCell></TableRow>; })}</TableBody></Table></TableContainer>}{linesPagination}</CardContent></Card>}
    <Dialog open={dialog} onClose={() => !saving && setDialog(false)} fullWidth maxWidth="sm" slotProps={{ paper: { sx: { borderRadius: 3.5, overflow: "hidden" } } }}><DialogTitle component="div" sx={{ p: 2.5, background: "linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}><Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}><FactCheckOutlinedIcon /></Avatar><Box><Typography component="div" variant="h6" sx={{ fontWeight: 900 }}>Mulai stok opname</Typography><Typography variant="body2" color="text.secondary">Buat sesi baru untuk mencatat jumlah fisik stok.</Typography></Box></Stack></DialogTitle><DialogContent onKeyDown={(event) => submitOnEnter(event, () => { if (!saving) void createSession(); })}><Stack spacing={2} sx={{ pt: 2.25 }}><TextField label="Nama sesi" required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Contoh: Opname akhir minggu" /><TextField label="Keterangan (opsional)" multiline minRows={2} value={description} onChange={(event) => setDescription(event.target.value)} /><Alert severity="info" sx={{ borderRadius: 2.25 }}>Saldo seluruh stok aktif akan disimpan sebagai snapshot saat sesi dimulai.</Alert></Stack></DialogContent><DialogActions sx={{ px: 2.5, pb: 2.25 }}><Button onClick={() => setDialog(false)} disabled={saving}>Batal</Button><Button variant="contained" onClick={() => void createSession()} disabled={saving || !title.trim()} sx={{ borderRadius: 2, bgcolor: "#a64b0b", "&:hover": { bgcolor: "#883d0a" } }}>{saving ? "Membuat..." : "Buat sesi"}</Button></DialogActions></Dialog>
  </Stack>;
};

export default RestaurantStocktakes;
