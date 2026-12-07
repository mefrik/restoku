import { useEffect, useState } from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { Add, Delete, Edit, ExpandMore, Tune } from "@mui/icons-material";
import { supabase } from "../../lib/supabase";
import MenuAddonOptions from "./MenuAddonOptions";

interface AddonGroup {
  id: string;
  restaurant_id: string;
  name: string;
  description: string | null;
  min_selections: number;
  max_selections: number | null;
  is_active: boolean;
}

interface MenuAddonsProps {
  restaurantId: string;
}

const initialForm = {
  name: "",
  description: "",
  min_selections: 0,
  max_selections: 1,
  is_active: true,
};

export default function MenuAddons({ restaurantId }: MenuAddonsProps) {
  const [groups, setGroups] = useState<AddonGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<AddonGroup | null>(null);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  const [deletingGroup, setDeletingGroup] = useState<AddonGroup | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<AddonGroup | null>(null);

  const fetchGroups = async () => {
    setLoading(true);
    setError("");

    const { data, error } = await supabase
      .from("menu_addon_groups")
      .select("*")
      .eq("restaurant_id", restaurantId)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (error) {
      setError(error.message);
    } else {
      setGroups(data ?? []);
    }

    setLoading(false);
  };

  useEffect(() => {
    fetchGroups();
  }, [restaurantId]);

  const handleOpen = (group?: AddonGroup) => {
    if (group) {
      setEditingGroup(group);
      setForm({
        name: group.name,
        description: group.description ?? "",
        min_selections: group.min_selections,
        max_selections: group.max_selections ?? 1,
        is_active: group.is_active,
      });
    } else {
      setEditingGroup(null);
      setForm(initialForm);
    }

    setError("");
    setOpen(true);
  };

  const handleClose = () => {
    if (saving) return;

    setOpen(false);
    setEditingGroup(null);
    setForm(initialForm);
  };

  const handleSave = async () => {
    const name = form.name.trim();

    if (!name) {
      setError("Nama kelompok add-on wajib diisi.");
      return;
    }

    if (
      form.min_selections < 0 ||
      form.max_selections < 1 ||
      form.max_selections < form.min_selections
    ) {
      setError("Pengaturan minimal dan maksimal pilihan tidak valid.");
      return;
    }

    setSaving(true);
    setError("");

    const payload = {
      name,
      description: form.description.trim() || null,
      min_selections: form.min_selections,
      max_selections: form.max_selections,
      is_active: form.is_active,
    };

    const query = editingGroup
      ? supabase
          .from("menu_addon_groups")
          .update(payload)
          .eq("id", editingGroup.id)
          .eq("restaurant_id", restaurantId)
      : supabase.from("menu_addon_groups").insert({
          ...payload,
          restaurant_id: restaurantId,
        });

    const { error: saveError } = await query;

    if (saveError) {
      setError(saveError.message);
    } else {
      setOpen(false);
      setEditingGroup(null);
      setForm(initialForm);
      await fetchGroups();
    }

    setSaving(false);
  };

  const handleToggleActive = async (group: AddonGroup) => {
    const { error: updateError } = await supabase
      .from("menu_addon_groups")
      .update({ is_active: !group.is_active })
      .eq("id", group.id)
      .eq("restaurant_id", restaurantId);

    if (updateError) {
      setError(updateError.message);
    } else {
      await fetchGroups();
    }
  };

  const handleDelete = async () => {
    if (!deletingGroup) return;

    setDeleting(true);
    setError("");

    const { error: deleteError } = await supabase
      .from("menu_addon_groups")
      .delete()
      .eq("id", deletingGroup.id)
      .eq("restaurant_id", restaurantId);

    if (deleteError) {
      setError(
        `Kelompok "${deletingGroup.name}" gagal dihapus. ${deleteError.message}`,
      );
    } else {
      setDeletingGroup(null);
      await fetchGroups();
    }

    setDeleting(false);
  };

  return (
    <Box>
      <Paper elevation={0} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: { xs: 1.75, sm: 2.25 }, mb: 2.25, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)" }}>
        <Avatar sx={{ width: 48, height: 48, bgcolor: "#f8e8d7", color: "#a64b0b" }}><Tune /></Avatar>
        <Box sx={{ flex: 1 }}><Typography variant="h5" sx={{ fontWeight: 850, color: "#29231e" }}>Add-on Menu</Typography><Typography variant="body2" color="text.secondary">Atur pilihan tambahan yang bisa dipilih pelanggan.</Typography></Box>
        <Button variant="contained" startIcon={<Add />} onClick={() => handleOpen()} sx={{ minHeight: 42, borderRadius: 2.25, px: 2, fontWeight: 800, whiteSpace: "nowrap" }}>Tambah Kelompok</Button>
      </Paper>

      {error && !open && !deletingGroup && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>{error}</Alert>}
      {loading ? <Box sx={{ py: 9, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : groups.length === 0 ? <Paper elevation={0} sx={{ p: 6, textAlign: "center", border: "1px dashed #decfbe", borderRadius: 3 }}><Avatar sx={{ width: 60, height: 60, mx: "auto", mb: 1.5, bgcolor: "#fbf0e4", color: "#a64b0b" }}><Tune /></Avatar><Typography variant="h6" sx={{ fontWeight: 800 }}>Belum ada kelompok add-on</Typography><Typography color="text.secondary" sx={{ mt: .5, mb: 2 }}>Buat kelompok seperti Topping, Level Gula, atau Extra.</Typography><Button variant="contained" startIcon={<Add />} onClick={() => handleOpen()}>Tambah Kelompok</Button></Paper> : <Stack spacing={1}>{groups.map((group) => <Accordion key={group.id} expanded={selectedGroup?.id === group.id} onChange={(_, expanded) => setSelectedGroup(expanded ? group : null)} elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: "12px !important", overflow: "hidden", "&::before": { display: "none" } }}><AccordionSummary expandIcon={<ExpandMore />} sx={{ px: 2, minHeight: 72, bgcolor: selectedGroup?.id === group.id ? "#fff8ef" : "#fff", "& .MuiAccordionSummary-content": { my: 1.25 } }}><Stack direction="row" sx={{ width: "100%", alignItems: "center", justifyContent: "space-between", gap: 2 }}><Box><Typography sx={{ fontWeight: 850 }}>{group.name}</Typography><Typography variant="body2" color="text.secondary">{group.description || "Kelompok opsi tambahan"} · Pilih {group.min_selections}–{group.max_selections ?? "bebas"}</Typography></Box><Stack direction="row" spacing={1} sx={{ alignItems: "center" }} onClick={(event) => event.stopPropagation()}><Chip size="small" label={group.is_active ? "Aktif" : "Nonaktif"} color={group.is_active ? "success" : "default"} /><Switch size="small" checked={group.is_active} onChange={() => void handleToggleActive(group)} /><IconButton size="medium" color="primary" onClick={() => handleOpen(group)} aria-label="Edit kelompok add-on"><Edit /></IconButton><IconButton size="medium" color="error" onClick={() => { setError(""); setDeletingGroup(group); }} aria-label="Hapus kelompok add-on"><Delete /></IconButton></Stack></Stack></AccordionSummary><AccordionDetails sx={{ pt: 0, px: 2, pb: 2 }}><MenuAddonOptions open restaurantId={restaurantId} group={group} inline onClose={() => setSelectedGroup(null)} /></AccordionDetails></Accordion>)}</Stack>}      {/* Modal Tambah / Edit Kelompok */}
      <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
        <DialogTitle>
          {editingGroup ? "Edit Kelompok Add-on" : "Tambah Kelompok Add-on"}
        </DialogTitle>

        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {error && (
              <Alert severity="error" onClose={() => setError("")}>
                {error}
              </Alert>
            )}

            <TextField
              label="Nama Kelompok"
              placeholder="Contoh: Topping"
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
              placeholder="Deskripsi kelompok add-on"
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

            <Stack direction="row" spacing={2}>
              <TextField
                label="Minimal Pilihan"
                type="number"
                value={form.min_selections}
                onChange={(event) =>
                  setForm({
                    ...form,
                    min_selections: Number(event.target.value),
                  })
                }
                slotProps={{
                  htmlInput: { min: 0, step: 1 },
                }}
                fullWidth
              />

              <TextField
                label="Maksimal Pilihan"
                type="number"
                value={form.max_selections}
                onChange={(event) =>
                  setForm({
                    ...form,
                    max_selections: Number(event.target.value),
                  })
                }
                slotProps={{
                  htmlInput: { min: 1, step: 1 },
                }}
                fullWidth
              />
            </Stack>

            <Alert severity="info">
              Minimal 0 berarti pilihan bersifat opsional. Maksimal 1 berarti
              hanya boleh memilih satu.
            </Alert>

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
              <Typography>Kelompok aktif</Typography>
            </Stack>
          </Stack>
        </DialogContent>

        <DialogActions>
          <Button onClick={handleClose} disabled={saving}>
            Batal
          </Button>

          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Modal Konfirmasi Hapus Kelompok */}
      <Dialog
        open={Boolean(deletingGroup)}
        onClose={() => {
          if (!deleting) setDeletingGroup(null);
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Hapus Kelompok Add-on?</DialogTitle>

        <DialogContent>
          <Typography>
            Apakah kamu yakin ingin menghapus kelompok{" "}
            <strong>{deletingGroup?.name}</strong>?
          </Typography>

          <Alert severity="warning" sx={{ mt: 2 }}>
            Tindakan ini tidak dapat dibatalkan. Kelompok yang masih digunakan
            oleh produk mungkin tidak dapat dihapus karena relasi database.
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
              setDeletingGroup(null);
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

    </Box>
  );
}


