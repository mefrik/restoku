import { useCallback, useEffect, useMemo, useState, type MutableRefObject } from "react";
import {
  AddRounded,
  DeleteOutlineRounded,
  Inventory2Outlined,
} from "@mui/icons-material";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useAuth } from "../../contexts/AuthContext";
import { supabase } from "../../lib/supabase";
import CurrencyTextField from "../common/CurrencyTextField";

type InventoryItem = {
  id: string;
  name: string;
  item_type: string;
  stock_unit_id: string;
};
type InventoryUnit = { id: string; name: string; symbol: string };
type MenuVariant = { id: string; name: string; is_active: boolean };
type InventorySaveContext = { menuItemId: string; variantIdMap?: Record<string, string> };
type IngredientDraft = {
  id?: string;
  inventory_item_id: string;
  quantity: string;
};
type PackagingDraft = {
  id?: string;
  inventory_item_id: string;
  quantity: string;
  unit_price: string;
};

const MenuInventorySettings = ({
  restaurantId,
  menuItemId,
  saveHandlerRef,
  draftMode = false,
  draftVariants = [],
}: {
  restaurantId: string;
  menuItemId: string;
  saveHandlerRef?: MutableRefObject<((context?: InventorySaveContext) => Promise<boolean>) | null>;
  draftMode?: boolean;
  draftVariants?: MenuVariant[];
}) => {
  const { user } = useAuth();
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [units, setUnits] = useState<InventoryUnit[]>([]);
  const [variants, setVariants] = useState<MenuVariant[]>([]);
  const [recipeId, setRecipeId] = useState<string | null>(null);
  const [ingredients, setIngredients] = useState<IngredientDraft[]>([]);
  const [variantIngredients, setVariantIngredients] = useState<
    Record<string, IngredientDraft[]>
  >({});
  const [packaging, setPackaging] = useState<PackagingDraft[]>([]);
  const [originalIngredientIds, setOriginalIngredientIds] = useState<string[]>(
    [],
  );
  const [originalVariantIngredientIds, setOriginalVariantIngredientIds] =
    useState<Record<string, string[]>>({});
  const [originalPackagingIds, setOriginalPackagingIds] = useState<string[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{
    message: string;
    severity: "success" | "error";
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    const itemAndUnitResults = await Promise.all([
        supabase
          .from("inventory_items")
          .select("id, name, item_type, stock_unit_id")
          .eq("restaurant_id", restaurantId)
          .eq("is_active", true)
          .eq("is_stock_tracked", true)
          .in("item_type", ["raw_material", "packaging"])
          .order("name"),
        supabase
          .from("inventory_units")
          .select("id, name, symbol")
          .eq("is_active", true)
          .order("sort_order"),
      ]);
    const [itemsResult, unitsResult] = itemAndUnitResults;
    if (itemsResult.error || unitsResult.error) {
      setNotice({ message: itemsResult.error?.message ?? unitsResult.error?.message ?? "Data inventory gagal dimuat.", severity: "error" });
      setLoading(false);
      return;
    }
    setInventoryItems((itemsResult.data ?? []) as InventoryItem[]);
    setUnits((unitsResult.data ?? []) as InventoryUnit[]);
    if (draftMode) {
      setVariants(draftVariants.filter((variant) => variant.is_active));
      setLoading(false);
      return;
    }
    const [recipeResult, packagingResult, variantsResult] = await Promise.all([
        supabase
          .from("menu_item_recipes")
          .select("id")
          .eq("restaurant_id", restaurantId)
          .eq("menu_item_id", menuItemId)
          .eq("is_default", true)
          .eq("is_active", true)
          .maybeSingle(),
        supabase
          .from("menu_item_packaging_components")
          .select("id, inventory_item_id, quantity, unit_price")
          .eq("restaurant_id", restaurantId)
          .eq("menu_item_id", menuItemId)
          .eq("service_type", "takeaway")
          .order("sort_order"),
        supabase
          .from("menu_variants")
          .select("id, name, is_active")
          .eq("restaurant_id", restaurantId)
          .eq("menu_item_id", menuItemId)
          .eq("is_active", true)
          .order("sort_order"),
      ]);

    const firstError = recipeResult.error ??
      packagingResult.error ??
      variantsResult.error;
    if (firstError) {
      setNotice({ message: firstError.message, severity: "error" });
      setLoading(false);
      return;
    }

    const nextRecipeId = recipeResult.data?.id ?? null;
    const componentsResult = nextRecipeId
      ? await supabase
          .from("menu_recipe_components")
          .select("id, inventory_item_id, quantity")
          .eq("restaurant_id", restaurantId)
          .eq("recipe_id", nextRecipeId)
          .order("sort_order")
      : { data: [], error: null };
    const variantRows = (variantsResult.data ?? []) as MenuVariant[];
    const variantIds = variantRows.map((variant) => variant.id);
    const variantComponentsResult = variantIds.length
      ? await supabase
          .from("menu_variant_recipe_components")
          .select("id, menu_variant_id, inventory_item_id, quantity_change")
          .eq("restaurant_id", restaurantId)
          .in("menu_variant_id", variantIds)
          .order("created_at")
      : { data: [], error: null };
    if (componentsResult.error || variantComponentsResult.error) {
      const error = componentsResult.error ?? variantComponentsResult.error;
      setNotice({ message: error?.message ?? "Resep varian gagal dimuat.", severity: "error" });
      setLoading(false);
      return;
    }

    const nextIngredients = (componentsResult.data ?? []).map((row) => ({
      id: row.id,
      inventory_item_id: row.inventory_item_id,
      quantity: String(row.quantity),
    }));
    const nextPackaging = (packagingResult.data ?? []).map((row) => ({
      id: row.id,
      inventory_item_id: row.inventory_item_id,
      quantity: String(row.quantity),
      unit_price: String(row.unit_price ?? 0),
    }));
    const nextVariantIngredients: Record<string, IngredientDraft[]> =
      Object.fromEntries(
        variantRows.map((variant) => [
          variant.id,
          (variantComponentsResult.data ?? [])
            .filter((row) => row.menu_variant_id === variant.id)
            .map((row) => ({
              id: row.id,
              inventory_item_id: row.inventory_item_id,
              quantity: String(row.quantity_change),
            })),
        ]),
      );
    setVariants(variantRows);
    setRecipeId(nextRecipeId);
    setIngredients(nextIngredients);
    setVariantIngredients(nextVariantIngredients);
    setPackaging(nextPackaging);
    setOriginalIngredientIds(nextIngredients.flatMap((row) => row.id ?? []));
    setOriginalVariantIngredientIds(
      Object.fromEntries(
        Object.entries(nextVariantIngredients).map(([variantId, rows]) => [
          variantId,
          rows.flatMap((row) => row.id ?? []),
        ]),
      ),
    );
    setOriginalPackagingIds(nextPackaging.flatMap((row) => row.id ?? []));
    setLoading(false);
  }, [draftMode, menuItemId, restaurantId]);

  useEffect(() => {
    if (draftMode) setVariants(draftVariants.filter((variant) => variant.is_active));
  }, [draftMode, draftVariants]);

  useEffect(() => {
    void load();
  }, [load]);

  const unitsById = useMemo(
    () => new Map(units.map((unit) => [unit.id, unit])),
    [units],
  );
  const itemsById = useMemo(
    () => new Map(inventoryItems.map((item) => [item.id, item])),
    [inventoryItems],
  );

  const save = async (context: InventorySaveContext = { menuItemId }): Promise<boolean> => {
    if (!user) return false;
    setNotice(null);
    const targetMenuItemId = context.menuItemId;

    const cleanIngredients = ingredients.filter(
      (row) => row.inventory_item_id && Number(row.quantity) > 0,
    );
    const cleanPackaging = packaging.filter(
      (row) =>
        row.inventory_item_id &&
        Number(row.quantity) > 0 &&
        Number(row.unit_price) >= 0,
    );
    const cleanVariantIngredients = Object.fromEntries(
      variants.map((variant) => [
        variant.id,
        (variantIngredients[variant.id] ?? []).filter(
          (row) => row.inventory_item_id && Number(row.quantity) > 0,
        ),
      ]),
    );
    const duplicateIngredient =
      new Set(cleanIngredients.map((row) => row.inventory_item_id)).size !==
      cleanIngredients.length;
    const duplicatePackaging =
      new Set(cleanPackaging.map((row) => row.inventory_item_id)).size !==
      cleanPackaging.length;
    const duplicateVariantIngredient = variants.some((variant) => {
      const rows = cleanVariantIngredients[variant.id];
      return (
        new Set(rows.map((row) => row.inventory_item_id)).size !== rows.length
      );
    });
    if (duplicateIngredient || duplicatePackaging || duplicateVariantIngredient) {
      setNotice({
        message: "Setiap bahan hanya boleh ditambahkan satu kali pada daftar yang sama, termasuk resep varian.",
        severity: "error",
      });
      return false;
    }
    if (
      cleanIngredients.length !== ingredients.length ||
      cleanPackaging.length !== packaging.length ||
      variants.some(
        (variant) =>
          cleanVariantIngredients[variant.id].length !==
          (variantIngredients[variant.id] ?? []).length,
      )
    ) {
      setNotice({
        message: "Pilih bahan, isi jumlah lebih dari nol, dan isi harga kemasan yang valid.",
        severity: "error",
      });
      return false;
    }

    let currentRecipeId = recipeId;
    if (!currentRecipeId && cleanIngredients.length) {
      const { data, error } = await supabase
        .from("menu_item_recipes")
        .insert({
          restaurant_id: restaurantId,
          menu_item_id: targetMenuItemId,
          name: "Resep utama",
          is_default: true,
          is_active: true,
          created_by: user.id,
        })
        .select("id")
        .single();
      if (error || !data) {
        setNotice({
          message: error?.message ?? "Resep menu gagal dibuat.",
          severity: "error",
        });
          return false;
      }
      currentRecipeId = data.id;
      setRecipeId(data.id);
    }

    if (currentRecipeId) {
      const rows = cleanIngredients.map((row, index) => ({
        ...(row.id ? { id: row.id } : {}),
        restaurant_id: restaurantId,
        recipe_id: currentRecipeId,
        inventory_item_id: row.inventory_item_id,
        quantity: Number(row.quantity),
        notes: null,
        sort_order: index * 10,
      }));
      if (rows.length) {
        const { error } = await supabase
          .from("menu_recipe_components")
          .upsert(rows, { onConflict: "recipe_id,inventory_item_id" });
        if (error) {
          setNotice({ message: error.message, severity: "error" });
              return false;
        }
      }
      const retainedIds = new Set(rows.flatMap((row) => row.id ?? []));
      const removedIds = originalIngredientIds.filter(
        (id) => !retainedIds.has(id),
      );
      if (removedIds.length) {
        const { error } = await supabase
          .from("menu_recipe_components")
          .delete()
          .eq("restaurant_id", restaurantId)
          .in("id", removedIds);
        if (error) {
          setNotice({ message: error.message, severity: "error" });
              return false;
        }
      }
    }

    for (const variant of variants) {
      const targetVariantId = context.variantIdMap?.[variant.id] ?? (variant.id.startsWith("draft-") ? null : variant.id);
      if (!targetVariantId) continue;
      const variantRows = cleanVariantIngredients[variant.id].map(
        (row) => ({
          ...(row.id ? { id: row.id } : {}),
          restaurant_id: restaurantId,
          menu_variant_id: targetVariantId,
          inventory_item_id: row.inventory_item_id,
          quantity_change: Number(row.quantity),
          notes: null,
        }),
      );
      if (variantRows.length) {
        const { error } = await supabase
          .from("menu_variant_recipe_components")
          .upsert(variantRows, {
            onConflict: "menu_variant_id,inventory_item_id",
          });
        if (error) {
          setNotice({ message: error.message, severity: "error" });
              return false;
        }
      }
      const retainedIds = new Set(variantRows.flatMap((row) => row.id ?? []));
      const removedIds = (originalVariantIngredientIds[variant.id] ?? []).filter(
        (id) => !retainedIds.has(id),
      );
      if (removedIds.length) {
        const { error } = await supabase
          .from("menu_variant_recipe_components")
          .delete()
          .eq("restaurant_id", restaurantId)
          .in("id", removedIds);
        if (error) {
          setNotice({ message: error.message, severity: "error" });
              return false;
        }
      }
    }

    const packageRows = cleanPackaging.map((row, index) => ({
      ...(row.id ? { id: row.id } : {}),
      restaurant_id: restaurantId,
          menu_item_id: targetMenuItemId,
      inventory_item_id: row.inventory_item_id,
      service_type: "takeaway" as const,
      quantity: Number(row.quantity),
      unit_price: Number(row.unit_price),
      is_default: true,
      is_optional: false,
      sort_order: index * 10,
    }));
    if (packageRows.length) {
      const { error } = await supabase
        .from("menu_item_packaging_components")
        .upsert(packageRows, {
          onConflict:
            "restaurant_id,menu_item_id,inventory_item_id,service_type",
        });
      if (error) {
        setNotice({ message: error.message, severity: "error" });
          return false;
      }
    }
    const retainedPackageIds = new Set(
      packageRows.flatMap((row) => row.id ?? []),
    );
    const removedPackageIds = originalPackagingIds.filter(
      (id) => !retainedPackageIds.has(id),
    );
    if (removedPackageIds.length) {
      const { error } = await supabase
        .from("menu_item_packaging_components")
        .delete()
        .eq("restaurant_id", restaurantId)
        .in("id", removedPackageIds);
      if (error) {
        setNotice({ message: error.message, severity: "error" });
          return false;
      }
    }

    await load();
    setNotice({
      message: "Resep utama, resep varian, dan kemasan takeaway berhasil disimpan.",
      severity: "success",
    });
    return true;
  };

  if (saveHandlerRef) saveHandlerRef.current = save;

  const addIngredient = () =>
    setIngredients((current) => [
      ...current,
      { inventory_item_id: "", quantity: "1" },
    ]);
  const addVariantIngredient = (variantId: string) =>
    setVariantIngredients((current) => ({
      ...current,
      [variantId]: [
        ...(current[variantId] ?? []),
        { inventory_item_id: "", quantity: "1" },
      ],
    }));
  const addPackaging = () =>
    setPackaging((current) => [
      ...current,
      { inventory_item_id: "", quantity: "1", unit_price: "0" },
    ]);

  if (loading)
    return (
      <Box sx={{ py: 7, display: "grid", placeItems: "center" }}>
        <CircularProgress />
      </Box>
    );

  return (
    <Stack spacing={2} sx={{ gridColumn: "1 / -1", minWidth: 0, pb: 1 }}>
      {notice && (
        <Alert severity={notice.severity} onClose={() => setNotice(null)}>
          {notice.message}
        </Alert>
      )}
      <Alert severity="info" icon={<Inventory2Outlined />}>
        Jumlah bahan dihitung per porsi menu dan memakai satuan stok inventory.
        Stok berkurang saat pesanan dikonfirmasi. Kemasan ditagihkan hanya untuk
        order takeaway.
      </Alert>

      <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
        <CardContent>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}
          >
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 850 }}>
                Resep bahan
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Bahan yang dipakai untuk membuat satu porsi menu.
              </Typography>
            </Box>
            <Button startIcon={<AddRounded />} onClick={addIngredient}>
              Tambah bahan
            </Button>
          </Stack>

          {ingredients.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>
              Belum ada bahan resep. Tambahkan bahan agar penjualan menu dapat
              mengurangi stok inventory.
            </Typography>
          ) : (
            <Stack spacing={1.25} sx={{ mt: 2 }}>
              {ingredients.map((row, index) => {
                const item = itemsById.get(row.inventory_item_id);
                const unit = item ? unitsById.get(item.stock_unit_id) : null;
                return (
                  <Stack
                    key={row.id ?? `ingredient-${index}`}
                    direction={{ xs: "column", sm: "row" }}
                    spacing={1}
                    sx={{ alignItems: { sm: "center" } }}
                  >
                    <FormControl size="small" fullWidth>
                      <InputLabel id={`recipe-item-${index}`}>Bahan inventory</InputLabel>
                      <Select
                        labelId={`recipe-item-${index}`}
                        label="Bahan inventory"
                        value={row.inventory_item_id}
                        onChange={(event) =>
                          setIngredients((current) =>
                            current.map((entry, entryIndex) =>
                              entryIndex === index
                                ? { ...entry, id: undefined, inventory_item_id: event.target.value }
                                : entry,
                            ),
                          )
                        }
                      >
                        {inventoryItems
                          .filter(
                            (candidate) =>
                              candidate.item_type === "raw_material" ||
                              candidate.id === row.inventory_item_id,
                          )
                          .map((candidate) => (
                            <MenuItem key={candidate.id} value={candidate.id}>
                              {candidate.name}
                            </MenuItem>
                          ))}
                      </Select>
                    </FormControl>
                    <TextField
                      size="small"
                      label={`Jumlah${unit?.symbol ? ` (${unit.symbol})` : ""}`}
                      type="number"
                      value={row.quantity}
                      onChange={(event) =>
                        setIngredients((current) =>
                          current.map((entry, entryIndex) =>
                            entryIndex === index
                              ? { ...entry, quantity: event.target.value }
                              : entry,
                          ),
                        )
                      }
                      slotProps={{ htmlInput: { min: 0.0001, step: 0.0001 } }}
                      sx={{ minWidth: { sm: 160 } }}
                    />
                    <IconButton
                      aria-label="Hapus bahan resep"
                      color="error"
                      onClick={() =>
                        setIngredients((current) =>
                          current.filter((_, entryIndex) => entryIndex !== index),
                        )
                      }
                    >
                      <DeleteOutlineRounded />
                    </IconButton>
                  </Stack>
                );
              })}
            </Stack>
          )}
        </CardContent>
      </Card>

      <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 850 }}>
            Resep tambahan per varian
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Isi bahan tambahan untuk satu porsi varian. Resep utama tetap
            digunakan bersama dan stoknya akan ditambahkan dengan kebutuhan di sini.
          </Typography>

          {variants.length === 0 ? (
            <Alert severity="info">
              Menu ini belum memiliki varian aktif. Tambahkan varian terlebih
              dahulu di tab Varian.
            </Alert>
          ) : (
            <Stack spacing={1.5}>
              {variants.map((variant) => {
                const rows = variantIngredients[variant.id] ?? [];
                return (
                  <Card key={variant.id} variant="outlined" sx={{ borderRadius: 2 }}>
                    <CardContent sx={{ p: 1.75, "&:last-child": { pb: 1.75 } }}>
                      <Stack
                        direction={{ xs: "column", sm: "row" }}
                        spacing={1}
                        sx={{
                          justifyContent: "space-between",
                          alignItems: { sm: "center" },
                        }}
                      >
                        <Box>
                          <Typography sx={{ fontWeight: 800 }}>{variant.name}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            Jumlah bahan per porsi varian ini
                          </Typography>
                        </Box>
                        <Button
                          size="small"
                          startIcon={<AddRounded />}
                          onClick={() => addVariantIngredient(variant.id)}
                        >
                          Tambah bahan
                        </Button>
                      </Stack>

                      {rows.length === 0 ? (
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                          Belum ada bahan tambahan untuk varian ini.
                        </Typography>
                      ) : (
                        <Stack spacing={1.25} sx={{ mt: 1.5 }}>
                          {rows.map((row, index) => {
                            const item = itemsById.get(row.inventory_item_id);
                            const unit = item
                              ? unitsById.get(item.stock_unit_id)
                              : null;
                            return (
                              <Stack
                                key={row.id ?? `${variant.id}-ingredient-${index}`}
                                direction={{ xs: "column", sm: "row" }}
                                spacing={1}
                                sx={{ alignItems: { sm: "center" } }}
                              >
                                <FormControl size="small" fullWidth>
                                  <InputLabel id={`variant-recipe-${variant.id}-${index}`}>
                                    Bahan inventory
                                  </InputLabel>
                                  <Select
                                    labelId={`variant-recipe-${variant.id}-${index}`}
                                    label="Bahan inventory"
                                    value={row.inventory_item_id}
                                    onChange={(event) =>
                                      setVariantIngredients((current) => ({
                                        ...current,
                                        [variant.id]: rows.map((entry, entryIndex) =>
                                          entryIndex === index
                                            ? {
                                                ...entry,
                                                id: undefined,
                                                inventory_item_id: event.target.value,
                                              }
                                            : entry,
                                        ),
                                      }))
                                    }
                                  >
                                    {inventoryItems
                                      .filter(
                                        (candidate) =>
                                          candidate.item_type === "raw_material" ||
                                          candidate.id === row.inventory_item_id,
                                      )
                                      .map((candidate) => (
                                        <MenuItem key={candidate.id} value={candidate.id}>
                                          {candidate.name}
                                        </MenuItem>
                                      ))}
                                  </Select>
                                </FormControl>
                                <TextField
                                  size="small"
                                  label={`Jumlah${unit?.symbol ? ` (${unit.symbol})` : ""}`}
                                  type="number"
                                  value={row.quantity}
                                  onChange={(event) =>
                                    setVariantIngredients((current) => ({
                                      ...current,
                                      [variant.id]: rows.map((entry, entryIndex) =>
                                        entryIndex === index
                                          ? { ...entry, quantity: event.target.value }
                                          : entry,
                                      ),
                                    }))
                                  }
                                  slotProps={{ htmlInput: { min: 0.0001, step: 0.0001 } }}
                                  sx={{ minWidth: { sm: 220 } }}
                                />
                                <IconButton
                                  aria-label={`Hapus bahan tambahan ${variant.name}`}
                                  color="error"
                                  onClick={() =>
                                    setVariantIngredients((current) => ({
                                      ...current,
                                      [variant.id]: rows.filter(
                                        (_, entryIndex) => entryIndex !== index,
                                      ),
                                    }))
                                  }
                                >
                                  <DeleteOutlineRounded />
                                </IconButton>
                              </Stack>
                            );
                          })}
                        </Stack>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          )}
        </CardContent>
      </Card>

      <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
        <CardContent>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}
          >
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 850 }}>
                Kemasan takeaway
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Atur jumlah kemasan per porsi dan harga yang dibebankan ke pelanggan.
              </Typography>
            </Box>
            <Button startIcon={<AddRounded />} onClick={addPackaging}>
              Tambah kemasan
            </Button>
          </Stack>

          {packaging.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>
              Belum ada kemasan takeaway untuk menu ini.
            </Typography>
          ) : (
            <Stack spacing={1.25} sx={{ mt: 2 }}>
              {packaging.map((row, index) => {
                const item = itemsById.get(row.inventory_item_id);
                const unit = item ? unitsById.get(item.stock_unit_id) : null;
                return (
                  <Stack
                    key={row.id ?? `packaging-${index}`}
                    direction={{ xs: "column", sm: "row" }}
                    spacing={1}
                    sx={{ alignItems: { sm: "center" } }}
                  >
                    <FormControl size="small" fullWidth>
                      <InputLabel id={`packaging-item-${index}`}>Kemasan inventory</InputLabel>
                      <Select
                        labelId={`packaging-item-${index}`}
                        label="Kemasan inventory"
                        value={row.inventory_item_id}
                        onChange={(event) =>
                          setPackaging((current) =>
                            current.map((entry, entryIndex) =>
                              entryIndex === index
                                ? { ...entry, id: undefined, inventory_item_id: event.target.value }
                                : entry,
                            ),
                          )
                        }
                      >
                        {inventoryItems
                          .filter(
                            (candidate) =>
                              candidate.item_type === "packaging" ||
                              candidate.id === row.inventory_item_id,
                          )
                          .map((candidate) => (
                            <MenuItem key={candidate.id} value={candidate.id}>
                              {candidate.name}
                            </MenuItem>
                          ))}
                      </Select>
                    </FormControl>
                    <TextField
                      size="small"
                      label={`Jumlah${unit?.symbol ? ` (${unit.symbol})` : ""}`}
                      type="number"
                      value={row.quantity}
                      onChange={(event) =>
                        setPackaging((current) =>
                          current.map((entry, entryIndex) =>
                            entryIndex === index
                              ? { ...entry, quantity: event.target.value }
                              : entry,
                          ),
                        )
                      }
                      slotProps={{ htmlInput: { min: 0.0001, step: 0.0001 } }}
                      sx={{ minWidth: { sm: 145 } }}
                    />
                    <CurrencyTextField
                      size="small"
                      label="Harga per unit (Rp)"
                      value={row.unit_price}
                      onValueChange={(unit_price) => setPackaging((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, unit_price } : entry))}
                      sx={{ minWidth: { sm: 175 } }}
                    />
                    <IconButton
                      aria-label="Hapus kemasan takeaway"
                      color="error"
                      onClick={() =>
                        setPackaging((current) =>
                          current.filter((_, entryIndex) => entryIndex !== index),
                        )
                      }
                    >
                      <DeleteOutlineRounded />
                    </IconButton>
                  </Stack>
                );
              })}
            </Stack>
          )}
        </CardContent>
      </Card>

    </Stack>
  );
};

export default MenuInventorySettings;
