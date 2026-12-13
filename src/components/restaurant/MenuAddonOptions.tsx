import { useEffect, useState, type ElementType } from "react";
import {
  Alert,
  Avatar,
  Box,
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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { Add, Delete, Edit, TuneRounded } from "@mui/icons-material";
import { supabase } from "../../lib/supabase";
import FeedbackSnackbar from "../common/FeedbackSnackbar";
import CurrencyTextField from "../common/CurrencyTextField";
import { useListPagination } from "../common/useListPagination";
import { submitOnEnter } from "../common/submitOnEnter";

interface AddonGroup {
  id: string;
  name: string;
}

interface AddonOption {
  id: string;
  restaurant_id: string;
  addon_group_id: string;
  name: string;
  description: string | null;
  price_delta: number;
  is_active: boolean;
  sort_order: number;
  inventory_item_id: string | null;
  inventory_quantity: number | null;
}

interface InventoryItem { id: string; name: string; stock_unit_id: string; is_active: boolean; is_stock_tracked: boolean; item_type: string; }
interface InventoryUnit { id: string; symbol: string; }

interface MenuAddonOptionsProps {
  open: boolean;
  onClose: () => void;
  restaurantId: string;
  group: AddonGroup | null;
  inline?: boolean;
}

const initialForm = {
  name: "",
  description: "",
  price_delta: 0,
  inventory_item_id: "",
  inventory_quantity: "1",
  is_active: true,
};

export default function MenuAddonOptions({
  open,
  onClose,
  restaurantId,
  group,
  inline = false,
}: MenuAddonOptionsProps) {
  const [options, setOptions] = useState<AddonOption[]>([]);
  const { pageItems: pagedOptions, controls: pagination } = useListPagination(options);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryUnits, setInventoryUnits] = useState<InventoryUnit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingOption, setEditingOption] = useState<AddonOption | null>(null);
  const [deletingOption, setDeletingOption] = useState<AddonOption | null>(
    null,
  );
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchOptions = async () => {
    if (!group) return;

    setLoading(true);
    setError("");

    const [optionsResult, inventoryResult, unitsResult] = await Promise.all([
      supabase.from("menu_addons").select("*").eq("restaurant_id", restaurantId).eq("addon_group_id", group.id).order("sort_order", { ascending: true }).order("created_at", { ascending: true }).order("name", { ascending: true }),
      supabase.from("inventory_items").select("id, name, stock_unit_id, is_active, is_stock_tracked, item_type").eq("restaurant_id", restaurantId).order("name"),
      supabase.from("inventory_units").select("id, symbol").eq("is_active", true),
    ]);

    if (optionsResult.error || inventoryResult.error || unitsResult.error) {
      setError(optionsResult.error?.message ?? inventoryResult.error?.message ?? unitsResult.error?.message ?? "Data add-on gagal dimuat.");
    } else {
      const addonRows = optionsResult.data ?? [];
      const recipeResult = addonRows.length ? await supabase.from("menu_addon_recipe_components").select("menu_addon_id, inventory_item_id, quantity").eq("restaurant_id", restaurantId).in("menu_addon_id", addonRows.map((option) => option.id)) : { data: [], error: null };
      if (recipeResult.error) setError(recipeResult.error.message);
      else {
        const recipeByAddon = new Map((recipeResult.data ?? []).map((row) => [row.menu_addon_id, row]));
        setOptions(addonRows.map((option) => {
          const recipe = recipeByAddon.get(option.id);
          return { ...option, inventory_item_id: recipe?.inventory_item_id ?? null, inventory_quantity: recipe ? Number(recipe.quantity) : null };
        }));
      }
      setInventoryItems(inventoryResult.data ?? []);
      setInventoryUnits(unitsResult.data ?? []);
    }

    setLoading(false);
  };

  useEffect(() => {
    if (open && group) {
      fetchOptions();
    }
  }, [open, restaurantId, group?.id]);

  const handleOpenForm = (option?: AddonOption) => {
    if (option) {
      setEditingOption(option);
      setForm({
        name: option.name,
        description: option.description ?? "",
        price_delta: option.price_delta,
        inventory_item_id: option.inventory_item_id ?? "",
        inventory_quantity: String(option.inventory_quantity ?? 1),
        is_active: option.is_active,
      });
    } else {
      setEditingOption(null);
      setForm(initialForm);
    }

    setError("");
    setFormOpen(true);
  };

  const handleCloseForm = () => {
    if (saving) return;

    setFormOpen(false);
    setEditingOption(null);
    setForm(initialForm);
  };

  const handleSave = async () => {
    if (!group) return;

    const name = form.name.trim();

    if (!name) {
      setError("Nama pilihan add-on wajib diisi.");
      return;
    }

    if (!form.inventory_item_id) {
      setError("Stok inventori wajib dipilih untuk setiap pilihan add-on.");
      return;
    }

    if (!Number.isFinite(form.price_delta) || form.price_delta < 0) {
      setError("Harga tambahan tidak valid.");
      return;
    }
    if (form.inventory_item_id && (!Number.isFinite(Number(form.inventory_quantity)) || Number(form.inventory_quantity) <= 0)) {
      setError("Jumlah stok harus lebih dari 0.");
      return;
    }
    if (form.inventory_item_id) {
      const selectedItem = inventoryItems.find((item) => item.id === form.inventory_item_id);
      if (!selectedItem?.is_active || !selectedItem.is_stock_tracked || !["stock", "packaging"].includes(selectedItem.item_type)) {
        setError("Pilih stok aktif yang stoknya dilacak.");
        return;
      }
    }

    setSaving(true);
    setError("");

    const payload = {
      name,
      description: form.description.trim() || null,
      price_delta: form.price_delta,
      is_active: form.is_active,
    };

    const nextSortOrder = options.reduce((maximum, option) => Math.max(maximum, Number(option.sort_order) || 0), -10) + 10;
    const saved = editingOption
      ? await supabase.from("menu_addons").update(payload).eq("id", editingOption.id).eq("restaurant_id", restaurantId).eq("addon_group_id", group.id).select("id").single()
      : await supabase.from("menu_addons").insert({ ...payload, restaurant_id: restaurantId, addon_group_id: group.id, sort_order: nextSortOrder }).select("id").single();

    if (saved.error || !saved.data) {
      setError(saved.error?.message ?? "Add-on gagal disimpan.");
    } else {
      const recipeWrite = form.inventory_item_id
        ? await supabase.from("menu_addon_recipe_components").upsert({ restaurant_id: restaurantId, menu_addon_id: saved.data.id, inventory_item_id: form.inventory_item_id, quantity: Number(form.inventory_quantity) }, { onConflict: "menu_addon_id,inventory_item_id" })
        : { error: null };
      if (recipeWrite.error) {
        setError(`Add-on tersimpan, tetapi resep inventori gagal disimpan: ${recipeWrite.error.message}`);
      } else {
        const removeRecipe = await supabase.from("menu_addon_recipe_components").delete().eq("restaurant_id", restaurantId).eq("menu_addon_id", saved.data.id).neq("inventory_item_id", form.inventory_item_id || "00000000-0000-0000-0000-000000000000");
        if (removeRecipe.error) setError(`Add-on tersimpan, tetapi resep inventori lama gagal dibersihkan: ${removeRecipe.error.message}`);
        else {
          setFormOpen(false);
          setEditingOption(null);
          setForm(initialForm);
          await fetchOptions();
        }
      }
    }

    setSaving(false);
  };

  const handleToggleActive = async (option: AddonOption) => {
    const { error: updateError } = await supabase
      .from("menu_addons")
      .update({ is_active: !option.is_active })
      .eq("id", option.id)
      .eq("restaurant_id", restaurantId)
      .eq("addon_group_id", option.addon_group_id);

    if (updateError) {
      setError(updateError.message);
    } else {
      await fetchOptions();
    }
  };

  const handleDelete = async () => {
    if (!deletingOption) return;

    setDeleting(true);
    setError("");

    const { error: deleteError } = await supabase
      .from("menu_addons")
      .delete()
      .eq("id", deletingOption.id)
      .eq("restaurant_id", restaurantId)
      .eq("addon_group_id", deletingOption.addon_group_id);

    if (deleteError) {
      setError(deleteError.message);
    } else {
      setDeletingOption(null);
      await fetchOptions();
    }

    setDeleting(false);
  };

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(price);
  const inventoryById = new Map(inventoryItems.map((item) => [item.id, item]));
  const unitById = new Map(inventoryUnits.map((unit) => [unit.id, unit]));
  const selectableInventoryItems = inventoryItems.filter((item) => item.is_active && item.is_stock_tracked && ["stock", "packaging"].includes(item.item_type));
  const inventorySummary = (option: AddonOption) => {
    const item = option.inventory_item_id ? inventoryById.get(option.inventory_item_id) : null;
    return item ? `${item.name} · ${option.inventory_quantity} ${unitById.get(item.stock_unit_id)?.symbol ?? ""}${item.is_active && item.is_stock_tracked ? "" : " (stok tidak aktif)"}` : "Tidak mengurangi stok";
  };

  if (inline && !open) return null;

  const Root: ElementType = inline ? Paper : Dialog;

  return (
    <Root {...(inline
      ? { elevation: 0, sx: { mt: 2, border: "1px solid #eee7df", borderRadius: 3, overflow: "hidden" } }
      : { open, onClose, fullWidth: true, maxWidth: "md" })}>
      {!inline && <DialogTitle>
        Pilihan Add-on
        {group && (
          <Typography color="text.secondary" variant="subtitle2">
            Add-on: {group.name}
          </Typography>
        )}
      </DialogTitle>}

      <DialogContent>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          sx={{
            mb: 3,
            mt: 1,
            justifyContent: "space-between",
            alignItems: { xs: "stretch", sm: "center" },
          }}
        >
          <Box>
            <Typography sx={{ fontWeight: 600 }}>Daftar Pilihan</Typography>
            <Typography color="text.secondary" variant="body2">
              Kelola pilihan dan harga tambahan.
            </Typography>
          </Box>

          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={() => handleOpenForm()}
          >
            Tambah Pilihan
          </Button>
        </Stack>

        <FeedbackSnackbar open={Boolean(error)} severity="error" message={error} onClose={() => setError("")} />

        {loading ? (
          <Box sx={{ py: 5, justifyContent: "center", display: "flex" }}>
            <CircularProgress />
          </Box>
        ) : options.length === 0 ? (
          <Paper variant="outlined" sx={{ p: 4, textAlign: "center" }}>
            <Typography sx={{ fontWeight: 600 }}>
              Belum ada pilihan add-on
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              Tambahkan pilihan seperti Keju, Extra Espresso, atau Less Sugar.
            </Typography>
          </Paper>
        ) : (
          <TableContainer component={Paper} variant="outlined">
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Nama Pilihan</TableCell>
              <TableCell>Harga Tambahan</TableCell>
              <TableCell>Stok & jumlah</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Aksi</TableCell>
                </TableRow>
              </TableHead>

              <TableBody>
                {pagedOptions.map((option) => (
                  <TableRow key={option.id}>
                    <TableCell>
                      <Typography sx={{ fontWeight: 600 }}>
                        {option.name}
                      </Typography>
                      {option.description && (
                        <Typography variant="caption" color="text.secondary">
                          {option.description}
                        </Typography>
                      )}
                    </TableCell>

                    <TableCell>{formatPrice(option.price_delta)}</TableCell>
                    <TableCell>{inventorySummary(option)}</TableCell>

                    <TableCell>
                      <Switch
                        checked={option.is_active}
                        onChange={() => handleToggleActive(option)}
                      />
                    </TableCell>

                    <TableCell align="right">
                      <IconButton
                        color="primary"
                        onClick={() => handleOpenForm(option)}
                      >
                        <Edit />
                      </IconButton>

                      <IconButton
                        color="error"
                        onClick={() => setDeletingOption(option)}
                      >
                        <Delete />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}{pagination}
      </DialogContent>

      {!inline && <DialogActions>
        <Button onClick={onClose}>Tutup</Button>
      </DialogActions>
      }

      {/* Form Tambah / Edit Pilihan */}
      <Dialog open={formOpen} onClose={handleCloseForm} fullWidth maxWidth="sm" slotProps={{ paper: { sx: { borderRadius: 3.5, overflow: "hidden" } } }}>
        <DialogTitle component="div" sx={{ p: 2.5, background: "linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}><TuneRounded /></Avatar><Box><Typography variant="h6" sx={{ fontWeight: 900 }}>{editingOption ? "Edit Pilihan Add-on" : "Tambah Pilihan Add-on"}</Typography><Typography variant="body2" color="text.secondary">Atur nama, harga, dan stok untuk pilihan ini.</Typography></Box></Stack>
        </DialogTitle>

        <DialogContent onKeyDown={(event) => submitOnEnter(event, () => { if (!saving) void handleSave(); })}>
          <Stack spacing={2} sx={{ mt: 2.25 }}>
            <TextField
              label="Nama Pilihan"
              placeholder="Contoh: Extra Espresso"
              value={form.name}
              onChange={(event) =>
                setForm({
                  ...form,
                  name: event.target.value,
                })
              }
              required
              fullWidth
            />

            <TextField
              label="Deskripsi"
              value={form.description}
              onChange={(event) =>
                setForm({
                  ...form,
                  description: event.target.value,
                })
              }
              multiline
              rows={2}
              fullWidth
            />

            <CurrencyTextField
              label="Harga Tambahan"
              value={form.price_delta}
              onValueChange={(price_delta) => setForm({ ...form, price_delta: Number(price_delta) })}
              helperText="Masukkan 0 jika pilihan tidak dikenakan biaya."
              fullWidth
            />

            <FormControl fullWidth required error={!form.inventory_item_id}>
              <InputLabel id="addon-inventory-item-label">Stok</InputLabel>
              <Select labelId="addon-inventory-item-label" label="Stok wajib dipilih" value={form.inventory_item_id} onChange={(event) => setForm({ ...form, inventory_item_id: event.target.value })}>
                <MenuItem value="" disabled><em>Pilih stok inventori</em></MenuItem>
                {selectableInventoryItems.map((item) => <MenuItem key={item.id} value={item.id}>{item.name} · {unitById.get(item.stock_unit_id)?.symbol ?? "satuan"}</MenuItem>)}
              </Select>
              {!form.inventory_item_id && <Typography variant="caption" color="error" sx={{ mt: .5, mx: 1.75 }}>Pilih stok aktif yang dilacak inventori.</Typography>}
            </FormControl>
            {form.inventory_item_id && <TextField label={`Jumlah per pilihan (${unitById.get(inventoryById.get(form.inventory_item_id)?.stock_unit_id ?? "")?.symbol ?? "satuan stok"})`} type="number" value={form.inventory_quantity} onChange={(event) => setForm({ ...form, inventory_quantity: event.target.value })} slotProps={{ htmlInput: { min: 0.0001, step: "any" } }} helperText="Jumlah ini akan dikurangi dari stok setiap pilihan add-on dipesan." fullWidth />}

            <Stack direction="row" sx={{ alignItems: "center" }}>
              <Switch
                checked={form.is_active}
                onChange={(event) =>
                  setForm({
                    ...form,
                    is_active: event.target.checked,
                  })
                }
              />
              <Typography>Pilihan aktif</Typography>
            </Stack>
          </Stack>
        </DialogContent>

        <DialogActions>
          <Button onClick={handleCloseForm} disabled={saving}>
            Batal
          </Button>

          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Modal Konfirmasi Hapus */}
      <Dialog
        open={Boolean(deletingOption)}
        onClose={() => {
          if (!deleting) setDeletingOption(null);
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Hapus Pilihan Add-on?</DialogTitle>

        <DialogContent>
          <Typography>
            Apakah kamu yakin ingin menghapus pilihan{" "}
            <strong>{deletingOption?.name}</strong>?
          </Typography>

          <Alert severity="warning" sx={{ mt: 2 }}>
            Tindakan ini tidak dapat dibatalkan.
          </Alert>

        </DialogContent>

        <DialogActions>
          <Button
            onClick={() => {
              setDeletingOption(null);
              setError("");
            }}
            disabled={deleting}
          >
            Batal
          </Button>

          <Button
            color="error"
            variant="contained"
            onClick={handleDelete}
            disabled={deleting}
          >
            {deleting ? "Menghapus..." : "Ya, Hapus"}
          </Button>
        </DialogActions>
      </Dialog>
    </Root>
  );
}

