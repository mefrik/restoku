import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Avatar, Box, Button, Card, CardContent, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControl, InputAdornment, InputLabel, MenuItem, Select, Stack, TextField, Typography } from "@mui/material";
import RestaurantMenuRoundedIcon from "@mui/icons-material/RestaurantMenuRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import ShoppingBagOutlinedIcon from "@mui/icons-material/ShoppingBagOutlined";
import { supabase } from "../lib/supabase";
import FeedbackSnackbar from "../components/common/FeedbackSnackbar";

type Addon = { id: string; name: string; price_delta: number };
type AddonGroup = { id: string; name: string; min_selections: number; max_selections: number; addons: Addon[] };
type Variant = { id: string; name: string; price: number; is_default: boolean };
type Product = { id: string; name: string; description: string | null; base_price: number; image_url: string | null; variants: Variant[]; addon_groups: AddonGroup[] };
type Category = { id: string; name: string; items: Product[] };
type PublicMenu = { restaurant: { id: string; name: string; logo_url: string | null; phone: string | null; address: string | null }; currency_code: string; table: { id: string; name: string } | null; categories: Category[] };
type CartLine = { key: string; item: Product; quantity: number; variant: Variant | null; addons: Addon[] };
const money = (value: number, currencyCode = "IDR") => new Intl.NumberFormat("id-ID", { style: "currency", currency: currencyCode, maximumFractionDigits: 0 }).format(value);

const GuestQrOrderPage = () => {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [menu, setMenu] = useState<PublicMenu | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [variantId, setVariantId] = useState("");
  const [addonIds, setAddonIds] = useState<Record<string, string[]>>({});
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!token) { if (active) { setError("Tautan QR tidak memiliki token."); setLoading(false); } return; }
      const { data, error: loadError } = await supabase.rpc("get_public_menu_by_qr", { p_token: token });
      if (!active) return;
      if (loadError) setError(loadError.message); else setMenu(data as PublicMenu);
      setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, [token]);

  const subtotal = useMemo(() => cart.reduce((sum, line) => sum + (Number(line.variant?.price ?? line.item.base_price) + line.addons.reduce((total, addon) => total + Number(addon.price_delta), 0)) * line.quantity, 0), [cart]);
  const visibleCategories = useMemo(() => (menu?.categories ?? []).map((category) => ({ ...category, items: category.items.filter((item) => `${item.name} ${item.description ?? ""} ${category.name}`.toLocaleLowerCase("id-ID").includes(search.trim().toLocaleLowerCase("id-ID"))) })).filter((category) => category.items.length > 0), [menu, search]);
  const addProduct = () => {
    if (!selectedProduct) return;
    const variant = selectedProduct.variants.find((item) => item.id === variantId) ?? null;
    const addons = selectedProduct.addon_groups.flatMap((group) => (addonIds[group.id] ?? []).map((id) => group.addons.find((item) => item.id === id)).filter((item): item is Addon => Boolean(item)));
    const invalid = selectedProduct.addon_groups.find((group) => { const count = addonIds[group.id]?.length ?? 0; return count < group.min_selections || count > group.max_selections; });
    if (selectedProduct.variants.length && !variant) { setNotice("Pilih varian menu terlebih dahulu."); return; }
    if (invalid) { setNotice(`Pilih ${invalid.min_selections}–${invalid.max_selections} opsi untuk ${invalid.name}.`); return; }
    setCart((current) => [...current, { key: crypto.randomUUID(), item: selectedProduct, quantity: 1, variant, addons }]);
    setSelectedProduct(null); setNotice("");
  };
  const submitOrder = async () => {
    if (!menu?.table || !cart.length) return;
    setSaving(true); setNotice("");
    const { error: submitError } = await supabase.rpc("create_order", {
      p_restaurant_id: menu.restaurant.id,
      p_service_type: "dine_in",
      p_items: cart.map((line) => ({ menu_item_id: line.item.id, quantity: line.quantity, ...(line.variant ? { variant_id: line.variant.id } : {}), addons: line.addons.map((addon) => ({ addon_id: addon.id, quantity: 1 })) })),
      p_idempotency_key: crypto.randomUUID(),
      p_table_id: menu.table.id,
      p_customer_name: customerName.trim() || null,
      p_customer_phone: customerPhone.trim() || null,
      p_promotion_code: null,
      p_notes: notes.trim() || null,
      p_qr_token: token,
    });
    if (submitError) setNotice(submitError.message);
    else setSubmitted(true);
    setSaving(false);
  };
  if (loading) return <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center" }}><CircularProgress /></Box>;
  if (error || !menu) return <Box sx={{ minHeight: "100vh", bgcolor: "#f5f8fc", display: "grid", placeItems: "center", p: 2 }}><Card sx={{ maxWidth: 440, borderRadius: 4, textAlign: "center" }}><CardContent sx={{ p: 4 }}><Typography variant="h5" sx={{ fontWeight: 850 }}>Menu tidak tersedia</Typography><Typography color="text.secondary" sx={{ mt: 1 }}>{error || "Tautan QR tidak valid."}</Typography></CardContent></Card></Box>;
  if (submitted) return <Box sx={{ minHeight: "100vh", bgcolor: "#f5f8fc", display: "grid", placeItems: "center", p: 2 }}><Card sx={{ maxWidth: 440, borderRadius: 4, textAlign: "center" }}><CardContent sx={{ p: 4 }}><Avatar sx={{ width: 58, height: 58, mx: "auto", mb: 2, bgcolor: "#dcfce7", color: "#15803d" }}><ShoppingBagOutlinedIcon /></Avatar><Typography variant="h4" sx={{ fontWeight: 850 }}>Pesanan terkirim</Typography><Typography color="text.secondary" sx={{ mt: 1 }}>Pesananmu sudah masuk ke restoran. Silakan tunggu konfirmasi dari staf.</Typography><Button variant="outlined" sx={{ mt: 3 }} onClick={() => { setSubmitted(false); setCart([]); setNotes(""); }}>Pesan lagi</Button></CardContent></Card></Box>;
  return <Box sx={{ minHeight: "100vh", pb: { xs: 12, md: 4 }, bgcolor: "#f6f8fb" }}>
    <Box sx={{ color: "#fff", background: "linear-gradient(120deg,#5B301D,#B45309)", px: 2.5, py: 3.5 }}><Box sx={{ maxWidth: 1100, mx: "auto" }}><Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}><Avatar src={menu.restaurant.logo_url ?? undefined} sx={{ bgcolor: "rgba(255,255,255,.16)", color: "#fff", width: 50, height: 50 }}><RestaurantMenuRoundedIcon /></Avatar><Box><Typography variant="h5" sx={{ fontWeight: 850 }}>{menu.restaurant.name}</Typography><Typography sx={{ color: "rgba(255,255,255,.78)" }}>{menu.table ? `Meja ${menu.table.name} Â· Pesan dari meja` : "Menu restoran"}</Typography></Box></Stack></Box></Box>
    <Box sx={{ maxWidth: 1100, mx: "auto", px: { xs: 2, md: 3 }, py: 3 }}><Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1.5, mb: 2 }}><Box><Typography variant="h5" sx={{ fontWeight: 850 }}>Menu</Typography><Typography variant="body2" color="text.secondary">Pilih menu favoritmu untuk mulai memesan.</Typography></Box><TextField value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari makanan atau minuman" slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ color: "#8b7764" }} /></InputAdornment> } }} sx={{ width: { xs: "100%", sm: 310 }, "& .MuiOutlinedInput-root": { bgcolor: "#fff", borderRadius: 2.5 } }} /></Stack><FeedbackSnackbar open={Boolean(notice)} severity="warning" message={notice} onClose={() => setNotice("")} />{visibleCategories.length === 0 ? <Alert severity="info">{menu.categories.length === 0 ? "Menu belum tersedia." : "Menu tidak ditemukan. Coba pencarian lain."}</Alert> : <Stack spacing={3}>{visibleCategories.map((category) => <Box key={category.id}><Typography variant="h6" sx={{ fontWeight: 800, mb: 1.25 }}>{category.name}</Typography><Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(3,minmax(0,1fr))" }, gap: 1.5 }}>{category.items.map((item) => <Card key={item.id} elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent sx={{ display: "flex", gap: 1.5, alignItems: "center" }}><Box sx={{ width: 62, height: 62, flexShrink: 0, borderRadius: 2, bgcolor: "#FDF1E7", display: "grid", placeItems: "center", overflow: "hidden", color: "#B45309", fontWeight: 850 }}>{item.image_url ? <Box component="img" src={item.image_url} alt="" sx={{ width: "100%", height: "100%", objectFit: "cover" }} /> : item.name.slice(0, 1).toUpperCase()}</Box><Box sx={{ flexGrow: 1, minWidth: 0 }}><Typography sx={{ fontWeight: 800 }}>{item.name}</Typography><Typography variant="caption" color="text.secondary" sx={{ display: "block" }} noWrap>{item.description || (item.variants.length ? `${item.variants.length} pilihan varian` : "")}</Typography><Typography variant="body2" sx={{ color: "#92400E", fontWeight: 800, mt: .5 }}>Mulai {money(Number(item.base_price), menu.currency_code)}</Typography></Box><Button size="small" variant="contained" onClick={() => { setSelectedProduct(item); setVariantId(item.variants.find((variant) => variant.is_default)?.id ?? item.variants[0]?.id ?? ""); setAddonIds({}); }}>Pilih</Button></CardContent></Card>)}</Box></Box>)}</Stack>}
    </Box>
    <Box sx={{ position: { xs: "fixed", md: "static" }, inset: { xs: "auto 0 0", md: "auto" }, maxWidth: { md: 1100 }, mx: "auto", px: { xs: 2, md: 3 }, py: 1.5, bgcolor: { xs: "#fff", md: "transparent" }, borderTop: { xs: "1px solid #e5ebf2", md: 0 }, zIndex: 2 }}><Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 2.5 }}><CardContent sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, py: "12px !important" }}><Box><Typography sx={{ fontWeight: 800 }}>{cart.reduce((count, line) => count + line.quantity, 0)} item</Typography><Typography variant="body2" color="text.secondary">Estimasi {money(subtotal, menu.currency_code)} Â· pajak/layanan mengikuti aturan restoran</Typography></Box><Button variant="contained" disabled={!cart.length} onClick={() => document.getElementById("guest-checkout")?.scrollIntoView({ behavior: "smooth" })}>Lihat pesanan</Button></CardContent></Card></Box>
    <Box id="guest-checkout" sx={{ maxWidth: 1100, mx: "auto", px: { xs: 2, md: 3 }, pt: 3 }}><Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent><Typography variant="h6" sx={{ fontWeight: 850, mb: 1 }}>Pesananmu</Typography>{!cart.length ? <Typography color="text.secondary" variant="body2">Pilih menu untuk mulai.</Typography> : <Stack spacing={1.25}>{cart.map((line) => <Stack key={line.key} direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 1 }}><Box><Typography sx={{ fontWeight: 700 }}>{line.item.name}{line.variant ? ` Â· ${line.variant.name}` : ""}</Typography><Typography variant="caption" color="text.secondary">{line.quantity} Ã— {money(Number(line.variant?.price ?? line.item.base_price) + line.addons.reduce((sum, addon) => sum + Number(addon.price_delta), 0), menu.currency_code)}</Typography></Box><Stack direction="row" spacing={.5} sx={{ alignItems: "center" }}><Button size="small" onClick={() => setCart((current) => current.map((entry) => entry.key === line.key ? { ...entry, quantity: entry.quantity - 1 } : entry).filter((entry) => entry.quantity > 0))}>âˆ’</Button><Typography>{line.quantity}</Typography><Button size="small" onClick={() => setCart((current) => current.map((entry) => entry.key === line.key ? { ...entry, quantity: entry.quantity + 1 } : entry))}>+</Button></Stack></Stack>)}</Stack>}<Divider sx={{ my: 2 }} /><Stack spacing={1.5}><TextField label="Nama (opsional)" value={customerName} onChange={(event) => setCustomerName(event.target.value)} /><TextField label="Nomor telepon (opsional)" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} /><TextField label="Catatan pesanan (opsional)" value={notes} onChange={(event) => setNotes(event.target.value)} multiline minRows={2} /></Stack><Button fullWidth variant="contained" size="large" disabled={!cart.length || saving} onClick={() => void submitOrder()} sx={{ mt: 2, fontWeight: 800 }}>{saving ? "Mengirim pesanan..." : `Kirim pesanan Â· ${money(subtotal, menu.currency_code)}`}</Button><Typography variant="caption" color="text.secondary" sx={{ display: "block", textAlign: "center", mt: 1 }}>Total akhir dapat berubah mengikuti pengaturan pajak dan layanan restoran.</Typography></CardContent></Card></Box>
    <Dialog open={Boolean(selectedProduct)} onClose={() => setSelectedProduct(null)} fullWidth maxWidth="sm"><DialogTitle sx={{ fontWeight: 850 }}>{selectedProduct?.name}</DialogTitle><DialogContent dividers><Stack spacing={2.5}>{selectedProduct?.variants.length ? <FormControl fullWidth><InputLabel id="guest-variant-label">Varian</InputLabel><Select labelId="guest-variant-label" label="Varian" value={variantId} onChange={(event) => setVariantId(event.target.value)}>{selectedProduct.variants.map((variant) => <MenuItem key={variant.id} value={variant.id}>{variant.name} Â· {money(Number(variant.price), menu.currency_code)}</MenuItem>)}</Select></FormControl> : null}{selectedProduct?.addon_groups.map((group) => <Box key={group.id}><Typography sx={{ fontWeight: 800 }}>{group.name}</Typography><Typography variant="caption" color="text.secondary">{group.min_selections === 0 ? `Opsional · maksimal ${group.max_selections}` : `Pilih ${group.min_selections}–${group.max_selections}`}</Typography>{group.addons.map((addon) => { const current = addonIds[group.id] ?? []; const checked = current.includes(addon.id); return <Stack key={addon.id} direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}><Stack direction="row" sx={{ alignItems: "center" }}><Checkbox checked={checked} onChange={() => setAddonIds((state) => { const list = state[group.id] ?? []; if (list.includes(addon.id)) return { ...state, [group.id]: list.filter((id) => id !== addon.id) }; if (list.length >= group.max_selections) return state; return { ...state, [group.id]: [...list, addon.id] }; })} /><Typography variant="body2">{addon.name}</Typography></Stack><Typography variant="body2" color="text.secondary">{Number(addon.price_delta) ? `+${money(Number(addon.price_delta), menu.currency_code)}` : "Gratis"}</Typography></Stack>; })}</Box>)}</Stack></DialogContent><DialogActions><Button onClick={() => setSelectedProduct(null)}>Batal</Button><Button variant="contained" onClick={addProduct}>Tambah ke pesanan</Button></DialogActions></Dialog>
  </Box>;
};
export default GuestQrOrderPage;

