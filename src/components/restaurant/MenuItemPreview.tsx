import { useEffect, useMemo, useState } from "react";
import type { ComponentType } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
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
import FeedbackSnackbar from "../common/FeedbackSnackbar";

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
    category_id?: string | null;
  } | null;
  embedded?: boolean;
  refreshKey?: number;
  draftMode?: boolean;
  draftVariants?: Variant[];
  draftAddonGroupIds?: string[];
  draftPackagingSelectionIds?: string[] | null;
}

interface Variant {
  id: string;
  name: string;
  price: number;
  is_default: boolean;
  image_url: string | null;
  is_active?: boolean;
}
interface RecipeIngredient { inventory_item_id: string; name: string; menu_variant_id: string | null; quantity_change: number }
interface TakeawayPackaging { id: string; inventory_item_id: string; name: string; quantity: number; unit_price: number; is_default?: boolean; is_optional?: boolean }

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
  draftMode = false,
  draftVariants = [],
  draftAddonGroupIds = [],
  draftPackagingSelectionIds = null,
}: MenuItemPreviewProps) {
  const [variants, setVariants] = useState<Variant[]>([]);
  const [groups, setGroups] = useState<AddonGroup[]>([]);
  const [addons, setAddons] = useState<Addon[]>([]);
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
  const [packaging, setPackaging] = useState<TakeawayPackaging[]>([]);
  const [selectedPackagingIds, setSelectedPackagingIds] = useState<string[] | null>(draftPackagingSelectionIds);
  const [optionStockAvailability, setOptionStockAvailability] = useState<Record<string, boolean>>({});
  const [excludedIngredientIds, setExcludedIngredientIds] = useState<string[]>([]);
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
      setPackaging([]);
      setSelectedPackagingIds(draftPackagingSelectionIds);
      setSelectedAddons({});
      setSelectedVariant("");
      setQuantity(1);
      setItemNote("");

      try {
        let loadedVariants: Variant[];
        let groupIds: string[];
        if (draftMode) {
          loadedVariants = draftVariants.filter((variant) => variant.is_active !== false);
          groupIds = draftAddonGroupIds;
          setOptionStockAvailability({});
          setIngredients([]);
          if (product.category_id) {
            const { data, error } = await supabase.from("menu_category_packaging_components").select("id, inventory_item_id, quantity, unit_price, is_default, is_optional").eq("restaurant_id", restaurantId).eq("category_id", product.category_id).eq("service_type", "takeaway").order("sort_order");
            if (error) throw error;
            const packageRows = data ?? [];
            if (packageRows.length) {
              const inventoryResult = await supabase.from("inventory_items").select("id, name").eq("restaurant_id", restaurantId).in("id", packageRows.map((row) => row.inventory_item_id));
              if (inventoryResult.error) throw inventoryResult.error;
              const names = new Map((inventoryResult.data ?? []).map((item) => [item.id, item.name]));
              setPackaging(packageRows.map((row) => ({ id: row.id, inventory_item_id: row.inventory_item_id, name: names.get(row.inventory_item_id) ?? "Kemasan", quantity: Number(row.quantity), unit_price: Number(row.unit_price), is_default: row.is_default, is_optional: row.is_optional })));
            } else setPackaging([]);
          } else setPackaging([]);
        } else {
          const [variantResult, relationResult, ingredientResult, stockOptionResult, packagingResult] = await Promise.all([
            supabase
              .from("menu_variants")
              .select("id, name, price, is_default, image_url")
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
            supabase.rpc("get_order_menu_ingredients", { p_restaurant_id: restaurantId, p_menu_item_id: product.id }),
            supabase.rpc("get_order_menu_stock_options", { p_restaurant_id: restaurantId, p_menu_item_id: product.id }),
            product.category_id ? supabase.from("menu_category_packaging_components").select("id, inventory_item_id, quantity, unit_price, is_default, is_optional").eq("restaurant_id", restaurantId).eq("category_id", product.category_id).eq("service_type", "takeaway").order("sort_order") : Promise.resolve({ data: [], error: null }),
          ]);
          if (variantResult.error) throw variantResult.error;
          if (relationResult.error) throw relationResult.error;
          if (ingredientResult.error) throw ingredientResult.error;
          if (packagingResult.error) throw packagingResult.error;
          loadedVariants = (variantResult.data ?? []) as Variant[];
          groupIds = (relationResult.data ?? []).map((relation) => relation.addon_group_id);
          setOptionStockAvailability(Object.fromEntries((stockOptionResult.data ?? []).map((row: { option_type: string; option_id: string; is_available: boolean }) => [`${row.option_type}:${row.option_id}`, row.is_available])));
          setIngredients((ingredientResult.data ?? []) as RecipeIngredient[]);
          const packageRows = packagingResult.data ?? [];
          if (packageRows.length) {
            const inventoryResult = await supabase.from("inventory_items").select("id, name").eq("restaurant_id", restaurantId).in("id", packageRows.map((row) => row.inventory_item_id));
            if (inventoryResult.error) throw inventoryResult.error;
            const names = new Map((inventoryResult.data ?? []).map((item) => [item.id, item.name]));
            setPackaging(packageRows.map((row) => ({ id: row.id, inventory_item_id: row.inventory_item_id, name: names.get(row.inventory_item_id) ?? "Kemasan", quantity: Number(row.quantity), unit_price: Number(row.unit_price), is_default: row.is_default, is_optional: row.is_optional })));
          } else setPackaging([]);
        }
        setExcludedIngredientIds([]);
        setVariants(loadedVariants);

        setSelectedVariant("");

        if (groupIds.length === 0) return;

        let groupsQuery = supabase.from("menu_addon_groups").select("id, name, description, min_selections, max_selections, category_id").eq("restaurant_id", restaurantId).eq("is_active", true).in("id", groupIds);
        groupsQuery = product.category_id ? groupsQuery.or(`category_id.is.null,category_id.eq.${product.category_id}`) : groupsQuery.is("category_id", null);
        const groupResult = await groupsQuery.order("sort_order");
        if (groupResult.error) throw groupResult.error;
        const visibleGroupIds = (groupResult.data ?? []).map((group) => group.id);
        if (!visibleGroupIds.length) return;
        const addonResult = await supabase
            .from("menu_addons")
            .select("id, addon_group_id, name, description, price_delta")
            .eq("restaurant_id", restaurantId)
            .eq("is_active", true)
            .in("addon_group_id", visibleGroupIds)
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: true })
            .order("name", { ascending: true });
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
  }, [open, product?.id, product?.category_id, restaurantId, refreshKey, draftMode, draftMode ? draftVariants : null, draftMode ? draftAddonGroupIds : null]);

  const selectedVariantData = variants.find(
    (variant) => variant.id === selectedVariant,
  );
  const visibleIngredients = useMemo(() => {
    const amounts = new Map<string, { name: string; quantity: number }>();
    ingredients.filter((row) => row.menu_variant_id === null).forEach((row) => amounts.set(row.inventory_item_id, { name: row.name, quantity: Number(row.quantity_change) }));
    ingredients.filter((row) => row.menu_variant_id === selectedVariant).forEach((row) => {
      const previous = amounts.get(row.inventory_item_id);
      amounts.set(row.inventory_item_id, { name: row.name, quantity: (previous?.quantity ?? 0) + Number(row.quantity_change) });
    });
    return [...amounts.entries()].filter(([, row]) => row.quantity > 0).map(([inventory_item_id, row]) => ({ inventory_item_id, name: row.name }));
  }, [ingredients, selectedVariant]);

  const selectedAddonItems = useMemo(
    () =>
      addons.filter((addon) =>
        (selectedAddons[addon.addon_group_id] ?? []).includes(addon.id),
      ),
    [addons, selectedAddons],
  );

  const effectiveSelectedPackagingIds = selectedPackagingIds ?? draftPackagingSelectionIds ?? packaging.filter((item) => item.is_default !== false && item.is_optional !== true).map((item) => item.id);
  const selectedPackaging = packaging.filter((item) => effectiveSelectedPackagingIds.includes(item.id));

  const totalPrice =
    (selectedVariantData?.price ?? product?.base_price ?? 0) +
    selectedAddonItems.reduce(
      (total, addon) => total + Number(addon.price_delta),
      0,
    ) + selectedPackaging.reduce((total, item) => total + item.quantity * item.unit_price, 0);

  useEffect(() => {
    setSelectedPackagingIds(draftPackagingSelectionIds);
  }, [draftPackagingSelectionIds]);

  const togglePackaging = (id: string) => {
    setSelectedPackagingIds((current) => {
      const selected = current ?? packaging.filter((item) => item.is_default !== false && item.is_optional !== true).map((item) => item.id);
      return selected.includes(id) ? selected.filter((itemId) => itemId !== id) : [...selected, id];
    });
  };

  const toggleAddon = (group: AddonGroup, addonId: string) => {
    setSelectedAddons((current) => {
      const currentIds = current[group.id] ?? [];
      const isSelected = currentIds.includes(addonId);

      if (
        !isSelected &&
        group.max_selections !== null &&
        currentIds.length >= group.max_selections
      ) {
        if (group.max_selections <= 0) return current;
        return {
          ...current,
          [group.id]: [...currentIds.slice(0, group.max_selections - 1), addonId],
        };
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
      <FeedbackSnackbar open={Boolean(error)} severity="error" message={error} onClose={() => setError("")} />
      {product && <>
        <Box sx={{ position: "relative", height: { xs: 220, sm: 270 }, display: "grid", placeItems: "center", overflow: "visible", borderBottomLeftRadius: { xs: "42px", sm: "64px" }, borderBottomRightRadius: { xs: "42px", sm: "64px" }, bgcolor: "#f8f2eb", background: "radial-gradient(circle at 50% 45%,#fff 0%,#f7efe6 72%)" }}>
          <Chip size="small" label={product.category_name || "Menu"} sx={{ position: "absolute", top: 16, left: "50%", transform: "translateX(-50%)", zIndex: 2, bgcolor: "rgba(255,255,255,.82)", color: "#51463d", fontWeight: 750, boxShadow: "0 2px 8px rgba(50,35,22,.08)" }} />
          {(selectedVariantData?.image_url || product.image_url) && <Box component="img" src={selectedVariantData?.image_url || product.image_url || undefined} alt={selectedVariantData?.name || product.name} sx={{ position: "absolute", top: -10, left: 0, width: "100%", height: "calc(100% + 20px)", objectFit: "contain", objectPosition: "center top" }} />}
        </Box>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, borderTop: 0, overflowY: "auto", flex: 1, minHeight: 0 }}>
          {loading ? <Box sx={{ py: 4, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : error ? <Typography color="text.secondary" sx={{ py: 4, textAlign: "center" }}>Detail menu gagal dimuat. Tutup lalu coba lagi.</Typography> : <Stack spacing={2.1}>
            <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1.5 }}>
              <Box sx={{ minWidth: 0, flex: 1 }}><Typography variant="h5" sx={{ fontWeight: 850, lineHeight: 1.25 }}>{product.name}</Typography><Typography sx={{ mt: .35, color: "#B45309", fontWeight: 850 }}>{formatRupiah(selectedVariantData?.price ?? product.base_price)}</Typography></Box>
              <Stack direction="row" spacing={.5} sx={{ alignItems: "center", flexShrink: 0 }}><IconButton aria-label="Kurangi jumlah preview" onClick={() => setQuantity((value) => Math.max(1, value - 1))} sx={{ width: 44, height: 44, border: "1px solid #e8e3dd" }}><RemoveRoundedIcon /></IconButton><Typography sx={{ minWidth: 28, textAlign: "center", fontWeight: 800 }}>{String(quantity).padStart(2, "0")}</Typography><IconButton aria-label="Tambah jumlah preview" onClick={() => setQuantity((value) => value + 1)} sx={{ width: 44, height: 44, border: "1px solid #e8e3dd" }}><AddRoundedIcon /></IconButton></Stack>
            </Stack>
            {product.description && <Box sx={{ pt: 1.5, borderTop: "1px solid #eee9e4" }}><Typography variant="subtitle1" sx={{ fontWeight: 800, mb: .6 }}>Deskripsi</Typography><Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>{product.description}</Typography></Box>}
            {variants.length > 0 && <Box><Typography sx={{ mb: .75, fontWeight: 800 }}>Pilih varian</Typography><Stack spacing={.75}><Button fullWidth variant="outlined" onClick={() => setSelectedVariant("")} sx={{ minHeight: 50, px: 1.5, borderRadius: 2.25, justifyContent: "space-between", borderColor: selectedVariant === "" ? "#b45309" : "#e8e1d9", bgcolor: selectedVariant === "" ? "#fff7ed" : "#fff", color: "#302922" }}><Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Box sx={{ width: 18, height: 18, borderRadius: "50%", border: selectedVariant === "" ? "5px solid #b45309" : "2px solid #c8beb3", bgcolor: "#fff" }}/><Typography variant="body2" sx={{ fontWeight: 750 }}>Reguler</Typography></Stack><Typography variant="body2" sx={{ fontWeight: 800, color: "#a64b0b" }}>{formatRupiah(product.base_price)}</Typography></Button>{variants.map((variant) => { const selected = selectedVariant === variant.id; const outOfStock = optionStockAvailability[`variant:${variant.id}`] === false; return <Button key={variant.id} disabled={outOfStock} fullWidth variant="outlined" onClick={() => setSelectedVariant(variant.id)} sx={{ minHeight: 50, px: 1.5, borderRadius: 2.25, justifyContent: "space-between", textAlign: "left", borderColor: selected ? "#b45309" : "#e8e1d9", bgcolor: selected ? "#fff7ed" : "#fff", color: "#302922", boxShadow: "none", "&:hover": { bgcolor: selected ? "#fff1df" : "#faf8f5", boxShadow: "none" } }}><Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}><Box sx={{ width: 18, height: 18, flexShrink: 0, borderRadius: "50%", border: selected ? "5px solid #b45309" : "2px solid #c8beb3", bgcolor: "#fff" }} /><Typography variant="body2" sx={{ fontWeight: 750 }}>{variant.name}{variant.is_default ? " · Favorit" : ""}{outOfStock ? " · Stok habis" : ""}</Typography></Stack><Typography variant="body2" sx={{ fontWeight: 800, color: "#a64b0b" }}>{formatRupiah(variant.price)}</Typography></Button>; })}</Stack></Box>}
            {groups.map((group) => { const groupAddons = addons.filter((addon) => addon.addon_group_id === group.id); if (!groupAddons.length) return null; const selectedCount = selectedAddons[group.id]?.length ?? 0; return <Box key={group.id}><Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: .8 }}><Box><Typography sx={{ fontWeight: 800 }}>{group.name}</Typography><Typography variant="caption" color="text.secondary">Pilih {group.min_selections}{group.max_selections !== null ? `–${group.max_selections}` : " atau lebih"} opsi</Typography></Box></Stack><Stack spacing={.75}>{groupAddons.map((addon) => { const checked = (selectedAddons[group.id] ?? []).includes(addon.id); const outOfStock = optionStockAvailability[`addon:${addon.id}`] === false; return <Button fullWidth disabled={outOfStock} onClick={() => !outOfStock && toggleAddon(group, addon.id)} key={addon.id} variant="outlined" sx={{ minHeight: 50, px: 1.5, borderRadius: 2.25, justifyContent: "space-between", textAlign: "left", borderColor: checked ? "#b45309" : "#e8e1d9", bgcolor: checked ? "#fff7ed" : "#fff", color: "#302922", boxShadow: "none", "&:hover": { bgcolor: checked ? "#fff1df" : "#faf8f5", boxShadow: "none" } }}><Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between",  }}><Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}><Box sx={{ width: 18, height: 18, flexShrink: 0, borderRadius: "50%", border: checked ? "5px solid #b45309" : "2px solid #c8beb3", bgcolor: "#fff" }} /><Typography variant="body2" sx={{ fontWeight: 750 }}>{addon.name}{outOfStock ? " · Stok habis" : ""}</Typography></Stack><Typography variant="body2" sx={{ flexShrink: 0, fontWeight: 800, color: "#a64b0b" }}>{Number(addon.price_delta) ? `+${formatRupiah(Number(addon.price_delta))}` : "Gratis"}</Typography></Stack></Button>; })}</Stack>{selectedCount < group.min_selections && <Alert severity="warning" sx={{ mt: .8 }}>Pilih minimal {group.min_selections} opsi.</Alert>}</Box>; })}
            {visibleIngredients.length > 0 && <Box><Typography sx={{ mb: .5, fontWeight: 800 }}>Komposisi</Typography><Stack spacing={.5}>{visibleIngredients.map((ingredient) => { const checked = !excludedIngredientIds.includes(ingredient.inventory_item_id); return <Paper key={ingredient.inventory_item_id} variant="outlined" sx={{ borderRadius: 2, bgcolor: checked ? "#fff" : "#fff7f4" }}><Stack direction="row" sx={{ alignItems: "center", minHeight: 42, px: .5 }}><Checkbox checked={checked} onChange={() => setExcludedIngredientIds((current) => checked ? [...current, ingredient.inventory_item_id] : current.filter((id) => id !== ingredient.inventory_item_id))} /><Typography variant="body2">{ingredient.name}</Typography></Stack></Paper>; })}</Stack></Box>}
            {packaging.length > 0 && <Box><Typography sx={{ mb: .75, fontWeight: 800 }}>Kemasan <Typography component="span" variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>(takeaway)</Typography></Typography><Stack spacing={.75}>{packaging.map((component) => { const selected = effectiveSelectedPackagingIds.includes(component.id); return <Button key={component.id} fullWidth variant="outlined" onClick={() => togglePackaging(component.id)} sx={{ minHeight: 50, px: 1.5, borderRadius: 2.25, justifyContent: "space-between", textAlign: "left", borderColor: selected ? "#b45309" : "#e8e1d9", bgcolor: selected ? "#fff7ed" : "#fff", color: "#302922", boxShadow: "none", "&:hover": { bgcolor: selected ? "#fff1df" : "#faf8f5", boxShadow: "none" } }}><Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}><Box sx={{ width: 18, height: 18, flexShrink: 0, borderRadius: "50%", border: selected ? "5px solid #b45309" : "2px solid #c8beb3", bgcolor: "#fff" }} /><Typography variant="body2" sx={{ fontWeight: 750 }}>{component.name}</Typography></Stack><Typography variant="body2" sx={{ flexShrink: 0, fontWeight: 800, color: "#a64b0b" }}>{formatRupiah(component.quantity * component.unit_price)}/porsi</Typography></Button>; })}</Stack></Box>}
            <TextField fullWidth label="Catatan untuk dapur (opsional)" placeholder="Contoh: tanpa timun" value={itemNote} onChange={(event) => setItemNote(event.target.value)} multiline minRows={2} />
          </Stack>}
        </DialogContent>
        <DialogActions sx={{ p: { xs: 1.5, sm: 2 }, justifyContent: "space-between", borderTop: "1px solid #eee6de", bgcolor: "#fff", flexShrink: 0 }}><Box><Typography variant="caption" color="text.secondary">Total item</Typography><Typography sx={{ fontWeight: 900, fontSize: 17, color: "#1f2937" }}>{formatRupiah(totalPrice * quantity)}</Typography></Box><Button variant="contained" disabled={embedded} onClick={embedded ? undefined : onClose} sx={{ minHeight: 50, px: 3, borderRadius: 2.5, fontWeight: 850 }}>{embedded ? "Tambah ke keranjang" : "Tutup preview"}</Button></DialogActions>
      </>}
    </PreviewWrapper>
  );
}

