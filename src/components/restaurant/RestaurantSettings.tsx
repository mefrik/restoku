import { useEffect, useState } from "react";
import { Avatar, Box, Button, Card, CardContent, CircularProgress, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { supabase } from "../../lib/supabase";
import RestaurantTabs from "./RestaurantTabs";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import FeedbackSnackbar from "../common/FeedbackSnackbar";

type Restaurant = { id: string; name: string; phone: string | null; address: string | null; city: string | null };
type Settings = { timezone: string; order_number_prefix: string; operational_mode: "modern" | "conventional" };
type Notice = { text: string; severity: "success" | "error" };
const defaults: Settings = { timezone: "Asia/Jakarta", order_number_prefix: "ORD", operational_mode: "modern" };

const RestaurantSettings = ({ restaurantId, isOwner, canViewSettings, canManageSettings, canManageOperationalMode, onOperationalModeChange }: { restaurantId: string; isOwner: boolean; canViewSettings: boolean; canManageSettings: boolean; canManageOperationalMode: boolean; onOperationalModeChange: (mode: "modern" | "conventional") => void }) => {
  const [section, setSection] = useState("profile");
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [settings, setSettings] = useState<Settings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const [restaurantResult, settingsResult, modeResult] = await Promise.all([
        supabase.from("restaurants").select("id, name, phone, address, city").eq("id", restaurantId).maybeSingle(),
        canViewSettings ? supabase.from("restaurant_settings").select("timezone, order_number_prefix").eq("restaurant_id", restaurantId).maybeSingle() : Promise.resolve({ data: null, error: null }),
        supabase.rpc("get_restaurant_operational_mode", { p_restaurant_id: restaurantId }),
      ]);
      if (!active) return;
      const error = restaurantResult.error ?? settingsResult.error ?? modeResult.error;
      if (error) setNotice({ text: error.message, severity: "error" });
      if (restaurantResult.data) setRestaurant(restaurantResult.data);
      if (settingsResult.data) setSettings((current) => ({ ...current, ...settingsResult.data }));
      if (modeResult.data === "modern" || modeResult.data === "conventional") setSettings((current) => ({ ...current, operational_mode: modeResult.data }));
      setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, [restaurantId, canViewSettings]);

  const save = async () => {
    if (!restaurant || (!isOwner && !canManageSettings && !canManageOperationalMode)) return;
    setSaving(true);
    const requests = [
      ...(isOwner ? [supabase.from("restaurants").update({ name: restaurant.name.trim(), phone: restaurant.phone?.trim() || null, address: restaurant.address?.trim() || null, city: restaurant.city?.trim() || null }).eq("id", restaurantId)] : []),
      ...(canManageSettings ? [supabase.from("restaurant_settings").update({ timezone: settings.timezone, order_number_prefix: settings.order_number_prefix }).eq("restaurant_id", restaurantId)] : []),
      ...(canManageOperationalMode ? [supabase.rpc("update_restaurant_operational_mode", { p_restaurant_id: restaurantId, p_operational_mode: settings.operational_mode })] : []),
    ];
    const results = await Promise.all(requests);
    const error = results.find((result) => result.error)?.error;
    if (!error) onOperationalModeChange(settings.operational_mode);
    setNotice(error ? { text: error.message, severity: "error" } : { text: "Pengaturan restoran berhasil disimpan.", severity: "success" });
    setSaving(false);
  };

  if (loading) return <Box sx={{ py: 10, display: "grid", placeItems: "center" }}><CircularProgress sx={{ color: "#a64b0b" }} /></Box>;
  const tabs = [
    ...((isOwner || canViewSettings) ? [{ value: "profile", label: "Profil" }] : []),
    ...((canViewSettings || canManageOperationalMode) ? [{ value: "operational", label: "Operasional" }] : []),
  ];
  const activeSection = tabs.some((tab) => tab.value === section) ? section : tabs[0]?.value ?? "profile";
  const banner = activeSection === "profile"
    ? { title: "Profil restoran", description: "Kelola nama dan informasi kontak restoran." }
    : { title: "Operasional", description: "Atur mode kerja, zona waktu, dan format nomor pesanan." };
  return <Box>
    <Box sx={{ mb: 2.25 }}><RestaurantTabs value={activeSection} onChange={setSection} ariaLabel="Bagian pengaturan restoran" tabs={tabs} /></Box>
    <Card elevation={0} sx={{ mb: 2.25, p: { xs: 1.75, sm: 2.25 }, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)" }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
        <Avatar sx={{ width: 48, height: 48, bgcolor: "#f8e8d7", color: "#a64b0b" }}><SettingsOutlinedIcon /></Avatar>
        <Box sx={{ flex: 1 }}><Typography variant="h5" sx={{ fontWeight: 850, color: "#29231e" }}>{banner.title}</Typography><Typography variant="body2" color="text.secondary">{banner.description}</Typography></Box>
        <Button variant="contained" onClick={() => void save()} disabled={saving || (!isOwner && !canManageSettings && !canManageOperationalMode) || (activeSection === "profile" && isOwner && !restaurant?.name.trim())} sx={{ minHeight: 42, whiteSpace: "nowrap", ml: { xs: "auto", sm: 0 } }}>{saving ? "Menyimpan…" : "Simpan pengaturan"}</Button>
      </Stack>
    </Card>
    <FeedbackSnackbar open={Boolean(notice)} severity={notice?.severity} message={notice?.text} onClose={() => setNotice(null)} />
    <Card elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 3 }}><CardContent sx={{ p: { xs: 2, md: 3 } }}>
      {activeSection === "profile" ? <Box><Typography variant="h6" sx={{ fontWeight: 850, mb: 1.5 }}>Informasi restoran</Typography><Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))" }, gap: 2 }}><TextField disabled={!isOwner} label="Nama restoran" value={restaurant?.name ?? ""} onChange={(event) => restaurant && setRestaurant({ ...restaurant, name: event.target.value })} /><TextField disabled={!isOwner} label="Nomor telepon" value={restaurant?.phone ?? ""} onChange={(event) => restaurant && setRestaurant({ ...restaurant, phone: event.target.value })} /><TextField disabled={!isOwner} label="Alamat" value={restaurant?.address ?? ""} onChange={(event) => restaurant && setRestaurant({ ...restaurant, address: event.target.value })} /><TextField disabled={!isOwner} label="Kota" value={restaurant?.city ?? ""} onChange={(event) => restaurant && setRestaurant({ ...restaurant, city: event.target.value })} /></Box></Box> : <Box><Typography variant="h6" sx={{ fontWeight: 850, mb: 1.5 }}>Pengaturan operasional</Typography><Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))" }, gap: 2 }}><TextField disabled={!canManageOperationalMode} select label="Mode operasional" value={settings.operational_mode} helperText={settings.operational_mode === "conventional" ? "Order dicetak otomatis dan menu Dapur disembunyikan." : "Gunakan alur status pesanan dan Kitchen Display."} onChange={(event) => setSettings({ ...settings, operational_mode: event.target.value as Settings["operational_mode"] })}><MenuItem value="conventional">Konvensional</MenuItem><MenuItem value="modern">Modern</MenuItem></TextField><TextField disabled={!canManageSettings} label="Zona waktu" value={settings.timezone} helperText="Contoh: Asia/Jakarta" onChange={(event) => setSettings({ ...settings, timezone: event.target.value })} /><TextField disabled={!canManageSettings} label="Awalan nomor pesanan" value={settings.order_number_prefix} onChange={(event) => setSettings({ ...settings, order_number_prefix: event.target.value.toUpperCase() })} /></Box><Typography variant="body2" color="text.secondary" sx={{ mt: 1.25 }}>Aturan meja dan pemesanan QR kini dikelola pada menu Meja.</Typography></Box>}
    </CardContent></Card>
  </Box>;
};

export default RestaurantSettings;
