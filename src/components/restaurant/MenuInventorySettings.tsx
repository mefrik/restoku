import { useCallback, useEffect, useMemo, useState, type MutableRefObject } from "react";
import {
  AddRounded,
  AssessmentOutlined,
  CheckCircleRounded,
  DeleteOutlineRounded,
  Inventory2Outlined,
  RadioButtonUncheckedRounded,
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
import FeedbackSnackbar from "../common/FeedbackSnackbar";

type InventoryItem = {
  id: string;
  name: string;
  item_type: string;
  stock_unit_id: string;
};
type InventoryUnit = { id: string; name: string; symbol: string };
type AddonHppOption = {
  id: string;
  name: string;
  group_name: string;
  ingredients: Array<{ inventory_item_id: string; quantity: string }>;
};
type HppEstimate = { value: number | null; message: string };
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
  is_default?: boolean;
  is_optional?: boolean;
};

const formatHppCurrency = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);

const MenuInventorySettings = ({
  restaurantId,
  menuItemId,
  saveHandlerRef,
  draftMode = false,
  draftVariants = [],
  section = "recipe",
  categoryId = null,
  categoryName = "",
  draftPackagingSelectionIds = null,
  onPackagingSelectionChange,
}: {
  restaurantId: string;
  menuItemId: string;
  saveHandlerRef?: MutableRefObject<((context?: InventorySaveContext) => Promise<boolean>) | null>;
  draftMode?: boolean;
  draftVariants?: MenuVariant[];
  section?: "recipe" | "packaging" | "hpp";
  categoryId?: string | null;
  categoryName?: string;
  draftPackagingSelectionIds?: string[] | null;
  onPackagingSelectionChange?: (selection: string[] | null) => void;
}) => {
  const { user } = useAuth();
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [units, setUnits] = useState<InventoryUnit[]>([]);
  const [variants, setVariants] = useState<MenuVariant[]>([]);
  const [averageCostByItem, setAverageCostByItem] = useState<Record<string, number>>({});
  const [addonHppOptions, setAddonHppOptions] = useState<AddonHppOption[]>([]);
  const [hppLoadError, setHppLoadError] = useState("");
  const [recipeId, setRecipeId] = useState<string | null>(null);
  const [ingredients, setIngredients] = useState<IngredientDraft[]>([]);
  const [variantIngredients, setVariantIngredients] = useState<
    Record<string, IngredientDraft[]>
  >({});
  const [packaging, setPackaging] = useState<PackagingDraft[]>([]);
  const [packagingSelectionIds, setPackagingSelectionIds] = useState<string[] | null>(null);
  const [originalIngredientIds, setOriginalIngredientIds] = useState<string[]>(
    [],
  );
  const [originalVariantIngredientIds, setOriginalVariantIngredientIds] =
    useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{
    message: string;
    severity: "success" | "error";
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    setHppLoadError("");
    const itemAndUnitResults = await Promise.all([
        supabase
          .from("inventory_items")
          .select("id, name, item_type, stock_unit_id")
          .eq("restaurant_id", restaurantId)
          .eq("is_active", true)
          .eq("is_stock_tracked", true)
          .in("item_type", ["stock", "packaging"])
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
      const balancesResult = await supabase.from("inventory_stock_balances").select("inventory_item_id, average_unit_cost").eq("restaurant_id", restaurantId);
      if (balancesResult.error) {
        setAverageCostByItem({});
        setHppLoadError("Modal rata-rata stok gagal dimuat. Estimasi HPP belum tersedia.");
      } else {
        setAverageCostByItem(Object.fromEntries((balancesResult.data ?? []).map((balance) => [balance.inventory_item_id, Number(balance.average_unit_cost)])));
      }
      if (categoryId) {
        const { data, error } = await supabase.from("menu_category_packaging_components").select("id, inventory_item_id, quantity, unit_price, is_default, is_optional").eq("restaurant_id", restaurantId).eq("category_id", categoryId).eq("service_type", "takeaway").order("sort_order");
        if (error) setNotice({ message: error.message, severity: "error" });
        else setPackaging((data ?? []).map((row) => ({ id: row.id, inventory_item_id: row.inventory_item_id, quantity: String(row.quantity), unit_price: String(row.unit_price), is_default: row.is_default, is_optional: row.is_optional })));
      } else setPackaging([]);
      setPackagingSelectionIds(draftPackagingSelectionIds);
      setVariants(draftVariants.filter((variant) => variant.is_active));
      setLoading(false);
      return;
    }
    const balancesResult = await supabase
      .from("inventory_stock_balances")
      .select("inventory_item_id, average_unit_cost")
      .eq("restaurant_id", restaurantId);
    if (balancesResult.error) {
      setAverageCostByItem({});
      setHppLoadError("Modal rata-rata stok gagal dimuat. Estimasi HPP belum tersedia.");
    } else {
      setAverageCostByItem(
        Object.fromEntries(
          (balancesResult.data ?? []).map((balance) => [
            balance.inventory_item_id,
            Number(balance.average_unit_cost),
          ]),
        ),
      );
    }
    const [recipeResult, packagingResult, variantsResult, addonGroupsLinkResult, menuPackagingResult] = await Promise.all([
        supabase
          .from("menu_item_recipes")
          .select("id")
          .eq("restaurant_id", restaurantId)
          .eq("menu_item_id", menuItemId)
          .eq("is_default", true)
          .eq("is_active", true)
          .maybeSingle(),
        categoryId ? supabase
          .from("menu_category_packaging_components")
          .select("id, inventory_item_id, quantity, unit_price, is_default, is_optional")
          .eq("restaurant_id", restaurantId)
          .eq("category_id", categoryId)
          .eq("service_type", "takeaway")
          .order("sort_order") : Promise.resolve({ data: [], error: null }),
        supabase
          .from("menu_variants")
          .select("id, name, is_active")
          .eq("restaurant_id", restaurantId)
          .eq("menu_item_id", menuItemId)
          .eq("is_active", true)
          .order("sort_order"),
        supabase
          .from("menu_item_addon_groups")
          .select("addon_group_id")
          .eq("restaurant_id", restaurantId)
          .eq("menu_item_id", menuItemId),
        (supabase as any).from("menu_items").select("packaging_selection_ids").eq("restaurant_id", restaurantId).eq("id", menuItemId).maybeSingle(),
      ]);

    const firstError = recipeResult.error ??
      packagingResult.error ??
      variantsResult.error ??
      menuPackagingResult.error;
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

    const addonGroupIds = (addonGroupsLinkResult.data ?? []).map((row) => row.addon_group_id);
    let addonGroups: Array<{ id: string; name: string }> = [];
    let addons: Array<{ id: string; name: string; addon_group_id: string }> = [];
    let addonDataFailed = Boolean(addonGroupsLinkResult.error);
    if (!addonDataFailed && addonGroupIds.length) {
      const [addonGroupsResult, addonsResult] = await Promise.all([
        supabase
          .from("menu_addon_groups")
          .select("id, name")
          .eq("restaurant_id", restaurantId)
          .in("id", addonGroupIds),
        supabase
          .from("menu_addons")
          .select("id, name, addon_group_id")
          .eq("restaurant_id", restaurantId)
          .eq("is_active", true)
          .in("addon_group_id", addonGroupIds)
          .order("sort_order"),
      ]);
      addonDataFailed = Boolean(addonGroupsResult.error || addonsResult.error);
      if (!addonDataFailed) {
        addonGroups = addonGroupsResult.data ?? [];
        addons = addonsResult.data ?? [];
      }
    }
    if (addonDataFailed) {
      setHppLoadError("Data add-on belum dapat dimuat untuk estimasi HPP.");
      setAddonHppOptions([]);
    } else {
      const addonIds = addons.map((addon) => addon.id);
      const addonComponentsResult = addonIds.length
        ? await supabase
            .from("menu_addon_recipe_components")
            .select("menu_addon_id, inventory_item_id, quantity")
            .eq("restaurant_id", restaurantId)
            .in("menu_addon_id", addonIds)
        : { data: [], error: null };
      if (addonComponentsResult.error) {
        setHppLoadError("Komposisi add-on belum dapat dimuat untuk estimasi HPP.");
        setAddonHppOptions([]);
      } else {
        const addonGroupNameById = new Map(
          addonGroups.map((group) => [group.id, group.name]),
        );
        setAddonHppOptions(
          addons.map((addon) => ({
            id: addon.id,
            name: addon.name,
            group_name: addonGroupNameById.get(addon.addon_group_id) ?? "Add-on",
            ingredients: (addonComponentsResult.data ?? [])
              .filter((component) => component.menu_addon_id === addon.id)
              .map((component) => ({
                inventory_item_id: component.inventory_item_id,
                quantity: String(component.quantity),
              })),
          })),
        );
      }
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
      is_default: row.is_default,
      is_optional: row.is_optional,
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
    const nextPackagingSelectionIds = menuPackagingResult.data?.packaging_selection_ids ?? null;
    setPackagingSelectionIds(nextPackagingSelectionIds);
    onPackagingSelectionChange?.(nextPackagingSelectionIds);
    setOriginalIngredientIds(nextIngredients.flatMap((row) => row.id ?? []));
    setOriginalVariantIngredientIds(
      Object.fromEntries(
        Object.entries(nextVariantIngredients).map(([variantId, rows]) => [
          variantId,
          rows.flatMap((row) => row.id ?? []),
        ]),
      ),
    );
    setLoading(false);
  }, [categoryId, draftMode, draftPackagingSelectionIds, menuItemId, onPackagingSelectionChange, restaurantId]);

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
  const effectivePackagingSelectionIds = useMemo(
    () => packagingSelectionIds ?? packaging.filter((row) => row.is_default !== false && row.is_optional !== true).map((row) => row.id).filter((id): id is string => Boolean(id)),
    [packaging, packagingSelectionIds],
  );
  const selectedPackaging = useMemo(
    () => packaging.filter((row) => row.id && effectivePackagingSelectionIds.includes(row.id)),
    [effectivePackagingSelectionIds, packaging],
  );
  const togglePackaging = (componentId: string) => {
    const current = packagingSelectionIds ?? effectivePackagingSelectionIds;
    const next = current.includes(componentId) ? current.filter((id) => id !== componentId) : [...current, componentId];
    setPackagingSelectionIds(next);
    onPackagingSelectionChange?.(next);
  };

  const save = async (context: InventorySaveContext = { menuItemId }): Promise<boolean> => {
    if (!user) return false;
    setNotice(null);
    const targetMenuItemId = context.menuItemId;

    const cleanIngredients = ingredients.filter(
      (row) => row.inventory_item_id && Number(row.quantity) > 0,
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
    const duplicatePackaging = false;
    const duplicateVariantIngredient = variants.some((variant) => {
      const rows = cleanVariantIngredients[variant.id];
      return (
        new Set(rows.map((row) => row.inventory_item_id)).size !== rows.length
      );
    });
    if (duplicateIngredient || duplicatePackaging || duplicateVariantIngredient) {
      setNotice({
        message: "Setiap stok hanya boleh ditambahkan satu kali pada daftar yang sama, termasuk resep varian.",
        severity: "error",
      });
      return false;
    }
    if (
      cleanIngredients.length !== ingredients.length ||
      variants.some(
        (variant) =>
          cleanVariantIngredients[variant.id].length !==
          (variantIngredients[variant.id] ?? []).length,
      )
    ) {
      setNotice({
        message: "Pilih stok, isi jumlah lebih dari nol, dan isi harga kemasan yang valid.",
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

    const { error: packagingSelectionError } = await (supabase as any)
      .from("menu_items")
      .update({ packaging_selection_ids: packagingSelectionIds })
      .eq("restaurant_id", restaurantId)
      .eq("id", targetMenuItemId);
    if (packagingSelectionError) {
      setNotice({ message: packagingSelectionError.message, severity: "error" });
      return false;
    }

    await load();
    setNotice({
      message: "Resep, pilihan kemasan, dan resep varian berhasil disimpan.",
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

  const estimateHpp = (
    rows: Array<{ inventory_item_id: string; quantity: string }>,
    emptyMessage = "Komposisi belum diatur.",
  ): HppEstimate => {
    if (!rows.length) return { value: null, message: emptyMessage };
    if (rows.some((row) => !row.inventory_item_id || !Number.isFinite(Number(row.quantity)) || Number(row.quantity) <= 0)) {
      return { value: null, message: "Lengkapi stok dan jumlah komponennya." };
    }
    const missingCosts = [...new Set(rows
      .filter((row) => !Number.isFinite(averageCostByItem[row.inventory_item_id]) || (averageCostByItem[row.inventory_item_id] ?? 0) <= 0)
      .map((row) => itemsById.get(row.inventory_item_id)?.name ?? "Stok"))];
    if (missingCosts.length) {
      return { value: null, message: `Modal belum tercatat: ${missingCosts.join(", ")}.` };
    }
    return {
      value: rows.reduce((total, row) => total + Number(row.quantity) * averageCostByItem[row.inventory_item_id], 0),
      message: "Modal rata-rata stok saat ini",
    };
  };

  const baseHpp = estimateHpp(ingredients, "Resep utama belum diatur.");
  const packagingHpp = estimateHpp(selectedPackaging, selectedPackaging.length ? "" : "Belum ada kemasan yang dipilih untuk menu ini.");
  const combineHpp = (recipe: HppEstimate, packagingCost: HppEstimate): HppEstimate => {
    if (recipe.value === null) return recipe;
    if (packagingCost.value === null) return packagingCost;
    return { value: recipe.value + packagingCost.value, message: "Termasuk resep dan kemasan per porsi" };
  };
  const takeawayHpp = combineHpp(baseHpp, packagingHpp);
  const estimateVariantHpp = (variant: MenuVariant): HppEstimate => {
    if (baseHpp.value === null) return baseHpp;
    const additions = variantIngredients[variant.id] ?? [];
    if (additions.some((row) => !row.inventory_item_id || !Number.isFinite(Number(row.quantity)) || Number(row.quantity) === 0)) {
      return { value: null, message: "Lengkapi stok dan jumlah tambahan varian." };
    }
    const quantities = new Map<string, number>();
    ingredients.forEach((row) => quantities.set(row.inventory_item_id, (quantities.get(row.inventory_item_id) ?? 0) + Number(row.quantity)));
    additions.forEach((row) => quantities.set(row.inventory_item_id, (quantities.get(row.inventory_item_id) ?? 0) + Number(row.quantity)));
    if ([...quantities.values()].some((quantity) => quantity < 0)) {
      return { value: null, message: "Periksa jumlah resep tambahan varian." };
    }
    return estimateHpp([...quantities.entries()].filter(([, quantity]) => quantity > 0).map(([inventory_item_id, quantity]) => ({ inventory_item_id, quantity: String(quantity) })), "Resep utama belum diatur.");
  };

  if (loading)
    return (
      <Box sx={{ py: 7, display: "grid", placeItems: "center" }}>
        <CircularProgress />
      </Box>
    );

  return (
    <Stack spacing={2} sx={{ gridColumn: "1 / -1", minWidth: 0, pb: 1 }}>
      <FeedbackSnackbar open={Boolean(notice)} severity={notice?.severity} message={notice?.message} onClose={() => setNotice(null)} />
      <Alert severity="info" icon={<Inventory2Outlined />}>
        Jumlah stok dihitung per porsi menu dan memakai satuan stok inventory.
        Stok berkurang saat pesanan dikonfirmasi. Kemasan ditagihkan hanya untuk
        order takeaway.
      </Alert>

      {section === "hpp" && (
        <Card variant="outlined" sx={{ borderRadius: 2.5, borderColor: "#ead9c6", background: "linear-gradient(135deg, #fffaf4 0%, #fff 72%)" }}>
          <CardContent>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 0.5 }}>
              <AssessmentOutlined sx={{ color: "#a64b0b" }} />
              <Typography variant="h6" sx={{ fontWeight: 850 }}>Estimasi HPP</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Estimasi biaya per porsi berdasarkan modal rata-rata stok. Add-on dihitung terpisah karena bersifat pilihan.
            </Typography>
            {hppLoadError && <Alert severity="warning" sx={{ mb: 1.5 }}>{hppLoadError}</Alert>}
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1.25 }}>
              {[
                { title: "Dine-in · Reguler", estimate: baseHpp },
                { title: "Takeaway · Reguler", estimate: takeawayHpp },
              ].map(({ title, estimate }) => (
                <Box key={title} sx={{ p: 1.6, borderRadius: 2, border: "1px solid #eee7df", bgcolor: "rgba(255,255,255,.8)" }}>
                  <Typography variant="body2" color="text.secondary">{title}</Typography>
                  <Typography variant="h5" sx={{ mt: 0.35, fontWeight: 900, color: estimate.value === null ? "text.secondary" : "#8f410d" }}>
                    {estimate.value === null ? "—" : formatHppCurrency(estimate.value)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">{estimate.message}</Typography>
                </Box>
              ))}
            </Box>

            {variants.length > 0 && (
              <Box sx={{ mt: 2 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 0.75 }}>HPP varian</Typography>
                <Stack spacing={0.75}>
                  {variants.map((variant) => {
                    const dineIn = estimateVariantHpp(variant);
                    const takeaway = combineHpp(dineIn, packagingHpp);
                    return (
                      <Stack key={variant.id} direction={{ xs: "column", sm: "row" }} spacing={0.5} sx={{ justifyContent: "space-between", borderBottom: "1px solid #f0e9e1", pb: 0.75 }}>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>{variant.name}</Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ textAlign: { sm: "right" } }}>
                          Dine-in {dineIn.value === null ? `— (${dineIn.message})` : formatHppCurrency(dineIn.value)}
                          {" · "}Takeaway {takeaway.value === null ? `— (${takeaway.message})` : formatHppCurrency(takeaway.value)}
                        </Typography>
                      </Stack>
                    );
                  })}
                </Stack>
              </Box>
            )}

            {addonHppOptions.length > 0 && (
              <Box sx={{ mt: 2 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 0.75 }}>Tambahan HPP add-on</Typography>
                <Stack spacing={0.75}>
                  {addonHppOptions.map((addon) => {
                    const estimate = estimateHpp(addon.ingredients, "Komposisi stok add-on belum diatur.");
                    return (
                      <Stack key={addon.id} direction="row" spacing={1} sx={{ justifyContent: "space-between", borderBottom: "1px solid #f0e9e1", pb: 0.75 }}>
                        <Box>
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>{addon.name}</Typography>
                          <Typography variant="caption" color="text.secondary">{addon.group_name}</Typography>
                        </Box>
                        <Typography variant="body2" sx={{ fontWeight: 750, textAlign: "right" }}>
                          {estimate.value === null ? `— (${estimate.message})` : formatHppCurrency(estimate.value)}
                        </Typography>
                      </Stack>
                    );
                  })}
                </Stack>
              </Box>
            )}
          </CardContent>
        </Card>
      )}

      {section === "recipe" && <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
        <CardContent>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}
          >
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 850 }}>
                Komponen resep
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Stok yang dipakai untuk membuat satu porsi menu.
              </Typography>
            </Box>
            <Button startIcon={<AddRounded />} onClick={addIngredient}>
              Tambah stok
            </Button>
          </Stack>

          {ingredients.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>
              Belum ada komponen resep. Tambahkan stok agar penjualan menu dapat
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
                      <InputLabel id={`recipe-item-${index}`}>Stok</InputLabel>
                      <Select
                        labelId={`recipe-item-${index}`}
                        label="Stok"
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
                              candidate.item_type === "stock" ||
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
                      aria-label="Hapus komponen resep"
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
      </Card>}

      {section === "recipe" && <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 850 }}>
            Resep tambahan per varian
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Isi komponen stok tambahan untuk satu porsi varian. Resep utama tetap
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
                            Jumlah stok per porsi varian ini
                          </Typography>
                        </Box>
                        <Button
                          size="small"
                          startIcon={<AddRounded />}
                          onClick={() => addVariantIngredient(variant.id)}
                        >
                          Tambah stok
                        </Button>
                      </Stack>

                      {rows.length === 0 ? (
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                          Belum ada komponen stok tambahan untuk varian ini.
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
                                    Stok
                                  </InputLabel>
                                  <Select
                                    labelId={`variant-recipe-${variant.id}-${index}`}
                                    label="Stok"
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
                                          candidate.item_type === "stock" ||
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
                                  aria-label={`Hapus komponen stok tambahan ${variant.name}`}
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
      </Card>}

      {section === "packaging" && <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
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
                {categoryName ? `Pilih kemasan takeaway yang digunakan oleh produk kategori ${categoryName}.` : "Pilih kemasan takeaway yang digunakan oleh produk ini."} Daftar dan biayanya dikelola di submenu Kemasan.
              </Typography>
            </Box>
          </Stack>

          {packaging.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>
              Belum ada kemasan takeaway untuk kategori ini. Atur kemasan di submenu Kemasan.
            </Typography>
          ) : (
            <Stack spacing={1} sx={{ mt: 2 }}>
              {packaging.map((row, index) => {
                const item = itemsById.get(row.inventory_item_id);
                const unit = item ? unitsById.get(item.stock_unit_id) : null;
                const selected = Boolean(row.id && effectivePackagingSelectionIds.includes(row.id));
                return (
                  <Button key={row.id ?? `packaging-${index}`} fullWidth variant="outlined" onClick={() => row.id && togglePackaging(row.id)} sx={{ minHeight: 62, px: 1.5, borderRadius: 2.25, justifyContent: "space-between", textAlign: "left", borderColor: selected ? "#b45309" : "#e8e1d9", bgcolor: selected ? "#fff7ed" : "#fff", color: "#302922", boxShadow: "none", "&:hover": { bgcolor: selected ? "#fff1df" : "#faf8f5", borderColor: selected ? "#b45309" : "#d7cbbc", boxShadow: "none" } }}>
                    <Stack direction="row" spacing={1.15} sx={{ alignItems: "center", minWidth: 0 }}>
                      {selected ? <CheckCircleRounded sx={{ color: "#b45309", flexShrink: 0 }} /> : <RadioButtonUncheckedRounded sx={{ color: "#b7ada2", flexShrink: 0 }} />}
                      <Box sx={{ minWidth: 0 }}><Typography sx={{ fontWeight: 750 }} noWrap>{item?.name ?? "Kemasan"}</Typography><Typography variant="caption" color="text.secondary">{row.quantity} {unit?.symbol ?? "unit"} per porsi</Typography></Box>
                    </Stack>
                    <Typography variant="body2" sx={{ fontWeight: 800, flexShrink: 0, color: "#a64b0b" }}>{formatHppCurrency(Number(row.quantity) * Number(row.unit_price))}/porsi</Typography>
                  </Button>
                );
              })}
            </Stack>
          )}
        </CardContent>
      </Card>}

    </Stack>
  );
};

export default MenuInventorySettings;
