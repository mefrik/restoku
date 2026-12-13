import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  TextField,
  Paper,
  Step,
  StepLabel,
  Stepper,
  Stack,
  Typography,
} from "@mui/material";
import { supabase } from "../../lib/supabase";
import FeedbackSnackbar from "../common/FeedbackSnackbar";

interface AddonGroup {
  id: string;
  name: string;
  description: string | null;
  min_selections: number;
  max_selections: number | null;
  is_active: boolean;
  category_id: string | null;
}

interface MenuItemAddonGroupsProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  restaurantId: string;
  product: {
    id: string;
    name: string;
    category_id?: string | null;
  } | null;
  creationStep?: boolean;
  onNext?: () => void;
  embedded?: boolean;
  onSelectionChange?: (groups: AddonGroup[]) => void;
  draftMode?: boolean;
  draftSelectedIds?: string[];
  onDraftChange?: (groupIds: string[]) => void;
}

const MenuItemAddonGroups = ({
  open,
  onClose,
  onSaved,
  restaurantId,
  product,
  creationStep = false,
  onNext,
  embedded = false,
  onSelectionChange,
  draftMode = false,
  draftSelectedIds = [],
  onDraftChange,
}: MenuItemAddonGroupsProps) => {
  const [groups, setGroups] = useState<AddonGroup[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [originalIds, setOriginalIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDescription, setNewGroupDescription] = useState("");
  const [newGroupMin, setNewGroupMin] = useState("0");
  const [newGroupMax, setNewGroupMax] = useState("1");

  const [notification, setNotification] = useState<{
    message: string;
    severity: "success" | "error";
  } | null>(null);

  const fetchData = async () => {
    if (!product) return;

    setLoading(true);

    if (draftMode) {
      let groupsQuery = supabase.from("menu_addon_groups").select("id, name, description, min_selections, max_selections, is_active, category_id").eq("restaurant_id", restaurantId);
      groupsQuery = product.category_id ? groupsQuery.or(`category_id.is.null,category_id.eq.${product.category_id}`) : groupsQuery.is("category_id", null);
      const { data, error } = await groupsQuery.order("sort_order", { ascending: true }).order("name", { ascending: true });
      if (error) setNotification({ message: error.message, severity: "error" });
      else {
        const availableGroups = data ?? [];
        const availableIds = new Set(availableGroups.map((group) => group.id));
        const compatibleSelectedIds = draftSelectedIds.filter((id) => availableIds.has(id));
        setGroups(availableGroups);
        setSelectedIds(compatibleSelectedIds);
        setOriginalIds(compatibleSelectedIds);
        onDraftChange?.(compatibleSelectedIds);
      }
      setLoading(false);
      return;
    }

    let groupsQuery = supabase.from("menu_addon_groups").select("id, name, description, min_selections, max_selections, is_active, category_id").eq("restaurant_id", restaurantId);
    groupsQuery = product.category_id ? groupsQuery.or(`category_id.is.null,category_id.eq.${product.category_id}`) : groupsQuery.is("category_id", null);
    const [groupsResult, assignedResult] = await Promise.all([
      groupsQuery.order("sort_order", { ascending: true }).order("name", { ascending: true }),

      supabase
        .from("menu_item_addon_groups")
        .select("addon_group_id")
        .eq("restaurant_id", restaurantId)
        .eq("menu_item_id", product.id),
    ]);

    if (groupsResult.error) {
      setNotification({
        message: groupsResult.error.message,
        severity: "error",
      });
      setLoading(false);
      return;
    }

    if (assignedResult.error) {
      setNotification({
        message: assignedResult.error.message,
        severity: "error",
      });
      setLoading(false);
      return;
    }

    const availableGroups = groupsResult.data ?? [];
    const availableIds = new Set(availableGroups.map((group) => group.id));
    const assignedIds = (assignedResult.data ?? []).map((row) => row.addon_group_id).filter((id) => availableIds.has(id));

    setGroups(availableGroups);
    setSelectedIds(assignedIds);
    setOriginalIds(assignedIds);

    setLoading(false);
  };

  useEffect(() => {
    if (open && product) {
      fetchData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, product?.id, product?.category_id, restaurantId]);

  const handleToggle = async (groupId: string) => {
    if (!product || saving) return;
    const wasSelected = selectedIds.includes(groupId);
    const nextIds = wasSelected ? selectedIds.filter((id) => id !== groupId) : [...selectedIds, groupId];
    if (draftMode) {
      setSelectedIds(nextIds);
      onDraftChange?.(nextIds);
      return;
    }
    setSelectedIds(nextIds);
    setSaving(true);
    const result = wasSelected
      ? await supabase.from("menu_item_addon_groups").delete().eq("restaurant_id", restaurantId).eq("menu_item_id", product.id).eq("addon_group_id", groupId)
      : await supabase.from("menu_item_addon_groups").insert({ restaurant_id: restaurantId, menu_item_id: product.id, addon_group_id: groupId, sort_order: nextIds.indexOf(groupId) });
    setSaving(false);
    if (result.error) {
      setNotification({ message: result.error.message, severity: "error" });
      await fetchData();
      return;
    }
    setOriginalIds(nextIds);
    onSelectionChange?.(groups.filter((item) => nextIds.includes(item.id)));
    await onSaved();
  };

  const handleSave = async () => {
    if (!product) return;

    setSaving(true);

    const idsToDelete = originalIds.filter((id) => !selectedIds.includes(id));

    const idsToInsert = selectedIds.filter((id) => !originalIds.includes(id));

    if (idsToDelete.length > 0) {
      const { error } = await supabase
        .from("menu_item_addon_groups")
        .delete()
        .eq("restaurant_id", restaurantId)
        .eq("menu_item_id", product.id)
        .in("addon_group_id", idsToDelete);

      if (error) {
        setSaving(false);
        setNotification({ message: error.message, severity: "error" });
        return;
      }
    }

    if (idsToInsert.length > 0) {
      const payload = idsToInsert.map((groupId, index) => ({
        restaurant_id: restaurantId,
        menu_item_id: product.id,
        addon_group_id: groupId,
        sort_order: selectedIds.indexOf(groupId) + index,
      }));

      const { error } = await supabase
        .from("menu_item_addon_groups")
        .insert(payload);

      if (error) {
        setSaving(false);
        setNotification({ message: error.message, severity: "error" });
        return;
      }
    }

    setSaving(false);

    await onSaved();

    setNotification({
      message: "Kelompok Add-on berhasil diperbarui.",
      severity: "success",
    });

    if (onNext) onNext();
    else onClose();
  };

  const handleCreateGroup = async () => {
    if (!product || !newGroupName.trim()) return;
    const minSelections = Number(newGroupMin);
    const maxSelections = Number(newGroupMax);
    if (!Number.isInteger(minSelections) || minSelections < 0 || !Number.isInteger(maxSelections) || maxSelections < 1 || maxSelections < minSelections) {
      setNotification({ message: "Batas minimal dan maksimal pilihan tidak valid.", severity: "error" });
      return;
    }
    setSaving(true);
    const { data, error } = await supabase.from("menu_addon_groups").insert({
      restaurant_id: restaurantId,
      name: newGroupName.trim(),
      description: newGroupDescription.trim() || null,
      min_selections: minSelections,
      max_selections: maxSelections,
      is_active: true,
      category_id: product.category_id ?? null,
    }).select("id, name, description, min_selections, max_selections, is_active, category_id").single();
    setSaving(false);
    if (error || !data) {
      setNotification({ message: error?.message ?? "Add-on gagal dibuat.", severity: "error" });
      return;
    }
    const createdGroup = data as AddonGroup;
    setGroups((current) => [...current, createdGroup].sort((a, b) => a.name.localeCompare(b.name, "id-ID", { sensitivity: "base" })));
    const nextIds = [...selectedIds, createdGroup.id];
    setSelectedIds(nextIds);
    if (draftMode) onDraftChange?.(nextIds);
    onSelectionChange?.([...groups, createdGroup].filter((group) => nextIds.includes(group.id)));
    setNewGroupName("");
    setNewGroupDescription("");
    setNewGroupMin("0");
    setNewGroupMax("1");
    setCreateOpen(false);
    setNotification({ message: `Add-on berhasil dibuat untuk kategori ${product.category_id ? "menu ini" : "semua kategori"}.`, severity: "success" });
  };

  const PanelWrapper = (embedded ? Paper : Dialog) as ComponentType<any>;

  return (
    <>
      <PanelWrapper
        {...(embedded ? { elevation: 0, variant: "outlined", sx: { p: { xs: 1.5, md: 2 }, borderRadius: 2.5, minWidth: 0, height: "100%", overflowY: "auto", gridColumn: "1 / 2", gridRow: "1 / 2" } } : { open, onClose: () => !saving && onClose(), fullWidth: true, maxWidth: "sm" })}
      >
        {!embedded && <DialogTitle>
          {creationStep ? "Langkah 3 · Atur Add-on" : "Atur Add-on Produk"}
          {product && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Produk: {product.name}
            </Typography>
          )}
        </DialogTitle>}

        <DialogContent sx={embedded ? { p: "0 !important" } : undefined}>
          {creationStep && <Stepper activeStep={2} sx={{ pt: 1, pb: 2 }}>{["Data menu", "Varian", "Add-on"].map((label) => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}</Stepper>}
        {embedded && <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mb: 1.5, justifyContent: "space-between", alignItems: { sm: "center" } }}><Box><Typography variant="subtitle1" sx={{ fontWeight: 850 }}>Pilih kelompok add-on</Typography><Typography variant="body2" color="text.secondary">Tandai opsi tambahan yang bisa dipilih untuk produk ini.</Typography></Box><Button variant="contained" size="small" onClick={() => setCreateOpen(true)} disabled={loading || saving} sx={{ flexShrink: 0 }}>Tambah Add-on</Button></Stack>}
          {loading ? (
            <Stack sx={{ py: 4, alignItems: "center" }}>
              <CircularProgress />
            </Stack>
          ) : groups.length === 0 ? (
            <Alert severity="info" sx={{ mt: 1 }}>
              Belum ada kelompok Add-on. Buat kelompok Add-on terlebih dahulu
              melalui tab Add-on.
            </Alert>
          ) : (
            <Stack spacing={1.25} sx={{ pt: embedded ? 0 : 1 }}>
              {groups.map((group) => (
                <Paper key={group.id} variant="outlined" sx={{ borderRadius: 2.5, borderColor: selectedIds.includes(group.id) ? "#d97706" : "#e9e3dc", bgcolor: selectedIds.includes(group.id) ? "#fff8ef" : "#fff", opacity: group.is_active ? 1 : .6, transition: "all 160ms ease" }}>
                  <FormControlLabel sx={{ m: 0, px: { xs: 1.25, sm: 1.75 }, py: 1.25, minHeight: 88, width: "100%", alignItems: "center", "& .MuiFormControlLabel-label": { flex: 1 } }}
                    control={<Checkbox size="large" checked={selectedIds.includes(group.id)} onChange={() => handleToggle(group.id)} disabled={!group.is_active} sx={{ mr: 1, p: 1.25 }} />}
                    label={<Stack spacing={.35} sx={{ pr: 1 }}><Stack direction="row" spacing={.75} sx={{ alignItems: "center", flexWrap: "wrap" }}><Typography sx={{ fontWeight: 800, fontSize: 15 }}>{group.name}</Typography>{!group.is_active && <Chip size="small" label="Nonaktif" />}</Stack>{group.description && <Typography variant="body2" color="text.secondary">{group.description}</Typography>}<Typography variant="caption" color="text.secondary">Pilih {group.min_selections}–{group.max_selections === null ? "bebas" : group.max_selections} opsi</Typography></Stack>}
                  />
                </Paper>
              ))}
            </Stack>
          )}
        </DialogContent>

        {!embedded && <DialogActions sx={{ px: 3, pb: 2, justifyContent: "space-between" }}>
          <Button onClick={onClose} disabled={saving}>{creationStep ? "Batalkan" : "Batal"}</Button>
          {creationStep && <Button onClick={onNext} disabled={saving}>Lewati</Button>}

          <Button
            variant="contained"
            onClick={handleSave}
            disabled={loading || saving || groups.length === 0}
          >
            {saving ? "Menyimpan..." : creationStep ? "Simpan & selesai" : "Simpan"}
          </Button>
        </DialogActions>}
      </PanelWrapper>

      <Dialog open={createOpen} onClose={() => !saving && setCreateOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 850 }}>Tambah Add-on</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Alert severity="info">Kategori otomatis mengikuti menu ini: {product?.category_id ? "kategori menu saat ini" : "semua kategori (menu belum memiliki kategori)"}.</Alert>
            <TextField autoFocus required label="Nama Add-on" placeholder="Contoh: Tingkat pedas" value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void handleCreateGroup(); } }} />
            <TextField label="Deskripsi" value={newGroupDescription} onChange={(event) => setNewGroupDescription(event.target.value)} />
            <Stack direction="row" spacing={1.5}>
              <TextField fullWidth label="Pilihan minimum" type="number" value={newGroupMin} onChange={(event) => setNewGroupMin(event.target.value)} slotProps={{ htmlInput: { min: 0, step: 1 } }} />
              <TextField fullWidth label="Pilihan maksimum" type="number" value={newGroupMax} onChange={(event) => setNewGroupMax(event.target.value)} slotProps={{ htmlInput: { min: 1, step: 1 } }} />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setCreateOpen(false)} disabled={saving}>Batal</Button>
          <Button variant="contained" onClick={() => void handleCreateGroup()} disabled={saving || !newGroupName.trim()}>{saving ? "Menyimpan…" : "Tambah & pilih"}</Button>
        </DialogActions>
      </Dialog>

      <FeedbackSnackbar open={Boolean(notification)} severity={notification?.severity} message={notification?.message} onClose={() => setNotification(null)} />
    </>
  );
};

export default MenuItemAddonGroups;

