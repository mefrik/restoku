import { useEffect, useMemo, useState } from "react";
import type { ComponentType } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Paper,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import RemoveRoundedIcon from "@mui/icons-material/RemoveRounded";
import { supabase } from "../../lib/supabase";

interface MenuItemPreviewProps {
  open: boolean;
  onClose: () => void;
  restaurantId: string;
  product: {
    id: string;
    name: string;
    description?: string | null;
    base_price: number;
    image_url?: string | null;
    category_name?: string;
  } | null;
  embedded?: boolean;
  refreshKey?: number;
}

interface Variant {
  id: string;
  name: string;
  price: number;
  is_default: boolean;
}

interface AddonGroup {
  id: string;
  name: string;
  description: string | null;
  min_selections: number;
  max_selections: number | null;
}

interface Addon {
  id: string;
  addon_group_id: string;
  name: string;
  description: string | null;
  price_delta: number;
}

const formatRupiah = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);

export default function MenuItemPreview({
  open,
  onClose,
  restaurantId,
  product,
  embedded = false,
  refreshKey = 0,
}: MenuItemPreviewProps) {
  const [variants, setVariants] = useState<Variant[]>([]);
  const [groups, setGroups] = useState<AddonGroup[]>([]);
  const [addons, setAddons] = useState<Addon[]>([]);
  const [selectedVariant, setSelectedVariant] = useState("");
  const [selectedAddons, setSelectedAddons] = useState<
    Record<string, string[]>
  >({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [itemNote, setItemNote] = useState("");

  useEffect(() => {
    if (!open || !product) return;

    const fetchPreviewData = async () => {
      setLoading(true);
      setError("");
      setVariants([]);
      setGroups([]);
      setAddons([]);
      setSelectedAddons({});
      setSelectedVariant("");
      setQuantity(1);
      setItemNote("");

      try {
        const [variantResult, relationResult] = await Promise.all([
          supabase
            .from("menu_variants")
            .select("id, name, price, is_default")
            .eq("restaurant_id", restaurantId)
            .eq("menu_item_id", product.id)
            .eq("is_active", true)
            .order("sort_order"),

          supabase
            .from("menu_item_addon_groups")
            .select("addon_group_id, sort_order")
            .eq("restaurant_id", restaurantId)
            .eq("menu_item_id", product.id)
            .order("sort_order"),
        ]);

        if (variantResult.error) throw variantResult.error;
        if (relationResult.error) throw relationResult.error;

        const loadedVariants = (variantResult.data ?? []) as Variant[];
        setVariants(loadedVariants);

        const defaultVariant =
          loadedVariants.find((variant) => variant.is_default) ??
          loadedVariants[0];

        if (defaultVariant) {
          setSelectedVariant(defaultVariant.id);
        }

        const groupIds = (relationResult.data ?? []).map(
          (relation) => relation.addon_group_id,
        );

        if (groupIds.length === 0) return;

        const [groupResult, addonResult] = await Promise.all([
          supabase
            .from("menu_addon_groups")
            .select("id, name, description, min_selections, max_selections")
            .eq("restaurant_id", restaurantId)
            .eq("is_active", true)
            .in("id", groupIds)
            .order("sort_order"),

          supabase
            .from("menu_addons")
            .select("id, addon_group_id, name, description, price_delta")
            .eq("restaurant_id", restaurantId)
            .eq("is_active", true)
            .in("addon_group_id", groupIds)
            .order("sort_order"),
        ]);

        if (groupResult.error) throw groupResult.error;
        if (addonResult.error) throw addonResult.error;

        setGroups((groupResult.data ?? []) as AddonGroup[]);
        setAddons((addonResult.data ?? []) as Addon[]);
      } catch (err) {
        console.error("Gagal memuat preview menu:", err);
        setError("Gagal memuat data menu. Silakan coba kembali.");
      } finally {
        setLoading(false);
      }
    };

    fetchPreviewData();
  }, [open, product?.id, restaurantId, refreshKey]);

  const selectedVariantData = variants.find(
    (variant) => variant.id === selectedVariant,
  );

  const selectedAddonItems = useMemo(
    () =>
      addons.filter((addon) =>
        (selectedAddons[addon.addon_group_id] ?? []).includes(addon.id),
      ),
    [addons, selectedAddons],
  );

  const totalPrice =
    (selectedVariantData?.price ?? product?.base_price ?? 0) +
    selectedAddonItems.reduce(
      (total, addon) => total + Number(addon.price_delta),
      0,
    );

  const toggleAddon = (group: AddonGroup, addonId: string) => {
    setSelectedAddons((current) => {
      const currentIds = current[group.id] ?? [];
      const isSelected = currentIds.includes(addonId);

      if (
        !isSelected &&
        group.max_selections !== null &&
        currentIds.length >= group.max_selections
      ) {
        return current;
      }

      return {
        ...current,
        [group.id]: isSelected
          ? currentIds.filter((id) => id !== addonId)
          : [...currentIds, addonId],
      };
    });
  };

  const PreviewWrapper = (embedded ? Paper : Dialog) as ComponentType<any>;

  return (
    <PreviewWrapper {...(embedded ? { elevation: 0, sx: { width: "100%", height: "100%", minHeight: 0, display: "flex", flexDirection: "column", borderRadius: 3.5, overflow: "hidden", border: "1px solid #eee7df", bgcolor: "#fff" } } : { open, onClose, fullWidth: true, maxWidth: "sm", sx: { "& .MuiDialog-paper": { width: "min(100% - 32px, 480px)", borderRadius: 3.5, overflow: "hidden", maxHeight: "94vh" } } })}>
      {product && <>
        <Box sx={{ position: "relative", height: { xs: 220, sm: 270 }, display: "grid", placeItems: "center", overflow: "visible", borderBottomLeftRadius: { xs: "42px", sm: "64px" }, borderBottomRightRadius: { xs: "42px", sm: "64px" }, bgcolor: "#f8f2eb", background: "radial-gradient(circle at 50% 45%,#fff 0%,#f7efe6 72%)" }}>
          <Chip size="small" label={product.category_name || "Menu"} sx={{ position: "absolute", top: 16, left: "50%", transform: "translateX(-50%)", zIndex: 2, bgcolor: "rgba(255,255,255,.82)", color: "#51463d", fontWeight: 750, boxShadow: "0 2px 8px rgba(50,35,22,.08)" }} />
          {product.image_url && <Box component="img" src={product.image_url} alt={product.name} sx={{ position: "absolute", top: -10, left: 0, width: "100%", height: "calc(100% + 20px)", objectFit: "contain", objectPosition: "center top" }} />}
        </Box>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, borderTop: 0, overflowY: "auto", flex: 1, minHeight: 0 }}>
          {loading ? <Box sx={{ py: 4, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : error ? <Alert severity="error">{error}</Alert> : <Stack spacing={2.1}>
            <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1.5 }}>
              <Box sx={{ minWidth: 0, flex: 1 }}><Typography variant="h5" sx={{ fontWeight: 850, lineHeight: 1.25 }}>{product.name}</Typography><Typography sx={{ mt: .35, color: "#B45309", fontWeight: 850 }}>{formatRupiah(selectedVariantData?.price ?? product.base_price)}</Typography></Box>
              <Stack direction="row" spacing={.5} sx={{ alignItems: "center", flexShrink: 0 }}><IconButton aria-label="Kurangi jumlah preview" onClick={() => setQuantity((value) => Math.max(1, value - 1))} sx={{ width: 44, height: 44, border: "1px solid #e8e3dd" }}><RemoveRoundedIcon /></IconButton><Typography sx={{ minWidth: 28, textAlign: "center", fontWeight: 800 }}>{String(quantity).padStart(2, "0")}</Typography><IconButton aria-label="Tambah jumlah preview" onClick={() => setQuantity((value) => value + 1)} sx={{ width: 44, height: 44, border: "1px solid #e8e3dd" }}><AddRoundedIcon /></IconButton></Stack>
            </Stack>
            {product.description && <Box sx={{ pt: 1.5, borderTop: "1px solid #eee9e4" }}><Typography variant="subtitle1" sx={{ fontWeight: 800, mb: .6 }}>Deskripsi</Typography><Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>{product.description}</Typography></Box>}
            {variants.length > 0 && <Box><Typography sx={{ mb: .75, fontWeight: 800 }}>Pilih varian</Typography><Stack spacing={.75}>{variants.map((variant) => { const selected = selectedVariant === variant.id; return <Button key={variant.id} fullWidth variant="outlined" onClick={() => setSelectedVariant(variant.id)} sx={{ minHeight: 50, px: 1.5, borderRadius: 2.25, justifyContent: "space-between", textAlign: "left", borderColor: selected ? "#b45309" : "#e8e1d9", bgcolor: selected ? "#fff7ed" : "#fff", color: "#302922", boxShadow: "none", "&:hover": { bgcolor: selected ? "#fff1df" : "#faf8f5", boxShadow: "none" } }}><Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}><Box sx={{ width: 18, height: 18, flexShrink: 0, borderRadius: "50%", border: selected ? "5px solid #b45309" : "2px solid #c8beb3", bgcolor: "#fff" }} /><Typography variant="body2" sx={{ fontWeight: 750 }}>{variant.name}{variant.is_default ? " · Favorit" : ""}</Typography></Stack><Typography variant="body2" sx={{ fontWeight: 800, color: "#a64b0b" }}>{formatRupiah(variant.price)}</Typography></Button>; })}</Stack></Box>}
            {groups.map((group) => { const groupAddons = addons.filter((addon) => addon.addon_group_id === group.id); if (!groupAddons.length) return null; const selectedCount = selectedAddons[group.id]?.length ?? 0; return <Box key={group.id}><Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: .8 }}><Box><Typography sx={{ fontWeight: 800 }}>{group.name}</Typography><Typography variant="caption" color="text.secondary">Pilih {group.min_selections}{group.max_selections !== null ? `–${group.max_selections}` : " atau lebih"} opsi</Typography></Box><Chip size="small" variant="outlined" label={`${selectedCount} dipilih`} /></Stack><Stack spacing={.65}>{groupAddons.map((addon) => { const checked = (selectedAddons[group.id] ?? []).includes(addon.id); const maxReached = group.max_selections !== null && selectedCount >= group.max_selections; return <Card component="label" key={addon.id} variant="outlined" sx={{ borderRadius: 2.25, borderColor: checked ? "transparent" : "#e9e3dc", bgcolor: checked ? "#fff8f0" : "#fff", cursor: maxReached && !checked ? "not-allowed" : "pointer" }}><CardContent sx={{ p: .6, "&:last-child": { pb: .6 } }}><Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", minHeight: 44, gap: 1 }}><Stack direction="row" spacing={.3} sx={{ alignItems: "center", minWidth: 0 }}><Checkbox checked={checked} disabled={!checked && maxReached} onChange={() => toggleAddon(group, addon.id)} sx={{ p: .75, color: "#a8a098", "&.Mui-checked": { color: "#b45309" } }} /><Typography variant="body2" sx={{ fontWeight: checked ? 750 : 600 }}>{addon.name}</Typography></Stack><Typography variant="body2" sx={{ pr: 1, flexShrink: 0, fontWeight: 750, color: Number(addon.price_delta) ? "#6b5d50" : "#76836e" }}>{Number(addon.price_delta) ? `+${formatRupiah(Number(addon.price_delta))}` : "Gratis"}</Typography></Stack></CardContent></Card>; })}</Stack>{selectedCount < group.min_selections && <Alert severity="warning" sx={{ mt: .8 }}>Pilih minimal {group.min_selections} opsi.</Alert>}</Box>; })}
            <TextField fullWidth label="Catatan untuk dapur (opsional)" placeholder="Contoh: tanpa timun" value={itemNote} onChange={(event) => setItemNote(event.target.value)} multiline minRows={2} />
          </Stack>}
        </DialogContent>
        <DialogActions sx={{ p: { xs: 1.5, sm: 2 }, justifyContent: "space-between", borderTop: "1px solid #eee6de", bgcolor: "#fff", flexShrink: 0 }}><Box><Typography variant="caption" color="text.secondary">Total item</Typography><Typography sx={{ fontWeight: 900, fontSize: 17, color: "#1f2937" }}>{formatRupiah(totalPrice * quantity)}</Typography></Box><Button variant="contained" onClick={embedded ? undefined : onClose} sx={{ minHeight: 50, px: 3, borderRadius: 2.5, fontWeight: 850 }}>{embedded ? "Tambah ke keranjang" : "Tutup preview"}</Button></DialogActions>
      </>}
    </PreviewWrapper>
  );
}

