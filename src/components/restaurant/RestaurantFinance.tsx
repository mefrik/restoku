import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Alert, Avatar, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel, IconButton, MenuItem, Stack, Switch, TextField, Typography, } from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import ReceiptLongRoundedIcon from "@mui/icons-material/ReceiptLongRounded";
import PercentRoundedIcon from "@mui/icons-material/PercentRounded";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import CancelOutlinedIcon from "@mui/icons-material/CancelOutlined";
import CurrencyTextField from "../common/CurrencyTextField";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import CloudUploadRoundedIcon from "@mui/icons-material/CloudUploadRounded";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import RestaurantTabs from "./RestaurantTabs";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../contexts/AuthContext";
import { useListPagination } from "../common/useListPagination";
import FeedbackSnackbar from "../common/FeedbackSnackbar";
type Settings = {
    receipt_header: string | null;
    receipt_footer: string | null;
    receipt_image_url: string | null;
    rounding_increment: number;
};
type RestaurantInfo = {
    name: string;
    address: string | null;
    phone: string | null;
};
type Tax = {
    id: string;
    name: string;
    rate: number;
    is_inclusive: boolean;
    is_default: boolean;
    is_active: boolean;
};
type Charge = {
    id: string;
    name: string;
    charge_type: "percentage" | "fixed";
    charge_value: number;
    is_default: boolean;
    is_active: boolean;
};
type CancellationReason = {
    id: string;
    name: string;
    is_active: boolean;
    sort_order: number;
};
type Entry = Tax | Charge;
const initialSettings: Settings = { receipt_header: "", receipt_footer: "", receipt_image_url: null, rounding_increment: 1 };
const paymentMethodOptions = [{ value: "cash", label: "Tunai" }, { value: "bank_transfer", label: "Transfer" }, { value: "qris", label: "QRIS" }, { value: "e_wallet", label: "E-wallet" }, { value: "cryptocurrency", label: "Cryptocurrency" }];
const defaultCashSuggestions = [20000, 50000, 100000];
const money = (v: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(v);
export default function RestaurantFinance({ restaurantId }: {
    restaurantId: string;
}) {
    const { user } = useAuth();
    const [tab, setTab] = useState("receipt");
    const [settings, setSettings] = useState(initialSettings);
    const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
    const [receiptWidth, setReceiptWidth] = useState<58 | 80>(58);
    const [taxes, setTaxes] = useState<Tax[]>([]);
    const [charges, setCharges] = useState<Charge[]>([]);
    const [cancellationReasons, setCancellationReasons] = useState<CancellationReason[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState<{
        text: string;
        severity: "success" | "error";
    } | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const [editKind, setEditKind] = useState<"tax" | "charge">("tax");
    const [editing, setEditing] = useState<Entry | null>(null);
    const [formOpen, setFormOpen] = useState(false);
    const [form, setForm] = useState({ name: "", rate: "", type: "percentage", value: "" });
    const [hasOrders, setHasOrders] = useState(false);
    const [reasonDialog, setReasonDialog] = useState(false);
    const [editingReason, setEditingReason] = useState<CancellationReason | null>(null);
    const [reasonName, setReasonName] = useState("");
    const [enabledPaymentMethods, setEnabledPaymentMethods] = useState<string[]>(paymentMethodOptions.map((method) => method.value));
    const [cashSuggestions, setCashSuggestions] = useState<number[]>(defaultCashSuggestions);
    const [newCashSuggestion, setNewCashSuggestion] = useState("");
    const [paymentSaveState, setPaymentSaveState] = useState<"idle" | "saving" | "saved">("idle");
    const [roundingSaving, setRoundingSaving] = useState(false);
    const paymentSettingsSnapshotRef = useRef<string | null>(null);
    const { pageItems: pagedTaxes, controls: taxPagination } = useListPagination(taxes);
    const { pageItems: pagedCharges, controls: chargePagination } = useListPagination(charges);
    const { pageItems: pagedReasons, controls: reasonPagination } = useListPagination(cancellationReasons);
    const load = async () => { setLoading(true); const [restaurantResult, settingResult, taxResult, chargeResult, orderResult, reasonResult] = await Promise.all([supabase.from("restaurants").select("name, address, phone").eq("id", restaurantId).maybeSingle(), supabase.from("restaurant_settings").select("receipt_header, receipt_footer, receipt_image_url, rounding_increment, enabled_payment_methods, cash_received_suggestions").eq("restaurant_id", restaurantId).maybeSingle(), supabase.from("restaurant_tax_rates").select("id, name, rate, is_inclusive, is_default, is_active").eq("restaurant_id", restaurantId).order("created_at"), supabase.from("restaurant_service_charges").select("id, name, charge_type, charge_value, is_default, is_active").eq("restaurant_id", restaurantId).order("created_at"), supabase.from("orders").select("id", { count: "exact", head: true }).eq("restaurant_id", restaurantId), supabase.from("restaurant_cancellation_reasons").select("id, name, is_active, sort_order").eq("restaurant_id", restaurantId).order("sort_order").order("name"),]); const error = restaurantResult.error ?? settingResult.error ?? taxResult.error ?? chargeResult.error ?? orderResult.error ?? reasonResult.error; if (error)
        setNotice({ text: error.message, severity: "error" }); if (restaurantResult.data)
        setRestaurant(restaurantResult.data); if (settingResult.data) {
        setSettings({ ...initialSettings, ...settingResult.data });
        const loadedMethods = [...new Set(["cash", ...(Array.isArray(settingResult.data.enabled_payment_methods) ? settingResult.data.enabled_payment_methods : paymentMethodOptions.map((method) => method.value))])];
        const loadedSuggestions = Array.isArray(settingResult.data.cash_received_suggestions) ? settingResult.data.cash_received_suggestions.map(Number).filter((amount: number) => Number.isFinite(amount) && amount > 0) : defaultCashSuggestions;
        setEnabledPaymentMethods(loadedMethods); setCashSuggestions(loadedSuggestions);
        paymentSettingsSnapshotRef.current = JSON.stringify({ enabledPaymentMethods: loadedMethods, cashSuggestions: loadedSuggestions }); setPaymentSaveState("saved");
        } if (taxResult.data)
        setTaxes(taxResult.data); if (chargeResult.data)
        setCharges(chargeResult.data); if (reasonResult.data)
        setCancellationReasons(reasonResult.data); if (!orderResult.error)
        setHasOrders((orderResult.count ?? 0) > 0); setLoading(false); };
    useEffect(() => { void load(); }, [restaurantId]);
    useEffect(() => {
        if (!paymentSettingsSnapshotRef.current) return;
        const enabledMethods = [...new Set(["cash", ...enabledPaymentMethods])];
        const suggestions = [...new Set(cashSuggestions)].filter((amount) => Number.isFinite(amount) && amount > 0).sort((a, b) => a - b);
        const snapshot = JSON.stringify({ enabledPaymentMethods: enabledMethods, cashSuggestions: suggestions });
        if (snapshot === paymentSettingsSnapshotRef.current) return;
        const timer = window.setTimeout(async () => {
            setPaymentSaveState("saving");
            const { error } = await supabase.from("restaurant_settings").update({ enabled_payment_methods: enabledMethods, cash_received_suggestions: suggestions }).eq("restaurant_id", restaurantId);
            if (error) {
                setPaymentSaveState("idle");
                setNotice({ text: `Pengaturan metode pembayaran gagal disimpan: ${error.message}`, severity: "error" });
                return;
            }
            paymentSettingsSnapshotRef.current = snapshot;
            setPaymentSaveState("saved");
        }, 450);
        return () => window.clearTimeout(timer);
    }, [enabledPaymentMethods, cashSuggestions, restaurantId]);
    const saveReceipt = async () => { setSaving(true); let imageUrl = settings.receipt_image_url; if (file) {
        const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = restaurantId + "/receipt/" + crypto.randomUUID() + "." + ext;
        const { error: uploadError } = await supabase.storage.from("menu-product-images").upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) {
            setNotice({ text: uploadError.message, severity: "error" });
            setSaving(false);
            return;
        }
        imageUrl = supabase.storage.from("menu-product-images").getPublicUrl(path).data.publicUrl;
    } const { error } = await supabase.from("restaurant_settings").update({ receipt_header: settings.receipt_header?.trim() || null, receipt_footer: settings.receipt_footer?.trim() || null, receipt_image_url: imageUrl, }).eq("restaurant_id", restaurantId); if (error)
        setNotice({ text: error.message, severity: "error" });
    else {
        setSettings({ ...settings, receipt_image_url: imageUrl });
        setFile(null);
        setNotice({ text: "Pengaturan struk tersimpan.", severity: "success" });
    } setSaving(false); };
    const saveRoundingIncrement = async (value: number) => {
        const previous = settings.rounding_increment;
        setSettings((current) => ({ ...current, rounding_increment: value }));
        setRoundingSaving(true);
        const { error } = await supabase.from("restaurant_settings").update({ rounding_increment: value }).eq("restaurant_id", restaurantId);
        if (error) {
            setSettings((current) => ({ ...current, rounding_increment: previous }));
            setNotice({ text: `Pembulatan pembayaran gagal disimpan: ${error.message}`, severity: "error" });
        }
        setRoundingSaving(false);
    };
    const addCashSuggestion = () => { const amount = Number(newCashSuggestion); if (!Number.isFinite(amount) || amount <= 0) return; setCashSuggestions((current) => [...new Set([...current, amount])].sort((a, b) => a - b)); setNewCashSuggestion(""); };
    const openForm = (kind: "tax" | "charge", entry?: Entry) => { setEditKind(kind); setFormOpen(true); setEditing(entry ?? null); setForm(entry ? (kind === "tax" ? { name: entry.name, rate: String((entry as Tax).rate), type: "percentage", value: "" } : { name: entry.name, rate: "", type: (entry as Charge).charge_type, value: String((entry as Charge).charge_value) }) : { name: "", rate: "", type: "percentage", value: "" }); };
    const saveEntry = async () => { if (!form.name.trim())
        return; setSaving(true); const payload = editKind === "tax" ? { name: form.name.trim(), rate: Number(form.rate), is_inclusive: false } : { name: form.name.trim(), charge_type: form.type, charge_value: Number(form.value) }; const table = editKind === "tax" ? "restaurant_tax_rates" : "restaurant_service_charges"; const query = editing ? supabase.from(table).update(payload).eq("restaurant_id", restaurantId).eq("id", editing.id) : supabase.from(table).insert({ ...payload, ...(editKind === "tax" ? { is_inclusive: false } : {}), restaurant_id: restaurantId, is_active: true, is_default: false }); const { error } = await query; if (error)
        setNotice({ text: error.message, severity: "error" });
    else {
        setEditing(null);
        setFormOpen(false);
        setNotice({ text: "Pengaturan berhasil disimpan.", severity: "success" });
        await load();
    } setSaving(false); };
    const toggleEntry = async (kind: "tax" | "charge", entry: Entry, field: "is_active" | "is_default") => { const table = kind === "tax" ? "restaurant_tax_rates" : "restaurant_service_charges"; if (field === "is_default") {
        const { error: clearError } = await supabase.from(table).update({ is_default: false }).eq("restaurant_id", restaurantId);
        if (clearError) {
            setNotice({ text: clearError.message, severity: "error" });
            return;
        }
    } const { error } = await supabase.from(table).update({ [field]: !entry[field] }).eq("restaurant_id", restaurantId).eq("id", entry.id); if (error)
        setNotice({ text: error.message, severity: "error" });
    else
        await load(); };
    const deleteEntry = async (kind: "tax" | "charge", entry: Entry) => { if (!window.confirm("Hapus " + entry.name + "?"))
        return; const table = kind === "tax" ? "restaurant_tax_rates" : "restaurant_service_charges"; const { error } = await supabase.from(table).delete().eq("restaurant_id", restaurantId).eq("id", entry.id); if (error)
        setNotice({ text: error.message, severity: "error" });
    else {
        setNotice({ text: "Pengaturan dihapus.", severity: "success" });
        await load();
    } };
    const openReasonForm = (entry?: CancellationReason) => { setEditingReason(entry ?? null); setReasonName(entry?.name ?? ""); setReasonDialog(true); };
    const saveReason = async () => { const name = reasonName.trim(); if (name.length < 2)
        return; setSaving(true); const query = editingReason ? supabase.from("restaurant_cancellation_reasons").update({ name }).eq("restaurant_id", restaurantId).eq("id", editingReason.id) : supabase.from("restaurant_cancellation_reasons").insert({ restaurant_id: restaurantId, name, sort_order: cancellationReasons.length, created_by: user?.id ?? null }); const { error } = await query; if (error)
        setNotice({ text: error.message, severity: "error" });
    else {
        setNotice({ text: editingReason ? "Alasan pembatalan diperbarui." : "Alasan pembatalan ditambahkan.", severity: "success" });
        setReasonDialog(false);
        setEditingReason(null);
        setReasonName("");
        await load();
    } setSaving(false); };
    const toggleReason = async (entry: CancellationReason) => { const { error } = await supabase.from("restaurant_cancellation_reasons").update({ is_active: !entry.is_active }).eq("restaurant_id", restaurantId).eq("id", entry.id); if (error)
        setNotice({ text: error.message, severity: "error" });
    else
        await load(); };
    const deleteReason = async (entry: CancellationReason) => { if (!window.confirm(`Hapus alasan “${entry.name}” dari pilihan pembatalan? Catatan transaksi lama tetap tersimpan.`))
        return; const { error } = await supabase.from("restaurant_cancellation_reasons").delete().eq("restaurant_id", restaurantId).eq("id", entry.id); if (error)
        setNotice({ text: error.message, severity: "error" });
    else {
        setNotice({ text: "Alasan dihapus dari pilihan pembatalan.", severity: "success" });
        await load();
    } };
    const chooseImage = (event: ChangeEvent<HTMLInputElement>) => { const next = event.target.files?.[0]; if (!next)
        return; if (!next.type.startsWith("image/") || next.size > 1024 * 1024) {
        setNotice({ text: "Pilih foto berformat gambar dengan ukuran maksimal 1 MB.", severity: "error" });
        return;
    } setFile(next); };
    if (loading)
        return <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
        <CircularProgress />
        </Box>;
    const previewTax = taxes.find((tax) => tax.is_active && tax.is_default);
    const previewCharge = charges.find((charge) => charge.is_active && charge.is_default);
    const previewTaxAmount = previewTax ? 50000 * Number(previewTax.rate) / 100 : 0;
    const previewChargeAmount = previewCharge ? previewCharge.charge_type === "percentage" ? 50000 * Number(previewCharge.charge_value) / 100 : Number(previewCharge.charge_value) : 0;
    const cashierName = String(user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? user?.email?.split("@")[0] ?? "Kasir");
    const row = (kind: "tax" | "charge", entry: Entry) => {
        const label = kind === "tax" ? (entry as Tax).rate + "%" : (entry as Charge).charge_type === "percentage" ? (entry as Charge).charge_value + "%" : money((entry as Charge).charge_value);
        return <Card key={entry.id} variant="outlined" sx={{ borderRadius: 2.5 }}>
        <CardContent sx={{ display: "flex", flexWrap: { xs: "wrap", sm: "nowrap" }, alignItems: "center", gap: 1.5, py: "12px !important" }}>      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 800 }}>{entry.name}</Typography>
        <Typography variant="body2" color="text.secondary">{label}</Typography>
        </Box>      <Chip size="small" label={entry.is_active ? "Aktif" : "Nonaktif"} color={entry.is_active ? "success" : "default"}/>      <FormControlLabel sx={{ mr: 0 }} control={<Switch size="small" checked={entry.is_active} onChange={() => void toggleEntry(kind, entry, "is_active")}/>} label="Aktif"/>      <FormControlLabel sx={{ mr: 0 }} control={<Switch size="small" checked={entry.is_default} disabled={!entry.is_active} onChange={() => void toggleEntry(kind, entry, "is_default")}/>} label="Dipakai"/>      <IconButton aria-label="Edit" disabled={hasOrders} onClick={() => openForm(kind, entry)}>
        <EditOutlinedIcon />
        </IconButton>      <IconButton aria-label="Hapus" color="error" disabled={hasOrders} onClick={() => void deleteEntry(kind, entry)}>
        <DeleteOutlineRoundedIcon />
        </IconButton>    </CardContent>
        </Card>;
    };
    const bannerContent = tab === "receipt" ? { title: "Pengaturan struk", description: "Atur identitas dan tampilan struk pembayaran." } : tab === "tax" ? { title: "Pajak & Layanan", description: "Atur pajak dan biaya layanan yang digunakan pada transaksi." } : tab === "payments" ? { title: "Pengaturan pembayaran", description: "Atur metode pembayaran, pembulatan tagihan, dan nominal cepat untuk pembayaran tunai." } : { title: "Alasan Pembatalan", description: "Kelola alasan yang dicatat saat pesanan dibatalkan." };
    return <Box>    <Box sx={{ mb: 2.25 }}>
    <RestaurantTabs value={tab} onChange={setTab} ariaLabel="Bagian finance" tabs={[{ value: "receipt", label: "Struk" }, { value: "tax", label: "Pajak & Layanan" }, { value: "payments", label: "Pengaturan pembayaran" }, { value: "reasons", label: "Alasan Pembatalan" }]}/>
    </Box>    <Card elevation={0} sx={{ mb: 2.25, p: { xs: 1.75, sm: 2.25 }, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)" }}>      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>        <Avatar sx={{ width: 48, height: 48, bgcolor: "#f8e8d7", color: "#a64b0b" }}>{tab === "receipt" ? <ReceiptLongRoundedIcon /> : tab === "payments" ? <PaymentsOutlinedIcon /> : <PercentRoundedIcon />}</Avatar>        <Box sx={{ flex: 1 }}>
    <Typography variant="h5" sx={{ fontWeight: 850, color: "#29231e" }}>{bannerContent.title}</Typography>
    <Typography variant="body2" color="text.secondary">{bannerContent.description}</Typography>
    </Box>        {tab === "receipt" && <Button variant="contained" onClick={() => void saveReceipt()} disabled={saving} sx={{ minHeight: 42, whiteSpace: "nowrap", ml: { xs: "auto", sm: 0 } }}>{saving ? "Menyimpan..." : "Simpan pengaturan"}</Button>}        {tab === "tax" && <Stack direction="row" spacing={1} sx={{ ml: { xs: "auto", sm: 0 } }}>
        <Button variant="outlined" startIcon={<AddRoundedIcon />} onClick={() => openForm("charge")}>Tambah layanan</Button>
        <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => openForm("tax")}>Tambah pajak</Button>
    </Stack>}        {tab === "reasons" && <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => openReasonForm()} sx={{ minHeight: 42, whiteSpace: "nowrap", ml: { xs: "auto", sm: 0 } }}>Tambah alasan</Button>}      </Stack>    </Card>    <FeedbackSnackbar open={Boolean(notice)} severity={notice?.severity} message={notice?.text} onClose={() => setNotice(null)} />    {tab === "receipt" && <Card elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 3 }}>
        <CardContent sx={{ p: { xs: 2, md: 3 } }}>      <Typography variant="h6" sx={{ fontWeight: 850, mb: 2 }}>Pengaturan struk</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) minmax(320px, .8fr)" }, gap: 2.5, alignItems: "start" }}>      <Stack spacing={2.25}>        <Card variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: "#fffcf8" }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" } }}>          <Box sx={{ width: 112, height: 92, borderRadius: 2, bgcolor: "#f4ede5", display: "grid", placeItems: "center", overflow: "hidden" }}>{file ? <Box component="img" src={URL.createObjectURL(file)} alt="Preview foto struk" sx={{ width: "100%", height: "100%", objectFit: "contain" }}/> : settings.receipt_image_url ? <Box component="img" src={settings.receipt_image_url} alt="Foto struk" sx={{ width: "100%", height: "100%", objectFit: "contain" }}/> : <ReceiptLongRoundedIcon sx={{ color: "#a64b0b", fontSize: 35 }}/>}</Box>          <Box sx={{ flex: 1 }}>
        <Typography sx={{ fontWeight: 800 }}>Foto di bagian atas struk</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Gunakan logo atau foto identitas restoran. JPG, PNG, WEBP, maksimal 1 MB.</Typography>
        <Stack direction="row" spacing={1}>
        <Button component="label" variant="outlined" startIcon={<CloudUploadRoundedIcon />} sx={{ minHeight: 44 }}>Unggah foto<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={chooseImage}/>
        </Button>{(file || settings.receipt_image_url) && <Button color="error" onClick={() => { setFile(null); setSettings({ ...settings, receipt_image_url: null }); }}>Hapus foto</Button>}</Stack>
        </Box>        </Stack>
        </Card>        <TextField label="Pesan tambahan di bagian atas" value={settings.receipt_header ?? ""} onChange={(e) => setSettings({ ...settings, receipt_header: e.target.value })} multiline minRows={2} helperText="Nama restoran, alamat, dan telepon akan ditampilkan otomatis."/>        <TextField label="Footer struk" value={settings.receipt_footer ?? ""} onChange={(e) => setSettings({ ...settings, receipt_footer: e.target.value })} multiline minRows={2} helperText="Contoh: Terima kasih telah berkunjung · Instagram @restoran · Bantuan (021) 123456."/>        <Divider />
        </Stack>        <Card variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2.5, bgcolor: "#fbfaf8" }}>          <Stack direction={{ xs: "column", sm: "row" }} sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, gap: 1.5, mb: 2 }}>            <Box>
        <Stack direction="row" spacing={.8} sx={{ alignItems: "center" }}>
        <PrintOutlinedIcon sx={{ color: "#a64b0b" }}/>
        <Typography sx={{ fontWeight: 850 }}>Preview struk</Typography>
        </Stack>
        <Typography variant="caption" color="text.secondary">Pratinjau thermal dengan identitas restoranmu.</Typography>
        </Box>            <Stack direction="row" sx={{ p: .5, gap: .5, bgcolor: "#f0ece7", borderRadius: 2 }}>              {[58, 80].map((width) => <Button key={width} size="small" variant={receiptWidth === width ? "contained" : "text"} onClick={() => setReceiptWidth(width as 58 | 80)} sx={{ minWidth: 72, minHeight: 40, fontWeight: 800 }}>{width} mm</Button>)}            </Stack>          </Stack>          <Box sx={{ display: "flex", justifyContent: "center", p: { xs: 1, sm: 2 }, bgcolor: "#eeeae5", borderRadius: 2, overflow: "auto" }}>            <Box sx={{ width: receiptWidth === 58 ? "58mm" : "80mm", maxWidth: "100%", minWidth: 195, p: 2, bgcolor: "#fff", color: "#26221e", boxShadow: "0 5px 20px rgba(38,34,30,.12)", fontFamily: "'Courier New', monospace" }}>              {(file || settings.receipt_image_url) && <Box component="img" src={file ? URL.createObjectURL(file) : settings.receipt_image_url ?? undefined} alt="Logo struk" sx={{ display: "block", width: "62%", maxHeight: 64, objectFit: "contain", mx: "auto", mb: 1 }}/>}              <Typography align="center" sx={{ fontFamily: "inherit", fontWeight: 900, fontSize: 14 }}>{restaurant?.name || "Nama Restoran"}</Typography>              {restaurant?.address && <Typography align="center" sx={{ fontFamily: "inherit", fontSize: 10, mt: .4 }}>{restaurant.address}</Typography>}              {restaurant?.phone && <Typography align="center" sx={{ fontFamily: "inherit", fontSize: 10 }}>Tel. {restaurant.phone}</Typography>}              {settings.receipt_header && <Typography align="center" sx={{ fontFamily: "inherit", fontSize: 10, mt: .75, whiteSpace: "pre-wrap" }}>{settings.receipt_header}</Typography>}              <Divider sx={{ my: 1, borderColor: "#7b736b", borderStyle: "dashed" }}/>              <Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}>
        <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>Invoice: INV-20261201143052-001</Typography>
        <Typography sx={{ fontFamily: "inherit", fontSize: 10, textAlign: "right" }}>Kasir: {cashierName}</Typography>
        </Stack>              <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>01/12/2026 · Dine In</Typography>              <Divider sx={{ my: 1, borderColor: "#b8afa6", borderStyle: "dashed" }}/>              <Stack direction="row" sx={{ justifyContent: "space-between" }}>
        <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>Nasi Goreng × 2</Typography>
        <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>{money(50000)}</Typography>
        </Stack>              <Divider sx={{ my: .8, borderColor: "#7b736b", borderStyle: "dashed" }}/>              <Stack direction="row" sx={{ justifyContent: "space-between", mt: .6 }}>
        <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>Subtotal</Typography>
        <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>{money(50000)}</Typography>
        </Stack>              {previewTax && <Stack direction="row" sx={{ justifyContent: "space-between" }}>
            <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>{previewTax.name} {previewTax.rate}%</Typography>
            <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>{money(previewTaxAmount)}</Typography>
            </Stack>}              {previewCharge && <Stack direction="row" sx={{ justifyContent: "space-between" }}>
            <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>{previewCharge.name}</Typography>
            <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>{money(previewChargeAmount)}</Typography>
            </Stack>}              <Divider sx={{ my: .8, borderColor: "#b8afa6", borderStyle: "dashed" }}/>              <Stack direction="row" sx={{ justifyContent: "space-between" }}>
        <Typography sx={{ fontFamily: "inherit", fontWeight: 900, fontSize: 11 }}>GRAND TOTAL</Typography>
        <Typography sx={{ fontFamily: "inherit", fontWeight: 900, fontSize: 11 }}>{money(50000 + previewTaxAmount + previewChargeAmount)}</Typography>
        </Stack>              <Typography align="center" sx={{ mt: 1.4, fontFamily: "inherit", fontSize: 10, whiteSpace: "pre-wrap" }}>{settings.receipt_footer || "Terima kasih atas kunjungan Anda."}</Typography>            </Box>          </Box>        </Card>    </Box>    </CardContent>
        </Card>}    {tab === "tax" && <Stack spacing={2}>      {hasOrders && <Alert severity="info">Pajak dan layanan sudah dipakai oleh transaksi. Data tidak dapat diedit atau dihapus agar riwayat tetap akurat; status aktif dan pilihan pemakaian masih dapat diatur.</Alert>}      <Card elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 3 }}>
        <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 2 }}>
        <Box>
        <Typography variant="h6" sx={{ fontWeight: 850 }}>Pajak</Typography>
        <Typography variant="body2" color="text.secondary">Tentukan pajak default yang dipakai saat transaksi.</Typography>
        </Box>
        </Stack>        <Stack spacing={1}>{pagedTaxes.map((entry) => row("tax", entry))}{!taxes.length && <Typography color="text.secondary">Belum ada pajak. Transaksi akan tanpa pajak.</Typography>}</Stack>{taxPagination}      </CardContent>
        </Card>      <Card elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 3 }}>
        <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 2 }}>
        <Box>
        <Typography variant="h6" sx={{ fontWeight: 850 }}>Biaya layanan</Typography>
        <Typography variant="body2" color="text.secondary">Pilih biaya persentase atau nominal tetap.</Typography>
        </Box>
        </Stack>        <Stack spacing={1}>{pagedCharges.map((entry) => row("charge", entry))}{!charges.length && <Typography color="text.secondary">Belum ada biaya layanan.</Typography>}</Stack>{chargePagination}      </CardContent>
        </Card>    </Stack>}
    {tab === "payments" && <Stack spacing={2}>
      <Card elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 3 }}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 2, mb: 0.5 }}><Typography variant="h6" sx={{ fontWeight: 850 }}>Metode Pembayaran</Typography><Typography variant="caption" color="text.secondary" aria-live="polite">{paymentSaveState === "saving" ? "Menyimpan otomatis..." : paymentSaveState === "saved" ? "Tersimpan otomatis" : ""}</Typography></Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Metode aktif ditampilkan pada kasir. Tunai selalu tersedia.</Typography>
        <Stack spacing={1}>{paymentMethodOptions.map((method) => <Card key={method.value} variant="outlined" sx={{ borderRadius: 2.5 }}><CardContent sx={{ py: "10px !important", display: "flex", alignItems: "center", justifyContent: "space-between" }}><Box><Typography sx={{ fontWeight: 800 }}>{method.label}</Typography>{method.value === "cash" && <Typography variant="caption" color="text.secondary">Metode default dan wajib tersedia</Typography>}</Box><FormControlLabel sx={{ mr: 0 }} label={enabledPaymentMethods.includes(method.value) ? "Aktif" : "Nonaktif"} control={<Switch checked={enabledPaymentMethods.includes(method.value)} disabled={method.value === "cash"} onChange={() => setEnabledPaymentMethods((current) => current.includes(method.value) ? current.filter((value) => value !== method.value) : [...current, method.value])} />} /></CardContent></Card>)}</Stack>
      </CardContent></Card>
      <Card elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 3 }}><CardContent sx={{ p: { xs: 2, md: 2.5 }, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 2 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Pembulatan pembayaran</Typography><Typography variant="body2" color="text.secondary">Grand total dibulatkan ke kelipatan terdekat. {roundingSaving ? "Menyimpan…" : ""}</Typography></Box><TextField select label="Kelipatan pembulatan" value={settings.rounding_increment} onChange={(event) => void saveRoundingIncrement(Number(event.target.value))} sx={{ width: { xs: "100%", sm: 300 } }}>{[1, 10, 50, 100, 500, 1000].map((value) => <MenuItem key={value} value={value}>{value === 1 ? "Tanpa pembulatan" : "Kelipatan " + money(value)}</MenuItem>)}</TextField></CardContent></Card>
      <Card elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 3 }}><CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
        <Typography variant="h6" sx={{ fontWeight: 850 }}>Nominal cepat pembayaran tunai</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Atur nominal yang sering diterima. Tombol nominal ini membantu kasir mengisi uang diterima lebih cepat. Nominal tagihan tetap tersedia sebagai “Uang pas”.</Typography>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" }, mb: 1.5 }}><CurrencyTextField label="Nominal diterima" value={newCashSuggestion} onValueChange={setNewCashSuggestion} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addCashSuggestion(); } }} sx={{ maxWidth: { sm: 360 }, flex: 1 }} /><Button variant="outlined" startIcon={<AddRoundedIcon />} onClick={addCashSuggestion} sx={{ minHeight: 52 }}>Tambah nominal</Button></Stack>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>{cashSuggestions.map((amount) => <Chip key={amount} label={money(amount)} onDelete={() => setCashSuggestions((current) => current.filter((value) => value !== amount))} />)}{cashSuggestions.length === 0 && <Typography variant="body2" color="text.secondary">Belum ada nominal cepat. Kasir tetap bisa mengetik secara manual.</Typography>}</Box>
      </CardContent></Card>
    </Stack>}
    {tab === "reasons" && <Card elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 3 }}>
        <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>      <Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1.5, mb: 1.25 }}>
        <Box>
        <Typography variant="h6" sx={{ fontWeight: 850 }}>Alasan pembatalan transaksi</Typography>
        <Typography variant="body2" color="text.secondary">Pilih alasan wajib saat membatalkan pesanan. Invoice dan riwayat pembayaran tetap tersimpan.</Typography>
        </Box>
        </Stack>      <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>Alasan aktif tersedia pada dialog pembatalan di menu Pesanan. Nonaktifkan alasan yang tidak ingin dipilih lagi.</Alert>      {cancellationReasons.length ? <Stack spacing={1}>{pagedReasons.map((reason) => <Card key={reason.id} variant="outlined" sx={{ borderRadius: 2.5 }}>
                <CardContent sx={{ display: "flex", flexWrap: { xs: "wrap", sm: "nowrap" }, alignItems: "center", gap: 1.25, py: "10px !important" }}>
                <Box sx={{ flex: 1, minWidth: 160 }}>
                <Typography sx={{ fontWeight: 800 }}>{reason.name}</Typography>
                <Typography variant="caption" color="text.secondary">Tampil di pilihan alasan pembatalan</Typography>
                </Box>
                <Chip size="small" color={reason.is_active ? "success" : "default"} label={reason.is_active ? "Aktif" : "Nonaktif"}/>
                <FormControlLabel sx={{ mr: 0 }} control={<Switch size="small" checked={reason.is_active} onChange={() => void toggleReason(reason)}/>} label="Aktif"/>
                <IconButton aria-label="Edit alasan" onClick={() => openReasonForm(reason)}>
                <EditOutlinedIcon />
                </IconButton>
                <IconButton aria-label="Hapus alasan" color="error" onClick={() => void deleteReason(reason)}>
                <DeleteOutlineRoundedIcon />
                </IconButton>
                </CardContent>
                </Card>)}</Stack> : <Box sx={{ py: 6, textAlign: "center" }}>
            <Avatar sx={{ mx: "auto", mb: 1, bgcolor: "#f8e8d7", color: "#a64b0b" }}>
            <ReceiptLongRoundedIcon />
            </Avatar>
            <Typography sx={{ fontWeight: 800 }}>Belum ada alasan pembatalan</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Tambahkan alasan agar pembatalan transaksi dapat dicatat dengan rapi.</Typography>
            </Box>}{reasonPagination}    </CardContent>
    </Card>}    <Dialog open={reasonDialog} onClose={() => !saving && setReasonDialog(false)} fullWidth maxWidth="xs" slotProps={{ paper: { sx: { borderRadius: 3.5, overflow: "hidden" } } }}>      <DialogTitle component="div" sx={{ p: 2.5, background: "linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}><Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}><CancelOutlinedIcon /></Avatar><Box><Typography variant="h6" sx={{ fontWeight: 900 }}>{editingReason ? "Ubah alasan pembatalan" : "Tambah alasan"}</Typography><Typography variant="body2" color="text.secondary">Catat alasan pembatalan transaksi untuk laporan.</Typography></Box></Stack></DialogTitle>      <DialogContent>
    <TextField autoFocus fullWidth label="Nama alasan" value={reasonName} onChange={(event) => setReasonName(event.target.value)} slotProps={{ htmlInput: { maxLength: 100 } }} helperText="Contoh: Pelanggan membatalkan pesanan." sx={{ mt: 2 }}/>
    </DialogContent>      <DialogActions sx={{ px: 2.5, pb: 2 }}>
    <Button onClick={() => setReasonDialog(false)} disabled={saving}>Batal</Button>
    <Button variant="contained" onClick={() => void saveReason()} disabled={saving || reasonName.trim().length < 2}>{saving ? "Menyimpan..." : "Simpan alasan"}</Button>
    </DialogActions>    </Dialog>    <Dialog open={formOpen} onClose={() => { setFormOpen(false); setEditing(null); }} fullWidth maxWidth="sm" slotProps={{ paper: { sx: { borderRadius: 3.5, overflow: "hidden" } } }}>      <DialogTitle component="div" sx={{ p: 2.5, background: "linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}><Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}>{editKind === "tax" ? <PercentRoundedIcon /> : <ReceiptLongRoundedIcon />}</Avatar><Box><Typography variant="h6" sx={{ fontWeight: 900 }}>{editing ? "Edit " : "Tambah "}{editKind === "tax" ? "Pajak" : "Layanan"}</Typography><Typography variant="body2" color="text.secondary">Atur komponen yang dihitung dalam tagihan pelanggan.</Typography></Box></Stack></DialogTitle>      <DialogContent>
    <Stack spacing={2} sx={{ pt: 2.25 }}>        <TextField label="Nama" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}/>        {editKind === "tax" ? <TextField label="Persentase (%)" type="number" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} slotProps={{ htmlInput: { min: 0, max: 100, step: "any" } }} helperText="Dihitung."/> : <>
        <TextField select label="Tipe" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
        <MenuItem value="percentage">Persentase</MenuItem>
        <MenuItem value="fixed">Nominal tetap</MenuItem>
        </TextField>{form.type === "fixed" ? <CurrencyTextField label="Nilai tetap" value={form.value} onValueChange={(value) => setForm({ ...form, value })}/> : <TextField label="Nilai (%)" type="number" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} slotProps={{ htmlInput: { min: 0, step: "any" } }}/>}</>}      </Stack>
    </DialogContent>      <DialogActions>
    <Button onClick={() => { setFormOpen(false); setEditing(null); setForm({ name: "", rate: "", type: "percentage", value: "" }); }}>Batal</Button>
    <Button variant="contained" disabled={saving || !form.name.trim() || (editKind === "tax" ? form.rate === "" : form.value === "")} onClick={() => void saveEntry()}>{saving ? "Menyimpan..." : "Simpan"}</Button>
    </DialogActions>    </Dialog>  </Box>;
}
