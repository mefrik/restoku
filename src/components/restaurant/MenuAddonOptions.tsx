import { useEffect, useState, type ElementType } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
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
import { Add, Delete, Edit } from "@mui/icons-material";
import { supabase } from "../../lib/supabase";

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
}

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

    const { data, error: fetchError } = await supabase
      .from("menu_addons")
      .select("*")
      .eq("restaurant_id", restaurantId)
      .eq("addon_group_id", group.id)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setOptions(data ?? []);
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

    if (!Number.isFinite(form.price_delta) || form.price_delta < 0) {
      setError("Harga tambahan tidak valid.");
      return;
    }

    setSaving(true);
    setError("");

    const payload = {
      name,
      description: form.description.trim() || null,
      price_delta: form.price_delta,
      is_active: form.is_active,
    };

    const query = editingOption
      ? supabase
          .from("menu_addons")
          .update(payload)
          .eq("id", editingOption.id)
          .eq("restaurant_id", restaurantId)
          .eq("addon_group_id", group.id)
      : supabase.from("menu_addons").insert({
          ...payload,
          restaurant_id: restaurantId,
          addon_group_id: group.id,
        });

    const { error: saveError } = await query;

    if (saveError) {
      setError(saveError.message);
    } else {
      setFormOpen(false);
      setEditingOption(null);
      setForm(initialForm);
      await fetchOptions();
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
            Kelompok: {group.name}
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

        {error && !formOpen && !deletingOption && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>
            {error}
          </Alert>
        )}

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
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Aksi</TableCell>
                </TableRow>
              </TableHead>

              <TableBody>
                {options.map((option) => (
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
        )}
      </DialogContent>

      {!inline && <DialogActions>
        <Button onClick={onClose}>Tutup</Button>
      </DialogActions>
      }

      {/* Form Tambah / Edit Pilihan */}
      <Dialog open={formOpen} onClose={handleCloseForm} fullWidth maxWidth="sm">
        <DialogTitle>
          {editingOption ? "Edit Pilihan Add-on" : "Tambah Pilihan Add-on"}
        </DialogTitle>

        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {error && (
              <Alert severity="error" onClose={() => setError("")}>
                {error}
              </Alert>
            )}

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

            <TextField
              label="Harga Tambahan"
              type="number"
              value={form.price_delta}
              onChange={(event) =>
                setForm({
                  ...form,
                  price_delta: Number(event.target.value),
                })
              }
              slotProps={{
                htmlInput: { min: 0, step: 500 },
              }}
              helperText="Masukkan 0 jika pilihan tidak dikenakan biaya."
              fullWidth
            />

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

          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}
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

