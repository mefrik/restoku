import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Divider,
  InputAdornment,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from "@mui/material";
import {
  Add,
  DeleteOutlined,
  SearchRounded,
  CloudUploadRounded,
  ImageOutlined,
  RestaurantMenuRounded,
  InfoOutlined,
} from "@mui/icons-material";
import { Tooltip } from "@mui/material";
import MenuVariants from "./MenuVariants";
import MenuItemAddonGroups from "./MenuItemAddonGroups";
import { supabase } from "../../lib/supabase";
import MenuItemAddonDetails from "./MenuItemAddonDetails";
import MenuItemPreview from "./MenuItemPreview";
import CurrencyTextField from "../common/CurrencyTextField";
import RestaurantTabs from "./RestaurantTabs";
import MenuInventorySettings from "./MenuInventorySettings";
import { useListPagination } from "../common/useListPagination";
import { generateSkuPrefix, makeMenuSku, nextVariantSku } from "../../lib/sku";
import FeedbackSnackbar from "../common/FeedbackSnackbar";
import { submitOnEnter } from "../common/submitOnEnter";

interface MenuCategory {
  id: string;
  name: string;
  is_active: boolean;
}

interface MenuAddonGroup {
  id: string;
  name: string;
  category_id: string | null;
}

interface MenuItemAddonRelation {
  menu_item_id: string;
  addon_group_id: string;
}

interface MenuVariantDraft {
  id: string;
  menu_item_id: string;
  name: string;
  price: number;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
  image_url: string | null;
  sku: string | null;
  sku_locked?: boolean;
  image_file?: File | null;
}

interface MenuItemData {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  sku: string | null;
  base_price: number;
  is_available: boolean;
  is_active: boolean;
  sort_order: number;
  packaging_selection_ids?: string[] | null;
  image_url: string | null;
}

interface MenuItemsProps {
  restaurantId: string;
}

const MenuItems = ({ restaurantId }: MenuItemsProps) => {
  const [items, setItems] = useState<MenuItemData[]>([]);
  const [variantCounts, setVariantCounts] = useState<Record<string, number>>({});
  const [usedSkus, setUsedSkus] = useState<string[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [addonDetailTarget, setAddonDetailTarget] =
    useState<MenuItemData | null>(null);

  const [addonGroups, setAddonGroups] = useState<MenuAddonGroup[]>([]);
  const [addonRelations, setAddonRelations] = useState<MenuItemAddonRelation[]>(
    [],
  );

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editorSection, setEditorSection] = useState<"edit" | "variant" | "addon" | "recipe" | "packaging" | "hpp">("edit");
  const [creationStep, setCreationStep] = useState(0);
  const [draftVariants, setDraftVariants] = useState<MenuVariantDraft[]>([]);
  const [originalVariantIds, setOriginalVariantIds] = useState<string[]>([]);
  const [draftAddonGroupIds, setDraftAddonGroupIds] = useState<string[]>([]);
  const [originalAddonGroupIds, setOriginalAddonGroupIds] = useState<string[]>([]);
  const inventorySaveRef = useRef<((context?: { menuItemId: string; variantIdMap?: Record<string, string> }) => Promise<boolean>) | null>(null);
  const [previewRefresh, setPreviewRefresh] = useState(0);
  const [packagingSelectionIds, setPackagingSelectionIds] = useState<string[] | null>(null);
  const [editingItem, setEditingItem] = useState<MenuItemData | null>(null);
  const [skuLocked, setSkuLocked] = useState(false);

  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [sku, setSku] = useState("");
  const [basePrice, setBasePrice] = useState("0");
  const [isActive, setIsActive] = useState(true);
  const [imageUrl, setImageUrl] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [deleteTarget, setDeleteTarget] = useState<MenuItemData | null>(null);

  const [notification, setNotification] = useState<{
    message: string;
    severity: "success" | "error";
  } | null>(null);
  const imagePreviewUrl = useMemo(() => imageFile ? URL.createObjectURL(imageFile) : imageUrl, [imageFile, imageUrl]);
  useEffect(() => () => { if (imageFile && imagePreviewUrl.startsWith("blob:")) URL.revokeObjectURL(imagePreviewUrl); }, [imageFile, imagePreviewUrl]);

  const fetchData = async () => {
    setLoading(true);

    const [itemsResult, categoriesResult, groupsResult, relationsResult, variantsResult] =
      await Promise.all([
        supabase
          .from("menu_items")
          .select(
            "id, category_id, name, description, sku, image_url, base_price, is_available, is_active, sort_order, packaging_selection_ids",
          )
          .eq("restaurant_id", restaurantId)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }),

        supabase
          .from("menu_categories")
          .select("id, name, is_active")
          .eq("restaurant_id", restaurantId)
          .order("sort_order", { ascending: true }),

        supabase
          .from("menu_addon_groups")
          .select("id, name, category_id")
          .eq("restaurant_id", restaurantId),

        supabase
          .from("menu_item_addon_groups")
          .select("menu_item_id, addon_group_id")
          .eq("restaurant_id", restaurantId),
        supabase.from("menu_variants").select("menu_item_id, sku, is_active").eq("restaurant_id", restaurantId),
      ]);

    if (itemsResult.error) {
      setNotification({
        message: itemsResult.error.message,
        severity: "error",
      });
    } else {
      setItems(itemsResult.data ?? []);
    }

    if (categoriesResult.error) {
      setNotification({
        message: categoriesResult.error.message,
        severity: "error",
      });
    } else {
      setCategories(categoriesResult.data ?? []);
    }

    if (groupsResult.error) {
      setNotification({
        message: groupsResult.error.message,
        severity: "error",
      });
    } else {
      setAddonGroups(groupsResult.data ?? []);
    }

    if (relationsResult.error) {
      setNotification({
        message: relationsResult.error.message,
        severity: "error",
      });
    } else {
      setAddonRelations(relationsResult.data ?? []);
    }

    if (variantsResult.error) {
      setVariantCounts({});
    } else {
      setUsedSkus([...(itemsResult.data ?? []).map((row) => row.sku), ...(variantsResult.data ?? []).map((row) => row.sku)].filter((value): value is string => Boolean(value)));
      setVariantCounts((variantsResult.data ?? []).filter((variant) => variant.is_active).reduce<Record<string, number>>((counts, variant) => {
        counts[variant.menu_item_id] = (counts[variant.menu_item_id] ?? 0) + 1;
        return counts;
      }, {}));
    }

    setLoading(false);
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId]);

  const resetForm = () => {
    setEditingItem(null);
    setSkuLocked(false);
    setName("");
    setCategoryId("");
    setDescription("");
    setSku("");
    setBasePrice("0");
    setIsActive(true);
    setImageUrl("");
    setPackagingSelectionIds(null);
    setImageFile(null);
  };

  const openCreateDialog = () => {
    inventorySaveRef.current = null;
    resetForm();
    setPreviewRefresh(0);
    setCreationStep(0);
    setDraftVariants([]);
    setOriginalVariantIds([]);
    setDraftAddonGroupIds([]);
    setOriginalAddonGroupIds([]);
    setEditorSection("edit");
    setDialogOpen(true);
  };

  const openEditDialog = async (item: MenuItemData) => {
    inventorySaveRef.current = null;
    setEditorSection("edit");
    setPreviewRefresh(0);
    setName(item.name);
    setCategoryId(item.category_id ?? "");
    setDescription(item.description ?? "");
    setSku(item.sku ?? "");
    setSkuLocked(true);
    setBasePrice(String(item.base_price));
    setIsActive(item.is_active);
    setImageUrl(item.image_url ?? "");
    setPackagingSelectionIds(item.packaging_selection_ids ?? null);
    setImageFile(null);
    const [variantResult, addonResult, itemUsageResult] = await Promise.all([
      supabase.from("menu_variants").select("id, menu_item_id, name, price, is_default, is_active, sort_order, image_url, sku").eq("restaurant_id", restaurantId).eq("menu_item_id", item.id).order("sort_order"),
      supabase.from("menu_item_addon_groups").select("addon_group_id").eq("restaurant_id", restaurantId).eq("menu_item_id", item.id).order("sort_order"),
      supabase.from("order_items").select("id", { count: "exact", head: true }).eq("restaurant_id", restaurantId).eq("menu_item_id", item.id),
    ]);
    if (variantResult.error || addonResult.error) {
      setNotification({ message: variantResult.error?.message ?? addonResult.error?.message ?? "Gagal memuat pengaturan menu.", severity: "error" });
      return;
    }
    const variantsRaw = (variantResult.data ?? []) as MenuVariantDraft[];
    const fallbackMenuSku = item.sku ?? makeMenuSku(generateSkuPrefix(item.name, usedSkus));
    const variantIdsForSku = variantsRaw.map((variant) => variant.id);
    const variantUsage = variantIdsForSku.length ? await supabase.from("order_item_variants").select("menu_variant_id").eq("restaurant_id", restaurantId).in("menu_variant_id", variantIdsForSku) : { data: [], error: null };
    const usedVariantIds = new Set((variantUsage.data ?? []).map((row) => row.menu_variant_id));
    const assignedVariantSkus: string[] = [];
    const variants = variantsRaw.map((variant) => {
      const sku_locked = Boolean(variantUsage.error) || usedVariantIds.has(variant.id);
      const variantSku = variant.sku ?? (sku_locked ? null : nextVariantSku(fallbackMenuSku, assignedVariantSkus));
      if (variantSku) assignedVariantSkus.push(variantSku);
      return { ...variant, sku: variantSku, sku_locked };
    });
    setSkuLocked(Boolean(itemUsageResult.error) || (itemUsageResult.count ?? 0) > 0);
    const groupIds = (addonResult.data ?? []).map((row) => row.addon_group_id);
    setDraftVariants(variants);
    setOriginalVariantIds(variants.map((variant) => variant.id));
    setDraftAddonGroupIds(groupIds);
    setOriginalAddonGroupIds(groupIds);
    setEditingItem(item);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    const parsedPrice = Number(basePrice);

    if (!name.trim()) {
      setNotification({
        message: "Nama produk wajib diisi.",
        severity: "error",
      });
      return;
    }

    if (
      basePrice.trim() === "" ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice < 0
    ) {
      setNotification({
        message: "Harga harus berupa angka nol atau lebih.",
        severity: "error",
      });
      return;
    }

    setSaving(true);
    let nextImageUrl = imageUrl;
    let uploadedPath: string | null = null;
    if (imageFile) {
      const extension = imageFile.name.split(".").pop()?.toLowerCase() || "jpg";
      uploadedPath = `${restaurantId}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from("menu-product-images").upload(uploadedPath, imageFile, { cacheControl: "3600", upsert: false, contentType: imageFile.type });
      if (uploadError) { setSaving(false); setNotification({ message: `Foto gagal diunggah: ${uploadError.message}`, severity: "error" }); return; }
      nextImageUrl = supabase.storage.from("menu-product-images").getPublicUrl(uploadedPath).data.publicUrl;
    }
    const generatedMenuSku = makeMenuSku(generateSkuPrefix(name, usedSkus));
    const regularSku = sku.trim() || (editingItem && skuLocked && !editingItem.sku ? null : generatedMenuSku);
    const variantSkuBase = regularSku || generatedMenuSku;
    const payload = { name: name.trim(), category_id: categoryId || null, description: description.trim() || null, sku: regularSku, image_url: nextImageUrl || null, base_price: parsedPrice, is_active: isActive };
    let saveError: Error | null = null;
    let newItem: MenuItemData | null = null;
    if (editingItem) {
      const result = await supabase.from("menu_items").update(payload).eq("id", editingItem.id).eq("restaurant_id", restaurantId);
      saveError = result.error;
    } else {
      const result = await supabase.from("menu_items").insert({ ...payload, restaurant_id: restaurantId, sort_order: items.length * 10 }).select("id, category_id, name, description, sku, image_url, base_price, is_available, is_active, sort_order").single();
      saveError = result.error;
      newItem = result.data as MenuItemData | null;
    }
    const savedMenuItemId = editingItem?.id ?? newItem?.id;
    const variantIdMap: Record<string, string> = {};
    if (!saveError && savedMenuItemId) {
      const { error: clearDefaultError } = await supabase.from("menu_variants").update({ is_default: false }).eq("restaurant_id", restaurantId).eq("menu_item_id", savedMenuItemId);
      if (clearDefaultError) saveError = clearDefaultError;
      const assignedVariantSkus = draftVariants.map((variant) => variant.sku).filter((value): value is string => Boolean(value));
      for (const variant of draftVariants) {
        if (saveError) break;
        let variantImageUrl = variant.image_url || null;
        if (variant.image_file) {
          const extension = variant.image_file.name.split(".").pop()?.toLowerCase() || "jpg";
          const path = `${restaurantId}/${crypto.randomUUID()}.${extension}`;
          const { error } = await supabase.storage.from("menu-product-images").upload(path, variant.image_file, { cacheControl: "3600", upsert: false, contentType: variant.image_file.type });
          if (error) { saveError = error; break; }
          variantImageUrl = supabase.storage.from("menu-product-images").getPublicUrl(path).data.publicUrl;
        }
        const assignedSku = variant.sku || (variant.sku_locked ? null : nextVariantSku(variantSkuBase, assignedVariantSkus));
        if (assignedSku && !variant.sku) assignedVariantSkus.push(assignedSku);
        const variantPayload = { restaurant_id: restaurantId, menu_item_id: savedMenuItemId, name: variant.name, sku: assignedSku, price: Number(variant.price), is_default: variant.is_default && variant.is_active, is_active: variant.is_active, sort_order: variant.sort_order, image_url: variantImageUrl };
        const result = variant.id.startsWith("draft-")
          ? await supabase.from("menu_variants").insert(variantPayload).select("id").single()
          : await supabase.from("menu_variants").update(variantPayload).eq("id", variant.id).eq("restaurant_id", restaurantId).eq("menu_item_id", savedMenuItemId);
        if (result.error) saveError = result.error;
        else if (variant.id.startsWith("draft-") && result.data?.id) variantIdMap[variant.id] = result.data.id;
      }
      if (!saveError && inventorySaveRef.current && (!editingItem || editorSection === "recipe" || editorSection === "packaging")) {
        const inventorySaved = await inventorySaveRef.current({ menuItemId: savedMenuItemId, variantIdMap });
        if (!inventorySaved) saveError = new Error("Resep dan kemasan gagal disimpan.");
      }
      const removedVariantIds = originalVariantIds.filter((id) => !draftVariants.some((variant) => variant.id === id));
      if (!saveError && removedVariantIds.length) {
        const { error } = await supabase.from("menu_variants").delete().eq("restaurant_id", restaurantId).eq("menu_item_id", savedMenuItemId).in("id", removedVariantIds);
        if (error) saveError = error;
      }
      const compatibleGroupIds = new Set(addonGroups.filter((group) => !group.category_id || group.category_id === (categoryId || null)).map((group) => group.id));
      const nextAddonGroupIds = draftAddonGroupIds.filter((id) => compatibleGroupIds.has(id));
      const removedAddonIds = originalAddonGroupIds.filter((id) => !nextAddonGroupIds.includes(id));
      const addedAddonIds = nextAddonGroupIds.filter((id) => !originalAddonGroupIds.includes(id));
      if (!saveError && removedAddonIds.length) {
        const { error } = await supabase.from("menu_item_addon_groups").delete().eq("restaurant_id", restaurantId).eq("menu_item_id", savedMenuItemId).in("addon_group_id", removedAddonIds);
        if (error) saveError = error;
      }
      if (!saveError && addedAddonIds.length) {
        const { error } = await supabase.from("menu_item_addon_groups").insert(addedAddonIds.map((groupId) => ({ restaurant_id: restaurantId, menu_item_id: savedMenuItemId, addon_group_id: groupId, sort_order: nextAddonGroupIds.indexOf(groupId) * 10 })));
        if (error) saveError = error;
      }
      if (saveError && newItem) await supabase.from("menu_items").delete().eq("id", newItem.id).eq("restaurant_id", restaurantId);
    }
    setSaving(false);

    if (saveError) {
      if (uploadedPath) await supabase.storage.from("menu-product-images").remove([uploadedPath]);
      setNotification({ message: saveError.message, severity: "error" });
      return;
    }

    setDialogOpen(false);
    await fetchData();
    setCreationStep(0);
    setDraftVariants([]);
    setDraftAddonGroupIds([]);
    setOriginalVariantIds([]);
    setOriginalAddonGroupIds([]);
    setPreviewRefresh((current) => current + 1);
    setNotification({ message: newItem ? "Produk dan pengaturannya berhasil dibuat." : "Menu berhasil diperbarui.", severity: "success" });
  };

  const goToVariantStep = () => {
    if (!name.trim()) { setNotification({ message: "Nama produk wajib diisi.", severity: "error" }); return; }
    const parsedPrice = Number(basePrice);
    if (basePrice.trim() === "" || !Number.isFinite(parsedPrice) || parsedPrice < 0) { setNotification({ message: "Harga harus berupa angka nol atau lebih.", severity: "error" }); return; }
    setSku((current) => current.trim() || makeMenuSku(generateSkuPrefix(name, usedSkus)));
    setCreationStep(1);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;

    const { error } = await supabase
      .from("menu_items")
      .delete()
      .eq("id", deleteTarget.id)
      .eq("restaurant_id", restaurantId);

    setDeleteTarget(null);

    if (error) {
      setNotification({ message: error.message, severity: "error" });
      return;
    }

    setNotification({
      message: "Produk berhasil dihapus.",
      severity: "success",
    });

    await fetchData();
  };

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(price);

  const getCategoryName = (id: string | null) => {
    if (!id) return "-";

    return categories.find((category) => category.id === id)?.name ?? "-";
  };

  const getAddonGroupNames = (itemId: string) => {
    const groupIds = addonRelations
      .filter((relation) => relation.menu_item_id === itemId)
      .map((relation) => relation.addon_group_id);

    return addonGroups.filter((group) => groupIds.includes(group.id));
  };

  const visibleMenuItems = items.filter((item) => (filterCategory === "all" || item.category_id === filterCategory) && `${item.name} ${item.sku ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const { pageItems: pagedMenuItems, controls: menuPagination } = useListPagination(visibleMenuItems);
  return (
    <Box>
      <Paper elevation={0} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: { xs: 1.75, sm: 2.25 }, mb: 2.25, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)" }}>
        <Avatar sx={{ width: 48, height: 48, bgcolor: "#f8e8d7", color: "#a64b0b" }}><RestaurantMenuRounded /></Avatar>
        <Box sx={{ flex: 1 }}><Typography variant="h5" sx={{ fontWeight: 850, color: "#29231e" }}>Katalog Menu</Typography><Typography variant="body2" color="text.secondary">Kelola produk, foto, harga, dan ketersediaan.</Typography></Box>
        <Button variant="contained" startIcon={<Add />} onClick={openCreateDialog} disabled={loading || !categories.length} sx={{ minHeight: 42, borderRadius: 2.25, px: 2, fontWeight: 800, whiteSpace: "nowrap" }}>Tambah Produk</Button>
      </Paper>
      {notification?.severity === "error" && <Alert severity="error" sx={{ mb: 2 }}>{notification.message}</Alert>}
      {categories.length > 0 && <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} sx={{ mb: 2.25 }}><TextField fullWidth value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama menu atau SKU" size="small" sx={{ "& .MuiOutlinedInput-root": { bgcolor: "#fff", borderRadius: 2.5 } }} slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded color="action" /></InputAdornment> } }} /><FormControl size="small" sx={{ minWidth: { sm: 210 } }}><InputLabel id="menu-filter-category">Semua kategori</InputLabel><Select labelId="menu-filter-category" value={filterCategory} label="Semua kategori" onChange={(event) => setFilterCategory(event.target.value)} sx={{ bgcolor: "#fff", borderRadius: 2.5 }}><MenuItem value="all">Semua kategori</MenuItem>{categories.map((category) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}</Select></FormControl></Stack>}
      {loading && !categories.length ? <Box sx={{ py: 9, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : !categories.length ? <Alert severity="info">Tambahkan kategori menu terlebih dahulu.</Alert> : loading ? <Box sx={{ py: 9, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : items.length === 0 ? <Paper elevation={0} sx={{ p: 6, textAlign: "center", border: "1px dashed #decfbe", borderRadius: 3 }}><Avatar sx={{ width: 60, height: 60, mx: "auto", mb: 1.5, bgcolor: "#fbf0e4", color: "#a64b0b" }}><RestaurantMenuRounded /></Avatar><Typography variant="h6" sx={{ fontWeight: 800 }}>Mulai susun menu restoranmu</Typography><Typography color="text.secondary" sx={{ mt: .5 }}>Tambahkan produk pertama, lengkap dengan foto dan harga.</Typography></Paper> : <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,245px),1fr))", gap: 2 }}>
      {pagedMenuItems.map((item) => <Card key={item.id} elevation={0} onClick={() => openEditDialog(item)} sx={{ border: "1px solid #eee7df", borderRadius: 3, overflow: "hidden", cursor: "pointer", transition: "transform 180ms ease, box-shadow 180ms ease", "&:hover": { transform: "translateY(-3px)", boxShadow: "0 12px 28px rgba(56,39,25,.10)" }, "&:focus-visible": { outline: "3px solid #d97706", outlineOffset: 2 } }} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openEditDialog(item); } }}><CardActionArea component="div"><Box sx={{ position: "relative", height: 175, bgcolor: "#fbf4eb", background: "linear-gradient(145deg,#fff8eb,#f4e5d0)", display: "grid", placeItems: "center", overflow: "hidden" }}>{item.image_url ? <Box component="img" src={item.image_url} alt={item.name} loading="lazy" sx={{ width: "100%", height: "100%", objectFit: "contain", p: 1.5 }} /> : <Avatar sx={{ width: 68, height: 68, bgcolor: "rgba(180,83,9,.1)", color: "#a64b0b", fontSize: 30, fontWeight: 850 }}>{item.name.slice(0,1).toUpperCase()}</Avatar>}<Chip size="small" label={getCategoryName(item.category_id)} sx={{ position: "absolute", top: 10, left: 10, bgcolor: "rgba(255,255,255,.9)", fontWeight: 700 }} /><Chip size="small" label={item.is_available ? "Tersedia" : "Stok habis"} color={item.is_available ? "success" : "error"} sx={{ position: "absolute", top: 10, right: 10, fontWeight: 700 }} /></Box><CardContent sx={{ p: 1.75 }}><Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}><Box sx={{ minWidth: 0 }}><Typography sx={{ fontWeight: 850, fontSize: 16 }} noWrap>{item.name}</Typography><Typography variant="caption" color="text.secondary" noWrap>{item.sku ? `SKU: ${item.sku}` : item.description || "Tanpa deskripsi"}</Typography><Stack direction="row" spacing={.75} sx={{ alignItems: "center", mt: .45 }}><Typography variant="caption" color="text.secondary">Status Produk :</Typography><Chip size="small" label={item.is_active ? "Aktif" : "Nonaktif"} color={item.is_active ? "success" : "default"} sx={{ height: 18, fontSize: 10, fontWeight: 750, "& .MuiChip-label": { px: .75 } }} /></Stack></Box><Typography sx={{ color: "#a64b0b", fontWeight: 850, whiteSpace: "nowrap" }}>{formatPrice(item.base_price)}</Typography></Stack><Divider sx={{ my: 1.3 }} /><Typography variant="caption" color="text.secondary">Varian : {variantCounts[item.id] ?? 0}, Add On : {getAddonGroupNames(item.id).length}</Typography></CardContent></CardActionArea></Card>)}
      {!items.some((item) => (filterCategory === "all" || item.category_id === filterCategory) && `${item.name} ${item.sku ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())) && <Paper elevation={0} sx={{ gridColumn: "1 / -1", p: 4, textAlign: "center", border: "1px dashed #decfbe", borderRadius: 3 }}><Typography color="text.secondary">Produk tidak ditemukan untuk pencarian ini.</Typography></Paper>}
      </Box>}{categories.length > 0 && menuPagination}
      <Dialog
        open={dialogOpen}
        onClose={() => !saving && setDialogOpen(false)}
        fullWidth
        maxWidth={false}
        slotProps={{ paper: { sx: { width: "min(1400px, calc(100vw - 40px))", maxWidth: "none", height: "min(820px, calc(100dvh - 32px))", display: "flex", flexDirection: "column", background: "transparent", boxShadow: "none", overflow: "visible", borderRadius: 0 } } }}
      >
        <Box sx={{ display: "flex", gap: 2, width: "100%", height: "100%", minHeight: 0, "@media (max-width: 900px)": { flexDirection: "column", overflowY: "auto" } }}>
        <Box sx={{ flex: "1 1 0", minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", bgcolor: "background.paper", border: "1px solid #e8e1d9", borderRadius: 3, boxShadow: "0 16px 44px rgba(44,34,25,.16)", overflow: "hidden", "@media (max-width: 900px)": { flex: "0 0 58%" } }}>
        <DialogTitle component="div" sx={{ pb: 0, pt: 2.5, px: 2.5 }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}><RestaurantMenuRounded /></Avatar><Box><Typography component="div" variant="h6" sx={{ fontWeight: 900 }}>{editingItem ? `Edit Menu - ${editingItem.name}` : "Tambah Produk"}</Typography><Typography variant="body2" color="text.secondary">Lengkapi informasi menu dan pengaturan produknya.</Typography></Box></Stack>
          {editingItem && <Box sx={{ mt: 1 }}><RestaurantTabs value={editorSection} onChange={setEditorSection} ariaLabel="Bagian edit produk" tabs={[{ value: "edit", label: "Edit Menu" }, { value: "variant", label: "Varian" }, { value: "recipe", label: "Resep" }, { value: "addon", label: "Add-on" }, { value: "packaging", label: "Kemasan" }, { value: "hpp", label: "Estimasi HPP" }]} /></Box>}
        </DialogTitle>

        <DialogContent
          sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}
          onKeyDown={(event) => {
            if ((!editingItem && creationStep !== 0 && creationStep !== 5) || (editingItem && editorSection !== "edit")) return;
            submitOnEnter(event, () => {
              if (saving) return;
              if (editingItem) void handleSave();
              else if (creationStep === 0) goToVariantStep();
              else void handleSave();
            });
          }}
        >
          {!editingItem && <Stepper activeStep={creationStep} sx={{ pt: 1, pb: 2 }}>{["Data menu", "Varian", "Resep", "Add-on", "Kemasan", "Estimasi HPP"].map((label) => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}</Stepper>}
          <Box sx={{ display: "grid", gridTemplateColumns: "1fr", gap: 2.5, pt: 1 }}>
          {(editingItem ? editorSection === "edit" : creationStep === 0) && <Stack spacing={2}>
            <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2.5, borderStyle: "dashed", bgcolor: "#fffcf8" }}><Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}><Box sx={{ width: 100, height: 90, flexShrink: 0, borderRadius: 2, overflow: "hidden", bgcolor: "#f8ede0", display: "grid", placeItems: "center", position: "relative", color: "#9a5b2e" }}>{imageFile ? <Box component="img" src={URL.createObjectURL(imageFile)} alt="Preview foto produk" sx={{ width: "100%", height: "100%", objectFit: "contain" }} /> : imageUrl ? <Box component="img" src={imageUrl} alt="Foto produk" sx={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <ImageOutlined sx={{ fontSize: 34 }} />}</Box><Box sx={{ minWidth: 0, flex: 1 }}><Typography sx={{ fontWeight: 800 }}>Foto menu</Typography><Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: .8 }}>JPG, PNG, WEBP atau AVIF · Maksimal 1 MB</Typography><Stack direction="row" spacing={1}><Button component="label" size="small" variant="outlined" startIcon={<CloudUploadRounded />} sx={{ borderRadius: 2, minHeight: 44, px: 1.75 }}>Pilih foto<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => { const file=event.target.files?.[0]; if(!file)return; if(!file.type.startsWith("image/")){setNotification({message:"File harus berupa gambar.",severity:"error"});return;} if(file.size>1024*1024){setNotification({message:"Ukuran foto maksimal 1 MB.",severity:"error"});return;} setImageFile(file);setImageUrl(""); }} /></Button>{(imageUrl||imageFile)&&<IconButton aria-label="Hapus foto" size="medium" onClick={()=>{setImageUrl("");setImageFile(null);}} sx={{ width: 48, height: 48, bgcolor: "#fff1f0", color: "#b42318", border: "1px solid #f2c7c3", "&:hover": { bgcolor: "#ffe4e1" } }}><DeleteOutlined fontSize="medium" /></IconButton>}</Stack></Box></Stack></Paper>
            <TextField
              label="Nama Menu"
              value={name}
              onChange={(event) => setName(event.target.value)}
              fullWidth
              required
              autoFocus
            />

            <FormControl fullWidth>
              <InputLabel id="menu-category-label">Kategori</InputLabel>
              <Select
                labelId="menu-category-label"
                label="Kategori"
                value={categoryId}
                onChange={(event) => { setCategoryId(event.target.value); setPackagingSelectionIds(null); }}
              >
                <MenuItem value="">
                  <em>Tanpa kategori</em>
                </MenuItem>

                {categories.map((category) => (
                  <MenuItem key={category.id} value={category.id}>
                    {category.name}
                    {!category.is_active ? " (Nonaktif)" : ""}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              label="Deskripsi"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              fullWidth
              multiline
              rows={3}
            />

            <TextField
              label="SKU Reguler"
              value={editingItem && skuLocked && !editingItem.sku ? "" : sku || (name.trim() ? makeMenuSku(generateSkuPrefix(name, usedSkus)) : "")}
              onChange={(event) => setSku(event.target.value)}
              fullWidth
              helperText={skuLocked ? (editingItem?.sku ? "SKU terkunci karena sudah digunakan pada transaksi." : "SKU belum tercatat dan tidak dapat ditambahkan karena menu sudah digunakan.") : "Dibuat otomatis dari nama menu. Kamu masih dapat mengubahnya sebelum digunakan."}
              slotProps={{ input: { readOnly: skuLocked, endAdornment: <InputAdornment position="end"><Tooltip title="SKU yang sudah tercatat pada transaksi tidak dapat diubah agar laporan tetap konsisten."><InfoOutlined fontSize="small" color="action" /></Tooltip></InputAdornment> } }}
            />

            <CurrencyTextField
              label="Harga Reguler (Rp)"
              value={basePrice}
              onValueChange={setBasePrice}
              fullWidth
              required
              helperText="Digunakan sebagai harga awal sebelum pilihan varian."
            />

            <Stack spacing={1}>
              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2.5, borderColor: isActive ? "#d7e3f2" : "#e4dfda", bgcolor: isActive ? "#fbfcff" : "#faf9f8" }}>
                <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                  <Box sx={{ minWidth: 0 }}><Stack direction="row" spacing={.75} sx={{ alignItems: "center", flexWrap: "wrap" }}><Typography sx={{ fontWeight: 800 }}>Status produk</Typography><Chip size="small" label={isActive ? "Aktif" : "Nonaktif"} color={isActive ? "success" : "default"} sx={{ height: 20, fontSize: 11, fontWeight: 750 }} /></Stack><Typography variant="caption" color="text.secondary">{isActive ? "Produk tampil dan digunakan di katalog." : "Produk disembunyikan dari katalog Kasir."}</Typography></Box>
                  <Switch checked={isActive} onChange={(event) => setIsActive(event.target.checked)} slotProps={{ input: { "aria-label": "Status aktif produk" } }} />
                </Stack>
              </Paper>
            </Stack>
          </Stack>}
          {editingItem && <Box sx={{ display: editorSection === "variant" ? "block" : "none", gridColumn: "1 / 2", gridRow: { xs: "auto", md: "1 / 2" }, minWidth: 0 }}><MenuVariants key={`${restaurantId}-${editingItem.id}-variants`} open embedded draftMode restaurantId={restaurantId} product={{ ...editingItem, sku: sku || editingItem.sku || makeMenuSku(generateSkuPrefix(name, usedSkus)) }} draftVariants={draftVariants} onDraftChange={setDraftVariants} onClose={() => setEditorSection("edit")} /></Box>}
          {!editingItem && creationStep === 1 && <MenuVariants open embedded draftMode restaurantId={restaurantId} product={{ id: "draft-product", name: name || "Produk baru", sku: sku || makeMenuSku(generateSkuPrefix(name, usedSkus)), base_price: Number(basePrice) || 0 }} draftVariants={draftVariants} onDraftChange={setDraftVariants} onClose={() => setCreationStep(0)} />}
          {editingItem && <Box sx={{ display: editorSection === "addon" ? "block" : "none", gridColumn: "1 / 2", gridRow: { xs: "auto", md: "1 / 2" }, minWidth: 0 }}><MenuItemAddonGroups key={`${restaurantId}-${editingItem.id}-addons`} open embedded draftMode restaurantId={restaurantId} product={{ ...editingItem, category_id: categoryId || null }} draftSelectedIds={draftAddonGroupIds} onDraftChange={setDraftAddonGroupIds} onClose={() => setEditorSection("edit")} onSaved={async () => undefined} onSelectionChange={(groups) => { setAddonGroups((current) => [...current.filter((group) => !groups.some((added) => added.id === group.id)), ...groups]); setPreviewRefresh((current) => current + 1); }} /></Box>}
          {editingItem && <Box sx={{ display: ["recipe", "packaging", "hpp"].includes(editorSection) ? "block" : "none", gridColumn: "1 / 2", gridRow: { xs: "auto", md: "1 / 2" }, minWidth: 0 }}><MenuInventorySettings key={`${restaurantId}-${editingItem.id}`} restaurantId={restaurantId} menuItemId={editingItem.id} saveHandlerRef={inventorySaveRef} section={editorSection === "recipe" || editorSection === "packaging" || editorSection === "hpp" ? editorSection : "recipe"} categoryId={categoryId || null} categoryName={getCategoryName(categoryId)} /></Box>}
          {!editingItem && creationStep === 3 && <MenuItemAddonGroups open embedded draftMode restaurantId={restaurantId} product={{ id: "draft-product", name: name || "Produk baru", category_id: categoryId || null }} draftSelectedIds={draftAddonGroupIds} onDraftChange={setDraftAddonGroupIds} onClose={() => setCreationStep(2)} onSaved={async () => undefined} onSelectionChange={(groups) => { setAddonGroups((current) => [...current.filter((group) => !groups.some((added) => added.id === group.id)), ...groups]); setPreviewRefresh((current) => current + 1); }} />}
          {!editingItem && <Box sx={{ display: creationStep === 2 || creationStep >= 4 ? "block" : "none", minWidth: 0 }}><MenuInventorySettings key={`${restaurantId}-draft-inventory`} restaurantId={restaurantId} menuItemId="draft-menu" saveHandlerRef={inventorySaveRef} draftMode draftVariants={draftVariants} section={creationStep === 4 ? "packaging" : creationStep === 5 ? "hpp" : "recipe"} categoryId={categoryId || null} categoryName={getCategoryName(categoryId)} draftPackagingSelectionIds={packagingSelectionIds} onPackagingSelectionChange={setPackagingSelectionIds} /></Box>}
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2, justifyContent: "space-between", flexShrink: 0 }}>
          {editingItem ? <Button color="error" startIcon={<DeleteOutlined />} onClick={() => { setDeleteTarget(editingItem); setDialogOpen(false); }}>Hapus produk</Button> : <Button onClick={() => setDialogOpen(false)} disabled={saving}>Batalkan</Button>}
          <Stack direction="row" spacing={1}>
            {!editingItem && creationStep > 0 && <Button onClick={() => setCreationStep((step) => step - 1)} disabled={saving}>Kembali</Button>}
            {editingItem && <Button onClick={() => setDialogOpen(false)} disabled={saving}>Batal</Button>}
            <Button variant="contained" onClick={editingItem ? handleSave : creationStep === 0 ? goToVariantStep : creationStep < 5 ? () => setCreationStep((step) => step + 1) : handleSave} disabled={saving}>
              {saving ? "Menyimpan..." : editingItem ? "Simpan Perubahan" : creationStep < 5 ? `Lanjut: ${["Varian", "Resep", "Add-on", "Kemasan", "Estimasi HPP"][creationStep]}` : "Buat Produk"}
            </Button>
          </Stack>
        </DialogActions>
        </Box>
        {dialogOpen && <Paper component="section" aria-label="Preview menu" elevation={0} sx={{ flex: "0 0 clamp(340px, 34vw, 460px)", minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", p: 2, border: "1px solid #e8e1d9", borderRadius: 3, boxShadow: "0 16px 44px rgba(44,34,25,.16)", bgcolor: "background.paper", overflow: "hidden", "@media (max-width: 900px)": { flex: "0 0 42%", overflow: "auto" } }}>
          <Typography sx={{ textAlign: "center", fontWeight: 850, color: "#51463d", mb: 1.5 }}>Preview</Typography>
          <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}><MenuItemPreview open={dialogOpen} embedded restaurantId={restaurantId} refreshKey={previewRefresh} draftMode={!editingItem} draftVariants={draftVariants} draftAddonGroupIds={draftAddonGroupIds} draftPackagingSelectionIds={packagingSelectionIds} onClose={() => undefined} product={{ id: editingItem?.id ?? "draft-product-preview", name: name || "Produk baru", description, base_price: Number(basePrice) || 0, image_url: imagePreviewUrl, category_name: getCategoryName(categoryId), category_id: categoryId || null }} /></Box>
        </Paper>}
        </Box>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
      >
        <DialogTitle>Hapus Produk?</DialogTitle>

        <DialogContent>
          Produk "{deleteTarget?.name}" akan dihapus. Jika masih memiliki varian
          atau relasi add-on, database dapat menolak penghapusan.
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDeleteTarget(null)}>Batal</Button>
          <Button color="error" variant="contained" onClick={handleDelete}>
            Hapus
          </Button>
        </DialogActions>
      </Dialog>

      {addonDetailTarget && (
        <MenuItemAddonDetails
          open={Boolean(addonDetailTarget)}
          onClose={() => setAddonDetailTarget(null)}
          restaurantId={restaurantId}
          product={addonDetailTarget}
        />
      )}

      <FeedbackSnackbar open={Boolean(notification)} severity={notification?.severity} message={notification?.message} onClose={() => setNotification(null)} />
    </Box>
  );
};

export default MenuItems;


