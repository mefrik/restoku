import { useEffect, useState } from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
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
  Stack,
  Select,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { Add, CategoryRounded, CheckCircleRounded, Delete, Edit, ExpandMore, Tune } from "@mui/icons-material";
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
  category_id: string | null;
  category_name?: string;
}
interface AddonCategory { id: string; name: string; }

interface MenuAddonsProps {
  restaurantId: string;
}

const initialForm = {
  name: "",
  description: "",
  min_selections: 0,
  max_selections: 1,
  category_id: "",
  is_active: true,
};

export default function MenuAddons({ restaurantId }: MenuAddonsProps) {
  const [groups, setGroups] = useState<AddonGroup[]>([]);
  const [categories, setCategories] = useState<AddonCategory[]>([]);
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

    const [groupResult, categoryResult] = await Promise.all([
      supabase.from("menu_addon_groups").select("*").eq("restaurant_id", restaurantId).order("sort_order", { ascending: true }).order("name", { ascending: true }),
      supabase.from("menu_categories").select("id, name").eq("restaurant_id", restaurantId).order("sort_order", { ascending: true }),
    ]);

    if (groupResult.error || categoryResult.error) {
      setError(groupResult.error?.message ?? categoryResult.error?.message ?? "Add-on gagal dimuat.");
    } else {
      const categoryNameById = new Map((categoryResult.data ?? []).map((category) => [category.id, category.name]));
      setCategories(categoryResult.data ?? []);
      setGroups((groupResult.data ?? []).map((group) => ({ ...group, category_name: group.category_id ? categoryNameById.get(group.category_id) ?? "Kategori dihapus" : "Semua kategori" })));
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
        category_id: group.category_id ?? "",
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
      setError("Nama add-on wajib diisi.");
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
      category_id: form.category_id || null,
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
        `Add-on "${deletingGroup.name}" gagal dihapus. ${deleteError.message}`,
      );
    } else {
      setDeletingGroup(null);
      await fetchGroups();
    }

    setDeleting(false);
  };

  const groupedSections = [
    ...categories.map((category) => ({ id: category.id, name: category.name, groups: groups.filter((group) => group.category_id === category.id) })),
    { id: "all-categories", name: "Semua kategori", groups: groups.filter((group) => !group.category_id) },
  ].filter((section) => section.groups.length > 0);

  return (
    <Box>
      <Paper elevation={0} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: { xs: 1.75, sm: 2.25 }, mb: 2.25, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)" }}>
        <Avatar sx={{ width: 48, height: 48, bgcolor: "#f8e8d7", color: "#a64b0b" }}><Tune /></Avatar>
        <Box sx={{ flex: 1 }}><Typography variant="h5" sx={{ fontWeight: 850, color: "#29231e" }}>Add-on Menu</Typography><Typography variant="body2" color="text.secondary">Atur pilihan tambahan yang bisa dipilih pelanggan.</Typography></Box>
        <Button variant="contained" startIcon={<Add />} onClick={() => handleOpen()} sx={{ minHeight: 42, borderRadius: 2.25, px: 2, fontWeight: 800, whiteSpace: "nowrap" }}>Tambah Add-on</Button>
      </Paper>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3,minmax(0,1fr))" }, gap: 1.25, mb: 2 }}>
        {[{ label: "Total add-on", value: groups.length, icon: <Tune />, color: "#a64b0b", bg: "#fbf0e4" }, { label: "Add-on aktif", value: groups.filter((group) => group.is_active).length, icon: <CheckCircleRounded />, color: "#347653", bg: "#eaf5ef" }, { label: "Kategori terkait", value: new Set(groups.map((group) => group.category_id).filter(Boolean)).size, icon: <CategoryRounded />, color: "#3f6981", bg: "#eaf3f8" }].map((stat) => <Card key={stat.label} elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 2.75 }}><CardContent sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 1.75, "&:last-child": { pb: 1.75 } }}><Avatar variant="rounded" sx={{ width: 44, height: 44, borderRadius: 2, bgcolor: stat.bg, color: stat.color }}>{stat.icon}</Avatar><Box><Typography variant="h5" sx={{ fontWeight: 900, lineHeight: 1.1 }}>{stat.value}</Typography><Typography variant="body2" color="text.secondary">{stat.label}</Typography></Box></CardContent></Card>)}
      </Box>

      {error && !open && !deletingGroup && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>{error}</Alert>}
      {loading ? <Box sx={{ py: 9, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : groups.length === 0 ? <Paper elevation={0} sx={{ p: 6, textAlign: "center", border: "1px dashed #decfbe", borderRadius: 3 }}><Avatar sx={{ width: 60, height: 60, mx: "auto", mb: 1.5, bgcolor: "#fbf0e4", color: "#a64b0b" }}><Tune /></Avatar><Typography variant="h6" sx={{ fontWeight: 800 }}>Belum ada add-on</Typography><Typography color="text.secondary" sx={{ mt: .5, mb: 2 }}>Tambahkan add-on seperti Topping, Level Gula, atau Extra.</Typography><Button variant="contained" startIcon={<Add />} onClick={() => handleOpen()}>Tambah Add-on</Button></Paper> : <Stack spacing={3}>{groupedSections.map((section) => <Box key={section.id}><Typography variant="subtitle1" sx={{ fontWeight: 850, mb: 1.25 }}>{section.name}</Typography><Stack spacing={1}>{section.groups.map((group) => <Accordion key={group.id} expanded={selectedGroup?.id === group.id} onChange={(_, expanded) => setSelectedGroup(expanded ? group : null)} elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: "12px !important", overflow: "hidden", "&::before": { display: "none" } }}><AccordionSummary expandIcon={<ExpandMore />} sx={{ px: 2, minHeight: 72, bgcolor: selectedGroup?.id === group.id ? "#fff8ef" : "#fff", "& .MuiAccordionSummary-content": { my: 1.25 } }}><Stack direction="row" sx={{ width: "100%", alignItems: "center", justifyContent: "space-between", gap: 2 }}><Box><Typography sx={{ fontWeight: 850 }}>{group.name}</Typography><Typography variant="body2" color="text.secondary">{group.description || "Pilihan tambahan"} · Pilih {group.min_selections}–{group.max_selections ?? "bebas"}</Typography></Box><Stack direction="row" spacing={1} sx={{ alignItems: "center" }} onClick={(event) => event.stopPropagation()}><Chip size="small" label={group.is_active ? "Aktif" : "Nonaktif"} color={group.is_active ? "success" : "default"} /><Switch size="small" checked={group.is_active} onChange={() => void handleToggleActive(group)} /><IconButton size="medium" color="primary" onClick={() => handleOpen(group)} aria-label="Edit add-on"><Edit /></IconButton><IconButton size="medium" color="error" onClick={() => { setError(""); setDeletingGroup(group); }} aria-label="Hapus add-on"><Delete /></IconButton></Stack></Stack></AccordionSummary><AccordionDetails sx={{ pt: 0, px: 2, pb: 2 }}><MenuAddonOptions open restaurantId={restaurantId} group={group} inline onClose={() => setSelectedGroup(null)} /></AccordionDetails></Accordion>)}</Stack></Box>)}</Stack>}      {/* Modal Tambah / Edit Add-on */}
      <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm" slotProps={{ paper: { sx: { borderRadius: 3.5, overflow: "hidden" } } }}>
        <DialogTitle component="div" sx={{ p: 2.5, background: "linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}><Tune /></Avatar><Box><Typography component="div" variant="h6" sx={{ fontWeight: 900 }}>{editingGroup ? "Edit Add-on" : "Tambah Add-on"}</Typography><Typography variant="body2" color="text.secondary">Atur pilihan tambahan dan kategori menu terkait.</Typography></Box></Stack>
        </DialogTitle>

        <DialogContent>
          <Stack spacing={2} sx={{ mt: 2.25 }}>
            {error && (
              <Alert severity="error" onClose={() => setError("")}>
                {error}
              </Alert>
            )}

            <TextField
              label="Nama Add-on"
              placeholder="Contoh: Topping minuman"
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

            <FormControl fullWidth>
              <InputLabel id="addon-category-label">Kategori menu</InputLabel>
              <Select labelId="addon-category-label" label="Kategori menu" value={form.category_id} onChange={(event) => setForm({ ...form, category_id: event.target.value })}>
                <MenuItem value=""><em>Semua kategori</em></MenuItem>
                {categories.map((category) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}
              </Select>
            </FormControl>

            <TextField
              label="Deskripsi"
              placeholder="Deskripsi add-on"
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
              <Typography>Add-on aktif</Typography>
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

      {/* Modal Konfirmasi Hapus Add-on */}
      <Dialog
        open={Boolean(deletingGroup)}
        onClose={() => {
          if (!deleting) setDeletingGroup(null);
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Hapus Add-on?</DialogTitle>

        <DialogContent>
          <Typography>
            Apakah kamu yakin ingin menghapus add-on{" "}
            <strong>{deletingGroup?.name}</strong>?
          </Typography>

          <Alert severity="warning" sx={{ mt: 2 }}>
            Tindakan ini tidak dapat dibatalkan. Add-on yang masih digunakan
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


