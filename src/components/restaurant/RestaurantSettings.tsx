import { useEffect, useState } from "react";
import { Alert, Box, Button, Card, CardContent, CircularProgress, Divider, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { supabase } from "../../lib/supabase";

type Restaurant = { id: string; name: string; phone: string | null; address: string | null; city: string | null };
type Settings = { timezone: string; order_number_prefix: string; operational_mode: "modern" | "conventional" };
type Notice = { text: string; severity: "success" | "error" };
const defaults: Settings = { timezone: "Asia/Jakarta", order_number_prefix: "ORD", operational_mode: "modern" };

const RestaurantSettings = ({ restaurantId, isOwner, canViewSettings, canManageSettings, canManageOperationalMode, onOperationalModeChange }: { restaurantId: string; isOwner: boolean; canViewSettings: boolean; canManageSettings: boolean; canManageOperationalMode: boolean; onOperationalModeChange: (mode: "modern" | "conventional") => void }) => {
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
  return <Box>
    {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)} sx={{ mb: 2, borderRadius: 2.5 }}>{notice.text}</Alert>}
    <Card elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 3, overflow: "hidden" }}>
      <Box sx={{ px: { xs: 2, md: 3 }, py: 2.25, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)" }}><Typography variant="h5" sx={{ fontWeight: 900, color: "#302922" }}>Profil & operasional</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .35 }}>Atur identitas restoran dan format operasional umum.</Typography></Box>
      <CardContent sx={{ p: { xs: 2, md: 3 } }}><Stack spacing={2.5}>
        <Box><Typography variant="h6" sx={{ fontWeight: 850, mb: 1.5 }}>Profil restoran</Typography><Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))" }, gap: 2 }}><TextField disabled={!isOwner} label="Nama restoran" value={restaurant?.name ?? ""} onChange={(event) => restaurant && setRestaurant({ ...restaurant, name: event.target.value })} /><TextField disabled={!isOwner} label="Nomor telepon" value={restaurant?.phone ?? ""} onChange={(event) => restaurant && setRestaurant({ ...restaurant, phone: event.target.value })} /><TextField disabled={!isOwner} label="Alamat" value={restaurant?.address ?? ""} onChange={(event) => restaurant && setRestaurant({ ...restaurant, address: event.target.value })} /><TextField disabled={!isOwner} label="Kota" value={restaurant?.city ?? ""} onChange={(event) => restaurant && setRestaurant({ ...restaurant, city: event.target.value })} /></Box></Box>
        <Divider />
        <Box><Typography variant="h6" sx={{ fontWeight: 850, mb: 1.5 }}>Operasional</Typography><Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))" }, gap: 2 }}><TextField disabled={!canManageOperationalMode} select label="Mode operasional" value={settings.operational_mode} helperText={settings.operational_mode === "conventional" ? "Order dicetak otomatis dan menu Dapur disembunyikan." : "Gunakan alur status pesanan dan Kitchen Display."} onChange={(event) => setSettings({ ...settings, operational_mode: event.target.value as Settings["operational_mode"] })}><MenuItem value="conventional">Konvensional</MenuItem><MenuItem value="modern">Modern</MenuItem></TextField><TextField disabled={!canManageSettings} label="Zona waktu" value={settings.timezone} helperText="Contoh: Asia/Jakarta" onChange={(event) => setSettings({ ...settings, timezone: event.target.value })} /><TextField disabled={!canManageSettings} label="Awalan nomor pesanan" value={settings.order_number_prefix} onChange={(event) => setSettings({ ...settings, order_number_prefix: event.target.value.toUpperCase() })} /></Box><Typography variant="body2" color="text.secondary" sx={{ mt: 1.25 }}>Aturan meja dan pemesanan QR kini dikelola pada menu Meja.</Typography></Box>
        <Box><Button variant="contained" onClick={() => void save()} disabled={saving || (!isOwner && !canManageSettings && !canManageOperationalMode) || (isOwner && !restaurant?.name.trim())} sx={{ minHeight: 44, px: 2.5, borderRadius: 2.25, bgcolor: "#a64b0b", fontWeight: 850, "&:hover": { bgcolor: "#883d0a" } }}>{saving ? "Menyimpan…" : "Simpan pengaturan"}</Button></Box>
      </Stack></CardContent>
    </Card>
  </Box>;
};

export default RestaurantSettings;
