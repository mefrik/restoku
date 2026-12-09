import { useEffect, useState } from "react";
import {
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
  IconButton,
  Paper,
  Snackbar,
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
import { Add, CategoryRounded, CheckCircleRounded, DeleteOutlined, EditOutlined } from "@mui/icons-material";

import { supabase } from "../../lib/supabase";
import { useListPagination } from "../common/useListPagination";

interface MenuCategory {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
}

interface MenuCategoriesProps {
  restaurantId: string;
}

const MenuCategories = ({ restaurantId }: MenuCategoriesProps) => {
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const { pageItems: pagedCategories, controls: pagination } = useListPagination(categories);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<MenuCategory | null>(
    null,
  );

  const [categoryName, setCategoryName] = useState("");
  const [description, setDescription] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<MenuCategory | null>(null);

  const [notification, setNotification] = useState<{
    message: string;
    severity: "success" | "error";
  } | null>(null);

  const fetchCategories = async () => {
    setLoading(true);

    const { data, error } = await supabase
      .from("menu_categories")
      .select("id, name, description, sort_order, is_active")
      .eq("restaurant_id", restaurantId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      setNotification({ message: error.message, severity: "error" });
    } else {
      setCategories(data ?? []);
    }

    setLoading(false);
  };

  useEffect(() => {
    fetchCategories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId]);

  const openCreateDialog = () => {
    setEditingCategory(null);
    setCategoryName("");
    setDescription("");
    setDialogOpen(true);
  };

  const openEditDialog = (category: MenuCategory) => {
    setEditingCategory(category);
    setCategoryName(category.name);
    setDescription(category.description ?? "");
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!categoryName.trim()) {
      setNotification({
        message: "Nama kategori wajib diisi.",
        severity: "error",
      });
      return;
    }

    setSaving(true);

    const payload = {
      name: categoryName.trim(),
      description: description.trim() || null,
    };

    const { error } = editingCategory
      ? await supabase
          .from("menu_categories")
          .update(payload)
          .eq("id", editingCategory.id)
          .eq("restaurant_id", restaurantId)
      : await supabase.from("menu_categories").insert({
          ...payload,
          restaurant_id: restaurantId,
          sort_order: categories.length * 10,
        });

    setSaving(false);

    if (error) {
      setNotification({ message: error.message, severity: "error" });
      return;
    }

    setDialogOpen(false);
    setNotification({
      message: editingCategory
        ? "Kategori berhasil diperbarui."
        : "Kategori berhasil ditambahkan.",
      severity: "success",
    });

    await fetchCategories();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;

    const { error } = await supabase
      .from("menu_categories")
      .delete()
      .eq("id", deleteTarget.id)
      .eq("restaurant_id", restaurantId);

    setDeleteTarget(null);

    if (error) {
      setNotification({ message: error.message, severity: "error" });
      return;
    }

    setNotification({
      message: "Kategori berhasil dihapus.",
      severity: "success",
    });

    await fetchCategories();
  };

  const handleToggleStatus = async (category: MenuCategory) => {
    const { error } = await supabase
      .from("menu_categories")
      .update({ is_active: !category.is_active })
      .eq("id", category.id)
      .eq("restaurant_id", restaurantId);

    if (error) {
      setNotification({ message: error.message, severity: "error" });
      return;
    }

    await fetchCategories();
  };

  return (
    <Box>
      <Paper elevation={0} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: { xs: 1.75, sm: 2.25 }, mb: 2.25, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)" }}>
        <Avatar sx={{ width: 48, height: 48, bgcolor: "#f8e8d7", color: "#a64b0b" }}><CategoryRounded /></Avatar>
        <Box sx={{ flex: 1 }}><Typography variant="h5" sx={{ fontWeight: 850, color: "#29231e" }}>Kategori Menu</Typography><Typography variant="body2" color="text.secondary">Kelompokkan produk agar mudah ditemukan di Kasir.</Typography></Box>
        <Button variant="contained" startIcon={<Add />} onClick={openCreateDialog} sx={{ minHeight: 42, borderRadius: 2.25, px: 2, fontWeight: 800, whiteSpace: "nowrap" }}>Tambah Kategori</Button>
      </Paper>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))" }, gap: 1.25, mb: 2 }}>
        {[{ label: "Total kategori", value: categories.length, icon: <CategoryRounded />, color: "#a64b0b", bg: "#fbf0e4" }, { label: "Kategori aktif", value: categories.filter((category) => category.is_active).length, icon: <CheckCircleRounded />, color: "#347653", bg: "#eaf5ef" }].map((stat) => <Card key={stat.label} elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 2.75 }}><CardContent sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 1.75, "&:last-child": { pb: 1.75 } }}><Avatar variant="rounded" sx={{ width: 44, height: 44, borderRadius: 2, bgcolor: stat.bg, color: stat.color }}>{stat.icon}</Avatar><Box><Typography variant="h5" sx={{ fontWeight: 900, lineHeight: 1.1 }}>{stat.value}</Typography><Typography variant="body2" color="text.secondary">{stat.label}</Typography></Box></CardContent></Card>)}
      </Box>
      {notification?.severity === "error" && <Alert severity="error" sx={{ mb: 2 }}>{notification.message}</Alert>}
      {loading ? <Box sx={{ py: 9, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : categories.length === 0 ? <Paper elevation={0} sx={{ p: 6, textAlign: "center", border: "1px dashed #decfbe", borderRadius: 3 }}><Avatar sx={{ width: 60, height: 60, mx: "auto", mb: 1.5, bgcolor: "#fbf0e4", color: "#a64b0b" }}><CategoryRounded /></Avatar><Typography variant="h6" sx={{ fontWeight: 800 }}>Belum ada kategori menu</Typography><Typography color="text.secondary" sx={{ mt: .5, mb: 2 }}>Buat kategori untuk merapikan katalog produk.</Typography><Button variant="contained" startIcon={<Add />} onClick={openCreateDialog}>Tambah Kategori</Button></Paper> : <TableContainer component={Paper} elevation={0} sx={{ border: "1px solid #eee7df", borderRadius: 2.75, overflow: "auto" }}><Table sx={{ minWidth: 680 }}><TableHead sx={{ bgcolor: "#faf8f5" }}><TableRow><TableCell sx={{ fontWeight: 850 }}>Kategori</TableCell><TableCell sx={{ fontWeight: 850 }}>Deskripsi</TableCell><TableCell sx={{ fontWeight: 850 }}>Status</TableCell><TableCell align="right" sx={{ fontWeight: 850 }}>Tindakan</TableCell></TableRow></TableHead><TableBody>{pagedCategories.map((category) => <TableRow key={category.id} hover sx={{ "&:last-child td": { borderBottom: 0 } }}><TableCell><Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ width: 40, height: 40, borderRadius: 2, bgcolor: "#fbf0e4", color: "#a64b0b" }}><CategoryRounded fontSize="small" /></Avatar><Typography sx={{ fontWeight: 800 }}>{category.name}</Typography></Stack></TableCell><TableCell sx={{ color: "text.secondary" }}>{category.description || "—"}</TableCell><TableCell><Stack direction="row" spacing={.75} sx={{ alignItems: "center" }}><Chip size="small" label={category.is_active ? "Aktif" : "Nonaktif"} color={category.is_active ? "success" : "default"} sx={{ height: 22, fontWeight: 750 }} /><Switch size="small" checked={category.is_active} onChange={() => void handleToggleStatus(category)} /></Stack></TableCell><TableCell align="right"><IconButton size="medium" color="primary" onClick={() => openEditDialog(category)} aria-label="Edit kategori" sx={{ width: 42, height: 42 }}><EditOutlined /></IconButton><IconButton size="medium" color="error" onClick={() => setDeleteTarget(category)} aria-label="Hapus kategori" sx={{ width: 42, height: 42 }}><DeleteOutlined /></IconButton></TableCell></TableRow>)}</TableBody></Table></TableContainer>}{pagination}
      <Dialog
        open={dialogOpen}
        onClose={() => !saving && setDialogOpen(false)}
        fullWidth
        maxWidth="sm"
        slotProps={{ paper: { sx: { borderRadius: 3.5, overflow: "hidden" } } }}
      >
        <DialogTitle component="div" sx={{ p: 2.5, background: "linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}><CategoryRounded /></Avatar><Box><Typography component="div" variant="h6" sx={{ fontWeight: 900 }}>{editingCategory ? "Edit Kategori" : "Tambah Kategori"}</Typography><Typography variant="body2" color="text.secondary">Kelompokkan produk agar mudah ditemukan di kasir.</Typography></Box></Stack>
        </DialogTitle>

        <DialogContent>
          <Stack spacing={2} sx={{ pt: 2.25 }}>
            <TextField
              label="Nama Kategori"
              value={categoryName}
              onChange={(event) => setCategoryName(event.target.value)}
              fullWidth
              required
              autoFocus
            />

            <TextField
              label="Deskripsi"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              fullWidth
              multiline
              rows={3}
            />
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>
            Batal
          </Button>

          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
      >
        <DialogTitle>Hapus Kategori?</DialogTitle>

        <DialogContent>
          Kategori "{deleteTarget?.name}" akan dihapus. Jika masih digunakan
          oleh produk menu, database akan menolak penghapusan.
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDeleteTarget(null)}>Batal</Button>
          <Button color="error" variant="contained" onClick={handleDelete}>
            Hapus
          </Button>
        </DialogActions>
      </Dialog>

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

export default MenuCategories;


