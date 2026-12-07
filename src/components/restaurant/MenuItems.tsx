import { useEffect, useMemo, useState } from "react";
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
  Snackbar,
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
  CloseRounded,
  RestaurantMenuRounded,
} from "@mui/icons-material";
import MenuVariants from "./MenuVariants";
import MenuItemAddonGroups from "./MenuItemAddonGroups";
import { supabase } from "../../lib/supabase";
import MenuItemAddonDetails from "./MenuItemAddonDetails";
import MenuItemPreview from "./MenuItemPreview";
import RestaurantTabs from "./RestaurantTabs";

interface MenuCategory {
  id: string;
  name: string;
  is_active: boolean;
}

interface MenuAddonGroup {
  id: string;
  name: string;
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
  image_url: string | null;
}

interface MenuItemsProps {
  restaurantId: string;
}

const MenuItems = ({ restaurantId }: MenuItemsProps) => {
  const [items, setItems] = useState<MenuItemData[]>([]);
  const [variantCounts, setVariantCounts] = useState<Record<string, number>>({});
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
  const [editorSection, setEditorSection] = useState<"edit" | "variant" | "addon">("edit");
  const [creationStep, setCreationStep] = useState(0);
  const [draftVariants, setDraftVariants] = useState<MenuVariantDraft[]>([]);
  const [draftAddonGroupIds, setDraftAddonGroupIds] = useState<string[]>([]);
  const [previewRefresh, setPreviewRefresh] = useState(0);
  const [editingItem, setEditingItem] = useState<MenuItemData | null>(null);

  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [sku, setSku] = useState("");
  const [basePrice, setBasePrice] = useState("0");
  const [isAvailable, setIsAvailable] = useState(true);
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
            "id, category_id, name, description, sku, image_url, base_price, is_available, is_active, sort_order",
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
          .select("id, name")
          .eq("restaurant_id", restaurantId),

        supabase
          .from("menu_item_addon_groups")
          .select("menu_item_id, addon_group_id")
          .eq("restaurant_id", restaurantId),
        supabase.from("menu_variants").select("menu_item_id").eq("restaurant_id", restaurantId).eq("is_active", true),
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
      setVariantCounts((variantsResult.data ?? []).reduce<Record<string, number>>((counts, variant) => {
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
    setName("");
    setCategoryId("");
    setDescription("");
    setSku("");
    setBasePrice("0");
    setIsAvailable(true);
    setIsActive(true);
    setImageUrl("");
    setImageFile(null);
  };

  const openCreateDialog = () => {
    resetForm();
    setPreviewRefresh(0);
    setCreationStep(0);
    setDraftVariants([]);
    setDraftAddonGroupIds([]);
    setEditorSection("edit");
    setDialogOpen(true);
  };

  const openEditDialog = (item: MenuItemData) => {
    setEditorSection("edit");
    setPreviewRefresh(0);
    setEditingItem(item);
    setName(item.name);
    setCategoryId(item.category_id ?? "");
    setDescription(item.description ?? "");
    setSku(item.sku ?? "");
    setBasePrice(String(item.base_price));
    setIsAvailable(item.is_available);
    setIsActive(item.is_active);
    setImageUrl(item.image_url ?? "");
    setImageFile(null);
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
    const payload = { name: name.trim(), category_id: categoryId || null, description: description.trim() || null, sku: sku.trim() || null, image_url: nextImageUrl || null, base_price: parsedPrice, is_available: isAvailable, is_active: isActive };
    let saveError: Error | null = null;
    let newItem: MenuItemData | null = null;
    if (editingItem) {
      const result = await supabase.from("menu_items").update(payload).eq("id", editingItem.id).eq("restaurant_id", restaurantId);
      saveError = result.error;
    } else {
      const result = await supabase.from("menu_items").insert({ ...payload, restaurant_id: restaurantId, sort_order: items.length * 10 }).select("id, category_id, name, description, sku, image_url, base_price, is_available, is_active, sort_order").single();
      saveError = result.error;
      newItem = result.data as MenuItemData | null;
      if (!saveError && newItem && draftVariants.length) {
        const { error } = await supabase.from("menu_variants").insert(draftVariants.map((variant) => ({ restaurant_id: restaurantId, menu_item_id: newItem!.id, name: variant.name, price: variant.price, is_default: variant.is_default, is_active: variant.is_active, sort_order: variant.sort_order })));
        saveError = error;
      }
      if (!saveError && newItem && draftAddonGroupIds.length) {
        const { error } = await supabase.from("menu_item_addon_groups").insert(draftAddonGroupIds.map((groupId, index) => ({ restaurant_id: restaurantId, menu_item_id: newItem!.id, addon_group_id: groupId, sort_order: index * 10 })));
        saveError = error;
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
    setNotification({ message: newItem ? "Produk dan pengaturannya berhasil dibuat." : "Menu berhasil diperbarui.", severity: "success" });
  };

  const goToVariantStep = () => {
    if (!name.trim()) { setNotification({ message: "Nama produk wajib diisi.", severity: "error" }); return; }
    const parsedPrice = Number(basePrice);
    if (basePrice.trim() === "" || !Number.isFinite(parsedPrice) || parsedPrice < 0) { setNotification({ message: "Harga harus berupa angka nol atau lebih.", severity: "error" }); return; }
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

  return (
    <Box>
      <Paper elevation={0} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: { xs: 1.75, sm: 2.25 }, mb: 2.25, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)" }}>
        <Avatar sx={{ width: 48, height: 48, bgcolor: "#f8e8d7", color: "#a64b0b" }}><RestaurantMenuRounded /></Avatar>
        <Box sx={{ flex: 1 }}><Typography variant="h5" sx={{ fontWeight: 850, color: "#29231e" }}>Katalog Menu</Typography><Typography variant="body2" color="text.secondary">Kelola produk, foto, harga, dan ketersediaan.</Typography></Box>
        <Button variant="contained" startIcon={<Add />} onClick={openCreateDialog} sx={{ minHeight: 42, borderRadius: 2.25, px: 2, fontWeight: 800, whiteSpace: "nowrap" }}>Tambah Produk</Button>
      </Paper>
      {notification?.severity === "error" && <Alert severity="error" sx={{ mb: 2 }}>{notification.message}</Alert>}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} sx={{ mb: 2.25 }}><TextField fullWidth value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama menu atau SKU" size="small" sx={{ "& .MuiOutlinedInput-root": { bgcolor: "#fff", borderRadius: 2.5 } }} slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded color="action" /></InputAdornment> } }} /><FormControl size="small" sx={{ minWidth: { sm: 210 } }}><InputLabel id="menu-filter-category">Semua kategori</InputLabel><Select labelId="menu-filter-category" value={filterCategory} label="Semua kategori" onChange={(event) => setFilterCategory(event.target.value)} sx={{ bgcolor: "#fff", borderRadius: 2.5 }}><MenuItem value="all">Semua kategori</MenuItem>{categories.map((category) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}</Select></FormControl></Stack>
      {loading ? <Box sx={{ py: 9, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : items.length === 0 ? <Paper elevation={0} sx={{ p: 6, textAlign: "center", border: "1px dashed #decfbe", borderRadius: 3 }}><Avatar sx={{ width: 60, height: 60, mx: "auto", mb: 1.5, bgcolor: "#fbf0e4", color: "#a64b0b" }}><RestaurantMenuRounded /></Avatar><Typography variant="h6" sx={{ fontWeight: 800 }}>Mulai susun menu restoranmu</Typography><Typography color="text.secondary" sx={{ mt: .5, mb: 2 }}>Tambahkan produk pertama, lengkap dengan foto dan harga.</Typography><Button variant="contained" startIcon={<Add />} onClick={openCreateDialog}>Tambah produk</Button></Paper> : <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,245px),1fr))", gap: 2 }}>
      {items.filter((item) => (filterCategory === "all" || item.category_id === filterCategory) && `${item.name} ${item.sku ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())).map((item) => <Card key={item.id} elevation={0} onClick={() => openEditDialog(item)} sx={{ border: "1px solid #eee7df", borderRadius: 3, overflow: "hidden", cursor: "pointer", transition: "transform 180ms ease, box-shadow 180ms ease", "&:hover": { transform: "translateY(-3px)", boxShadow: "0 12px 28px rgba(56,39,25,.10)" }, "&:focus-visible": { outline: "3px solid #d97706", outlineOffset: 2 } }} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openEditDialog(item); } }}><CardActionArea component="div"><Box sx={{ position: "relative", height: 175, bgcolor: "#fbf4eb", background: "linear-gradient(145deg,#fff8eb,#f4e5d0)", display: "grid", placeItems: "center", overflow: "hidden" }}>{item.image_url ? <Box component="img" src={item.image_url} alt={item.name} loading="lazy" sx={{ width: "100%", height: "100%", objectFit: "contain", p: 1.5 }} /> : <Avatar sx={{ width: 68, height: 68, bgcolor: "rgba(180,83,9,.1)", color: "#a64b0b", fontSize: 30, fontWeight: 850 }}>{item.name.slice(0,1).toUpperCase()}</Avatar>}<Chip size="small" label={getCategoryName(item.category_id)} sx={{ position: "absolute", top: 10, left: 10, bgcolor: "rgba(255,255,255,.9)", fontWeight: 700 }} /><Chip size="small" label={item.is_available ? "Tersedia" : "Stok habis"} color={item.is_available ? "success" : "error"} sx={{ position: "absolute", top: 10, right: 10, fontWeight: 700 }} /></Box><CardContent sx={{ p: 1.75 }}><Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}><Box sx={{ minWidth: 0 }}><Typography sx={{ fontWeight: 850, fontSize: 16 }} noWrap>{item.name}</Typography><Typography variant="caption" color="text.secondary" noWrap>{item.sku ? `SKU: ${item.sku}` : item.description || "Tanpa deskripsi"}</Typography><Stack direction="row" spacing={.75} sx={{ alignItems: "center", mt: .45 }}><Typography variant="caption" color="text.secondary">Status Produk :</Typography><Chip size="small" label={item.is_active ? "Aktif" : "Nonaktif"} color={item.is_active ? "success" : "default"} sx={{ height: 18, fontSize: 10, fontWeight: 750, "& .MuiChip-label": { px: .75 } }} /></Stack></Box><Typography sx={{ color: "#a64b0b", fontWeight: 850, whiteSpace: "nowrap" }}>{formatPrice(item.base_price)}</Typography></Stack><Divider sx={{ my: 1.3 }} /><Typography variant="caption" color="text.secondary">Varian : {variantCounts[item.id] ?? 0}, Add On : {getAddonGroupNames(item.id).length}</Typography></CardContent></CardActionArea></Card>)}
      {!items.some((item) => (filterCategory === "all" || item.category_id === filterCategory) && `${item.name} ${item.sku ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())) && <Paper elevation={0} sx={{ gridColumn: "1 / -1", p: 4, textAlign: "center", border: "1px dashed #decfbe", borderRadius: 3 }}><Typography color="text.secondary">Produk tidak ditemukan untuk pencarian ini.</Typography></Paper>}
      </Box>}
      <Dialog
        open={dialogOpen}
        onClose={() => !saving && setDialogOpen(false)}
        fullWidth
        maxWidth={editingItem ? "lg" : "md"}
        slotProps={{ paper: { sx: editingItem ? { width: "min(1120px, calc(100vw - 32px))", height: "min(820px, calc(100dvh - 32px))", display: "flex", flexDirection: "column", borderRadius: 3 } : { width: "min(720px, calc(100vw - 32px))", height: "min(740px, calc(100dvh - 32px))", display: "flex", flexDirection: "column", borderRadius: 3 } } }}
      >
        <DialogTitle sx={{ pb: 0 }}>
          <Typography variant="h6" sx={{ fontWeight: 850 }}>{editingItem ? `Edit Menu - ${editingItem.name}` : "Tambah Menu"}</Typography>
          {editingItem && <Box sx={{ mt: 1 }}><RestaurantTabs value={editorSection} onChange={setEditorSection} ariaLabel="Bagian edit produk" tabs={[{ value: "edit", label: "Edit Menu" }, { value: "variant", label: "Varian" }, { value: "addon", label: "Add-on" }]} /></Box>}
        </DialogTitle>

        <DialogContent sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          {!editingItem && <Stepper activeStep={creationStep} sx={{ pt: 1, pb: 2 }}>{["Data menu", "Varian", "Add-on"].map((label) => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}</Stepper>}
          <Box sx={{ display: "grid", gridTemplateColumns: editingItem ? { xs: "1fr", md: "minmax(0,1.08fr) minmax(280px,.92fr)" } : "1fr", gap: 2.5, pt: 1 }}>
          {(editingItem ? editorSection === "edit" : creationStep === 0) && <Stack spacing={2}>
            <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2.5, borderStyle: "dashed", bgcolor: "#fffcf8" }}><Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}><Box sx={{ width: 100, height: 90, flexShrink: 0, borderRadius: 2, overflow: "hidden", bgcolor: "#f8ede0", display: "grid", placeItems: "center", position: "relative", color: "#9a5b2e" }}>{imageFile ? <Box component="img" src={URL.createObjectURL(imageFile)} alt="Preview foto produk" sx={{ width: "100%", height: "100%", objectFit: "contain" }} /> : imageUrl ? <Box component="img" src={imageUrl} alt="Foto produk" sx={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <ImageOutlined sx={{ fontSize: 34 }} />}</Box><Box sx={{ minWidth: 0, flex: 1 }}><Typography sx={{ fontWeight: 800 }}>Foto menu</Typography><Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: .8 }}>JPG, PNG, WEBP atau AVIF · Maksimal 1 MB</Typography><Stack direction="row" spacing={1}><Button component="label" size="small" variant="outlined" startIcon={<CloudUploadRounded />} sx={{ borderRadius: 2, minHeight: 44, px: 1.75 }}>Pilih foto<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => { const file=event.target.files?.[0]; if(!file)return; if(!file.type.startsWith("image/")){setNotification({message:"File harus berupa gambar.",severity:"error"});return;} if(file.size>1024*1024){setNotification({message:"Ukuran foto maksimal 1 MB.",severity:"error"});return;} setImageFile(file);setImageUrl(""); }} /></Button>{(imageUrl||imageFile)&&<IconButton aria-label="Hapus foto" size="medium" onClick={()=>{setImageUrl("");setImageFile(null);}} sx={{ width: 48, height: 48, bgcolor: "#fff1f0", color: "#b42318", border: "1px solid #f2c7c3", "&:hover": { bgcolor: "#ffe4e1" } }}><CloseRounded fontSize="medium" /></IconButton>}</Stack></Box></Stack></Paper>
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
                onChange={(event) => setCategoryId(event.target.value)}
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
              label="SKU (Opsional)"
              value={sku}
              onChange={(event) => setSku(event.target.value)}
              fullWidth
            />

            <TextField
              label="Harga Dasar (Rp)"
              type="number"
              value={basePrice}
              onChange={(event) => setBasePrice(event.target.value)}
              fullWidth
              required
              slotProps={{
                htmlInput: { min: 0, step: 500 },
              }}
              helperText="Digunakan sebagai harga jual produk tanpa varian."
            />

            <Stack spacing={1}>
              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2.5, borderColor: isAvailable ? "#cfe8d5" : "#f2cccc", bgcolor: isAvailable ? "#fbfefb" : "#fffafa" }}>
                <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                  <Box sx={{ minWidth: 0 }}><Stack direction="row" spacing={.75} sx={{ alignItems: "center", flexWrap: "wrap" }}><Typography sx={{ fontWeight: 800 }}>Ketersediaan</Typography><Chip size="small" label={isAvailable ? "Tersedia" : "Stok habis"} color={isAvailable ? "success" : "error"} sx={{ height: 20, fontSize: 11, fontWeight: 750 }} /></Stack><Typography variant="caption" color="text.secondary">{isAvailable ? "Produk bisa dipesan dari Kasir." : "Produk tetap di katalog, tetapi tidak bisa dipesan."}</Typography></Box>
                  <Switch checked={isAvailable} onChange={(event) => setIsAvailable(event.target.checked)} slotProps={{ input: { "aria-label": "Ketersediaan produk" } }} />
                </Stack>
              </Paper>
              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2.5, borderColor: isActive ? "#d7e3f2" : "#e4dfda", bgcolor: isActive ? "#fbfcff" : "#faf9f8" }}>
                <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                  <Box sx={{ minWidth: 0 }}><Stack direction="row" spacing={.75} sx={{ alignItems: "center", flexWrap: "wrap" }}><Typography sx={{ fontWeight: 800 }}>Status produk</Typography><Chip size="small" label={isActive ? "Aktif" : "Nonaktif"} color={isActive ? "success" : "default"} sx={{ height: 20, fontSize: 11, fontWeight: 750 }} /></Stack><Typography variant="caption" color="text.secondary">{isActive ? "Produk tampil dan digunakan di katalog." : "Produk disembunyikan dari katalog Kasir."}</Typography></Box>
                  <Switch checked={isActive} onChange={(event) => setIsActive(event.target.checked)} slotProps={{ input: { "aria-label": "Status aktif produk" } }} />
                </Stack>
              </Paper>
            </Stack>
          </Stack>}
          {editingItem && <Box sx={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 1, gridColumn: { md: "2 / 3" }, gridRow: { md: "1 / 2" }, alignSelf: "stretch", position: { md: "sticky" }, top: 0 }}>
            <Typography sx={{ textAlign: "center", fontWeight: 850, color: "#51463d" }}>Preview</Typography>
            <Box sx={{ flex: 1, minHeight: 0 }}><MenuItemPreview open embedded restaurantId={restaurantId} refreshKey={previewRefresh} onClose={() => undefined} product={{ id: editingItem.id, name, description, base_price: Number(basePrice) || 0, image_url: imagePreviewUrl, category_name: getCategoryName(categoryId) }} /></Box>
          </Box>}
          {editingItem && editorSection === "variant" && <MenuVariants open embedded restaurantId={restaurantId} product={editingItem} onClose={() => setEditorSection("edit")} onVariantsChange={() => setPreviewRefresh((current) => current + 1)} />}
          {!editingItem && creationStep === 1 && <MenuVariants open embedded draftMode restaurantId={restaurantId} product={{ id: "draft-product", name: name || "Produk baru", base_price: Number(basePrice) || 0 }} draftVariants={draftVariants} onDraftChange={setDraftVariants} onClose={() => setCreationStep(0)} />}
          {editingItem && editorSection === "addon" && <MenuItemAddonGroups open embedded restaurantId={restaurantId} product={editingItem} onClose={() => setEditorSection("edit")} onSaved={async () => undefined} onSelectionChange={() => setPreviewRefresh((current) => current + 1)} />}
          {!editingItem && creationStep === 2 && <MenuItemAddonGroups open embedded draftMode restaurantId={restaurantId} product={{ id: "draft-product", name: name || "Produk baru" }} draftSelectedIds={draftAddonGroupIds} onDraftChange={setDraftAddonGroupIds} onClose={() => setCreationStep(1)} onSaved={async () => undefined} />}
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2, justifyContent: "space-between", flexShrink: 0 }}>
          {editingItem ? <Button color="error" startIcon={<DeleteOutlined />} onClick={() => { setDeleteTarget(editingItem); setDialogOpen(false); }}>Hapus produk</Button> : <Button onClick={() => setDialogOpen(false)} disabled={saving}>Batalkan</Button>}
          <Stack direction="row" spacing={1}>
            {!editingItem && creationStep > 0 && <Button onClick={() => setCreationStep((step) => step - 1)} disabled={saving}>Kembali</Button>}
            {editingItem && <Button onClick={() => setDialogOpen(false)} disabled={saving}>Batal</Button>}
            <Button variant="contained" onClick={editingItem ? handleSave : creationStep === 0 ? goToVariantStep : creationStep === 1 ? () => setCreationStep(2) : handleSave} disabled={saving}>
              {saving ? "Menyimpan..." : editingItem ? "Simpan perubahan" : creationStep === 0 ? "Lanjut: Varian" : creationStep === 1 ? "Lanjut: Add-on" : "Buat Produk"}
            </Button>
          </Stack>
        </DialogActions>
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

      <Snackbar
        open={Boolean(notification)}
        autoHideDuration={4000}
        onClose={() => setNotification(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert
          severity={notification?.severity ?? "success"}
          onClose={() => setNotification(null)}
          variant="filled"
        >
          {notification?.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default MenuItems;


