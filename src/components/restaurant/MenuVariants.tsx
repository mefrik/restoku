import { useEffect, useState } from "react"
import type { ComponentType } from 'react';
import {
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Paper,
  Step,
  StepLabel,
  Stepper,
  Stack,
  Switch,
  Chip,
  TextField,
  Typography,
  Box,
  Tooltip,
  InputAdornment,
} from "@mui/material";
import { Add, CloudUploadRounded, DeleteOutlined, EditOutlined, ImageOutlined, Star, InfoOutlined } from "@mui/icons-material";

import { supabase } from "../../lib/supabase";
import FeedbackSnackbar from "../common/FeedbackSnackbar";
import CurrencyTextField from "../common/CurrencyTextField";
import { nextVariantSku } from "../../lib/sku";
import { submitOnEnter } from "../common/submitOnEnter";

interface MenuVariantProduct {
  id: string;
  name: string;
  base_price: number;
  sku?: string | null;
}

interface VariantData {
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

interface MenuVariantsProps {
  open: boolean;
  onClose: () => void;
  restaurantId: string;
  product: MenuVariantProduct;
  creationStep?: boolean;
  onNext?: () => void;
  embedded?: boolean;
  onVariantsChange?: (variants: VariantData[]) => void;
  draftMode?: boolean;
  draftVariants?: VariantData[];
  onDraftChange?: (variants: VariantData[]) => void;
}

const initialForm = {
  name: "",
  sku: "",
  price: "",
  is_default: false,
  is_active: true,
  image_url: "" as string,
  image_file: null as File | null,
};

const MenuVariants = ({
  open,
  onClose,
  restaurantId,
  product,
  creationStep = false,
  onNext,
  embedded = false,
  onVariantsChange,
  draftMode = false,
  draftVariants = [],
  onDraftChange,
}: MenuVariantsProps) => {
  const [variants, setVariants] = useState<VariantData[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingVariant, setEditingVariant] = useState<VariantData | null>(
    null,
  );
  const [form, setForm] = useState(initialForm);

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(price);

  const fetchVariants = async (notifyChange = false) => {
    if (draftMode) {
      setVariants(draftVariants);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");

    const { data, error } = await supabase
      .from("menu_variants")
      .select("*")
      .eq("restaurant_id", restaurantId)
      .eq("menu_item_id", product.id)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (error) {
      setError(error.message);
    } else {
      setVariants(data ?? []);
      if (notifyChange) onVariantsChange?.(data ?? []);
    }

    setLoading(false);
  };

  const handleSetDefault = async (variant: VariantData) => {
    if (!variant.is_active) return;
    const makeDefault = !variant.is_default;
    if (draftMode) {
      const updated = variants.map((item) => ({ ...item, is_default: makeDefault ? item.id === variant.id : item.id === variant.id ? false : item.is_default }));
      setVariants(updated);
      onDraftChange?.(updated);
      return;
    }
    setSaving(true);
    const { error: clearError } = makeDefault ? await supabase.from("menu_variants").update({ is_default: false }).eq("restaurant_id", restaurantId).eq("menu_item_id", product.id).eq("is_default", true) : { error: null };
    const { error: updateError } = clearError ? { error: clearError } : await supabase.from("menu_variants").update({ is_default: makeDefault }).eq("restaurant_id", restaurantId).eq("menu_item_id", product.id).eq("id", variant.id);
    setSaving(false);
    if (updateError) { setError(updateError.message); return; }
    await fetchVariants(true);
  };

  useEffect(() => {
    if (open) {
      fetchVariants();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, restaurantId, product.id]);

  const openCreateForm = () => {
    setEditingVariant(null);
    setForm({
      ...initialForm,
      sku: nextVariantSku(product.sku, variants.map((variant) => variant.sku)),
      is_default: false,
    });

    setFormOpen(true);
  };

  const openEditForm = (variant: VariantData) => {
    setEditingVariant(variant);

    setForm({
      name: variant.name,
      sku: variant.sku ?? (variant.sku_locked ? "" : nextVariantSku(product.sku, variants.map((item) => item.sku))),
      price: String(variant.price),
      is_default: variant.is_default,
      is_active: variant.is_active,
      image_url: variant.image_url ?? "",
      image_file: null,
    });

    setFormOpen(true);
  };

  const handleSave = async () => {
    const price = Number(form.price);

    if (!form.name.trim()) {
      setError("Nama varian wajib diisi.");
      return;
    }

    if (form.price.trim() === "" || !Number.isFinite(price) || price < 0) {
      setError("Harga varian harus berupa angka minimal 0.");
      return;
    }

    if (form.is_default && !form.is_active) {
      setError("Varian default harus dalam kondisi aktif.");
      return;
    }

    if (draftMode) {
      const next = editingVariant
        ? variants.map((variant) => variant.id === editingVariant.id ? { ...variant, ...form, price, name: form.name.trim() } : variant)
        : [...variants, { id: `draft-${crypto.randomUUID()}`, menu_item_id: product.id, name: form.name.trim(), sku: form.sku.trim() || nextVariantSku(product.sku, variants.map((variant) => variant.sku)), price, is_default: form.is_default, is_active: form.is_active, sort_order: variants.length * 10, image_url: form.image_url || null, image_file: form.image_file }];
      if (form.is_default) {
        const defaultId = editingVariant?.id ?? next[next.length - 1]?.id;
        next.forEach((variant) => { variant.is_default = variant.id === defaultId; });
      }
      setVariants(next);
      onDraftChange?.(next);
      setFormOpen(false);
      setEditingVariant(null);
      setForm(initialForm);
      return;
    }

    setSaving(true);
    setError("");

    try {
      let imageUrl = form.image_url || null;
      let uploadedPath: string | null = null;
      if (form.image_file) {
        const extension = form.image_file.name.split(".").pop()?.toLowerCase() || "jpg";
        uploadedPath = `${restaurantId}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("menu-product-images").upload(uploadedPath, form.image_file, { cacheControl: "3600", upsert: false, contentType: form.image_file.type });
        if (uploadError) throw uploadError;
        imageUrl = supabase.storage.from("menu-product-images").getPublicUrl(uploadedPath).data.publicUrl;
      }
      const payload = {
        name: form.name.trim(),
        sku: form.sku.trim() || (editingVariant?.sku_locked ? editingVariant.sku : nextVariantSku(product.sku, variants.map((variant) => variant.sku))),
        price,
        is_default: form.is_default,
        is_active: form.is_active,
        image_url: imageUrl,
      };

      if (form.is_default) {
        const { error: resetError } = await supabase
          .from("menu_variants")
          .update({ is_default: false })
          .eq("restaurant_id", restaurantId)
          .eq("menu_item_id", product.id)
          .eq("is_default", true);

        if (resetError) throw resetError;
      }

      if (editingVariant) {
        const { error: updateError } = await supabase
          .from("menu_variants")
          .update(payload)
          .eq("id", editingVariant.id)
          .eq("restaurant_id", restaurantId)
          .eq("menu_item_id", product.id);

        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase
          .from("menu_variants")
          .insert({
            ...payload,
            restaurant_id: restaurantId,
            menu_item_id: product.id,
            sort_order: variants.length * 10,
          });

        if (insertError) throw insertError;
      }

      setFormOpen(false);
      setEditingVariant(null);
      setForm(initialForm);

      await fetchVariants(true);
    } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menyimpan varian.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (variant: VariantData) => {
    if (draftMode) {
      const updated = variants.map((item) => item.id === variant.id ? { ...item, is_active: !item.is_active, is_default: item.is_active && item.is_default ? false : item.is_default } : item);
      setVariants(updated);
      onDraftChange?.(updated);
      return;
    }
    const { error } = await supabase
      .from("menu_variants")
      .update({ is_active: !variant.is_active, ...(variant.is_active && variant.is_default ? { is_default: false } : {}) })
      .eq("id", variant.id)
      .eq("restaurant_id", restaurantId)
      .eq("menu_item_id", product.id);

    if (error) {
      setError(error.message);
      return;
    }

    await fetchVariants(true);
  };

  const handleDelete = async (variant: VariantData) => {
    const confirmed = window.confirm(
      `Hapus varian "${variant.name}" dari ${product.name}?`,
    );

    if (!confirmed) return;

    if (draftMode) {
      const updated = variants.filter((item) => item.id !== variant.id);
      setVariants(updated);
      onDraftChange?.(updated);
      return;
    }

    setError("");

    try {
      if (variant.is_default) {
        const replacement = variants.find(
          (item) => item.id !== variant.id && item.is_active,
        );

        if (replacement) {
          const { error: unsetError } = await supabase
            .from("menu_variants")
            .update({ is_default: false })
            .eq("id", variant.id)
            .eq("restaurant_id", restaurantId);

          if (unsetError) throw unsetError;

          const { error: setError } = await supabase
            .from("menu_variants")
            .update({ is_default: true })
            .eq("id", replacement.id)
            .eq("restaurant_id", restaurantId);

          if (setError) throw setError;
        } else {
          const { error: unsetError } = await supabase
            .from("menu_variants")
            .update({ is_default: false })
            .eq("id", variant.id)
            .eq("restaurant_id", restaurantId);

          if (unsetError) throw unsetError;
        }
      }

      const { error: deleteError } = await supabase
        .from("menu_variants")
        .delete()
        .eq("id", variant.id)
        .eq("restaurant_id", restaurantId)
        .eq("menu_item_id", product.id);

      if (deleteError) throw deleteError;

      await fetchVariants(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus varian.");
    }
  };

  const PanelWrapper = (embedded ? Paper : Dialog) as ComponentType<any>;

  return (
    <PanelWrapper
      {...(embedded ? { elevation: 0, variant: "outlined", sx: { p: { xs: 1.5, md: 2 }, borderRadius: 2.5, minWidth: 0, height: "100%", overflowY: "auto", gridColumn: "1 / 2", gridRow: "1 / 2" } } : { open, onClose: () => { if (!saving) { setFormOpen(false); onClose(); } }, fullWidth: true, maxWidth: "md" })}
    >
      {!embedded && <DialogTitle>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {creationStep ? "Langkah 2 · Atur Varian" : "Kelola Varian Produk"}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {product.name}
        </Typography>
      </DialogTitle>}

      <DialogContent sx={embedded ? { p: "0 !important" } : undefined}>
        {creationStep && <Stepper activeStep={1} sx={{ pt: 1, pb: 2 }}>{["Data menu", "Varian", "Add-on"].map((label) => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}</Stepper>}
        <Stack spacing={embedded ? 2 : 3} sx={{ pt: embedded ? 0 : 1 }}>
          <FeedbackSnackbar open={Boolean(error)} severity="error" message={error} onClose={() => setError("")} />

          {!embedded && <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
            <Typography variant="body2" color="text.secondary">
              Harga Dasar Produk
            </Typography>

            <Typography variant="h5" sx={{ fontWeight: 700 }}>
              {formatPrice(Number(product.base_price))}
            </Typography>

            <Typography variant="caption" color="text.secondary">
              Harga dasar digunakan jika produk tidak memiliki varian.
            </Typography>
          </Paper>}

          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={2}
            sx={{
              alignItems: { sm: "center" },
              justifyContent: "space-between",
            }}
          >
            <Box><Typography variant={embedded ? "subtitle1" : "h6"} sx={{ fontWeight: 800 }}>Daftar Varian</Typography><Typography variant="body2" color="text.secondary">Atur pilihan dan harga yang pelanggan lihat.</Typography></Box>

            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={openCreateForm}
            >
              Tambah Varian
            </Button>
          </Stack>

          {loading ? (
            <Stack sx={{ py: 4, alignItems: "center" }}>
              <CircularProgress />
            </Stack>
          ) : variants.length === 0 ? (
            <Paper variant="outlined" sx={{ p: 4, textAlign: "center" }}>
              <Typography sx={{ fontWeight: 600 }}>
                Belum ada varian produk.
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                Produk ini masih menggunakan harga dasar.
              </Typography>
            </Paper>
          ) : (
            <Stack spacing={1.1}>
              {variants.map((variant) => <Paper key={variant.id} variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, minHeight: 82, borderRadius: 2.5, borderColor: variant.is_default ? "#e8b36b" : "#eee5dc", bgcolor: variant.is_active ? (variant.is_default ? "#fff8ec" : "#fff") : "#f7f5f2" }}>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", minHeight: 48 }}>
                  <Stack direction="row" spacing={1.25} sx={{ alignItems: "center", minWidth: 0 }}><Box sx={{ width: 58, height: 58, borderRadius: 1.75, bgcolor: "#f8ede0", display: "grid", placeItems: "center", overflow: "hidden", flexShrink: 0 }}>{variant.image_file ? <Typography variant="caption">Foto baru</Typography> : variant.image_url ? <Box component="img" src={variant.image_url} alt={variant.name} sx={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <ImageOutlined color="action" />}</Box><Box sx={{ minWidth: 0 }}><Stack direction="row" spacing={.75} sx={{ alignItems: "center", flexWrap: "wrap" }}><Typography sx={{ fontWeight: 850, fontSize: 16 }}>{variant.name}</Typography>{variant.is_default && <Chip size="small" icon={<Star />} label="Default" color="warning" variant="outlined" />}</Stack><Typography variant="caption" color="text.secondary">SKU: {variant.sku || "Belum dibuat"}</Typography><Typography sx={{ mt: .35, color: "#a64b0b", fontWeight: 850 }}>{formatPrice(Number(variant.price))}</Typography></Box></Stack>
                  <Stack direction="row" spacing={.5} sx={{ alignItems: "center", justifyContent: "space-between" }}><Stack direction="row" spacing={.25} sx={{ alignItems: "center", flexWrap: "wrap" }}><Stack direction="row" spacing={.35} sx={{ alignItems: "center" }}><Switch size="medium" checked={variant.is_default} onChange={() => void handleSetDefault(variant)} disabled={!variant.is_active || saving} /><Typography variant="body2" color="text.secondary">Default</Typography></Stack><Stack direction="row" spacing={.35} sx={{ alignItems: "center" }}><Switch size="medium" checked={variant.is_active} onChange={() => handleToggleActive(variant)} /><Typography variant="body2" color="text.secondary">{variant.is_active ? "Aktif" : "Nonaktif"}</Typography></Stack></Stack><IconButton size="medium" color="primary" onClick={() => openEditForm(variant)} aria-label="Edit varian" sx={{ width: 48, height: 48 }}><EditOutlined /></IconButton><IconButton size="medium" color="error" onClick={() => handleDelete(variant)} aria-label="Hapus varian" sx={{ width: 48, height: 48 }}><DeleteOutlined /></IconButton></Stack>
                </Stack>
              </Paper>)}
            </Stack>
          )}
        </Stack>
      </DialogContent>

      {!embedded && <DialogActions sx={{ px: 3, pb: 2, justifyContent: "space-between" }}>
        <Button onClick={onClose} disabled={saving}>{creationStep ? "Selesaikan nanti" : "Tutup"}</Button>
        {creationStep && <Button variant="contained" onClick={onNext} disabled={saving}>Lanjut: atur add-on</Button>}
      </DialogActions>}

      <Dialog
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>
          {editingVariant ? "Edit Varian" : "Tambah Varian"}
        </DialogTitle>

        <DialogContent onKeyDown={(event) => submitOnEnter(event, () => { if (!saving) void handleSave(); })}>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Nama Varian"
              placeholder="Contoh: Regular, Large, Jumbo"
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              fullWidth
              autoFocus
            />

            <TextField
              label="SKU"
              value={form.sku}
              onChange={(event) => setForm({ ...form, sku: event.target.value.toUpperCase() })}
              fullWidth
              helperText={editingVariant?.sku_locked ? "SKU terkunci karena sudah digunakan pada transaksi." : "Otomatis dari SKU menu. Kamu dapat mengubahnya sebelum digunakan."}
              slotProps={{ input: { readOnly: Boolean(editingVariant?.sku_locked), endAdornment: <InputAdornment position="end"><Tooltip title="SKU yang sudah tercatat pada transaksi tidak dapat diubah agar laporan tetap konsisten."><InfoOutlined fontSize="small" color="action" /></Tooltip></InputAdornment> } }}
            />

            <CurrencyTextField
              label="Harga (Rp)"
              value={form.price}
              onValueChange={(price) => setForm({ ...form, price })}
              fullWidth
            />

            <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <Box sx={{ width: 64, height: 64, flexShrink: 0, borderRadius: 1.5, bgcolor: "#f8ede0", display: "grid", placeItems: "center", overflow: "hidden" }}>
                  {form.image_file ? <Typography variant="caption">Foto dipilih</Typography> : form.image_url ? <Box component="img" src={form.image_url} alt="Foto varian" sx={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <ImageOutlined color="action" />}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 750, mb: 0.5 }}>Foto varian (opsional)</Typography><Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>JPG, PNG, WEBP atau AVIF · Maksimal 1 MB</Typography>
                  <Stack direction="row" spacing={0.75}>
                    <Button component="label" size="small" variant="outlined" startIcon={<CloudUploadRounded />}>Pilih foto<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (!file.type.startsWith("image/")) { setError("File harus berupa gambar."); return; } if (file.size > 1024 * 1024) { setError("Ukuran foto varian maksimal 1 MB."); return; } setError(""); setForm({ ...form, image_file: file, image_url: "" }); }} /></Button>
                    {(form.image_url || form.image_file) && <IconButton aria-label="Hapus foto varian" onClick={() => setForm({ ...form, image_url: "", image_file: null })}><DeleteOutlined /></IconButton>}
                  </Stack>
                </Box>
              </Stack>
            </Paper>

            <FormControlLabel
              control={
                <Switch
                  checked={form.is_default}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      is_default: event.target.checked,
                      is_active: event.target.checked ? true : form.is_active,
                    })
                  }
                />
              }
              label="Jadikan varian default"
            />

            <FormControlLabel
              control={
                <Switch
                  checked={form.is_active}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      is_active: event.target.checked,
                      is_default: event.target.checked
                        ? form.is_default
                        : false,
                    })
                  }
                />
              }
              label="Varian aktif"
            />
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setFormOpen(false)} disabled={saving}>
            Batal
          </Button>

          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan"}
          </Button>
        </DialogActions>
      </Dialog>
    </PanelWrapper>
  );
};

export default MenuVariants;

