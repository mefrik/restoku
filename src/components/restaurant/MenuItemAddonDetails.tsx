import { useEffect, useState } from "react";
import {
  Alert,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import { Close } from "@mui/icons-material";
import { supabase } from "../../lib/supabase";

interface MenuItemAddonDetailsProps {
  open: boolean;
  onClose: () => void;
  restaurantId: string;
  product: {
    id: string;
    name: string;
    category_id?: string | null;
  } | null;
}

interface AddonGroup {
  id: string;
  name: string;
  description: string | null;
  min_selections: number;
  max_selections: number | null;
  is_active: boolean;
}

interface AddonOption {
  id: string;
  addon_group_id: string;
  name: string;
  description: string | null;
  price_delta: number;
  is_active: boolean;
}

const MenuItemAddonDetails = ({
  open,
  onClose,
  restaurantId,
  product,
}: MenuItemAddonDetailsProps) => {
  const [groups, setGroups] = useState<AddonGroup[]>([]);
  const [options, setOptions] = useState<AddonOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!open || !product) return;

    const fetchDetails = async () => {
      setLoading(true);
      setErrorMessage("");
      setGroups([]);
      setOptions([]);

      const { data: relations, error: relationError } = await supabase
        .from("menu_item_addon_groups")
        .select("addon_group_id")
        .eq("restaurant_id", restaurantId)
        .eq("menu_item_id", product.id);

      if (relationError) {
        setErrorMessage(relationError.message);
        setLoading(false);
        return;
      }

      const groupIds = (relations ?? []).map(
        (relation) => relation.addon_group_id,
      );

      if (groupIds.length === 0) {
        setLoading(false);
        return;
      }

      let groupsQuery = supabase.from("menu_addon_groups").select("id, name, description, min_selections, max_selections, is_active, category_id").eq("restaurant_id", restaurantId).in("id", groupIds);
      groupsQuery = product.category_id ? groupsQuery.or(`category_id.is.null,category_id.eq.${product.category_id}`) : groupsQuery.is("category_id", null);
      const groupsResult = await groupsQuery.order("sort_order", { ascending: true });

      if (groupsResult.error) {
        setErrorMessage(groupsResult.error.message);
        setLoading(false);
        return;
      }

      const availableGroupIds = (groupsResult.data ?? []).map((group) => group.id);
      const optionsResult = availableGroupIds.length
        ? await supabase
            .from("menu_addons")
            .select("id, addon_group_id, name, description, price_delta, is_active")
            .eq("restaurant_id", restaurantId)
            .in("addon_group_id", availableGroupIds)
            .order("sort_order", { ascending: true })
        : { data: [], error: null };

      if (optionsResult.error) {
        setErrorMessage(optionsResult.error.message);
        setLoading(false);
        return;
      }

      setGroups(groupsResult.data ?? []);
      setOptions(optionsResult.data ?? []);
      setLoading(false);
    };

    fetchDetails();
  }, [open, product, restaurantId]);

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(price);

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pr: 6 }}>
        Detail Add-on Produk
        {product && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Produk: {product.name}
          </Typography>
        )}
        <IconButton
          onClick={onClose}
          sx={{ position: "absolute", right: 12, top: 12 }}
          aria-label="Tutup"
        >
          <Close />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        {loading ? (
          <Stack sx={{ py: 5, alignItems: "center" }}>
            <CircularProgress />
          </Stack>
        ) : errorMessage ? (
          <Alert severity="error">{errorMessage}</Alert>
        ) : groups.length === 0 ? (
          <Alert severity="info">
            Produk ini belum memiliki kelompok Add-on.
          </Alert>
        ) : (
          <Stack spacing={2}>
            {groups.map((group, index) => {
              const groupOptions = options.filter(
                (option) => option.addon_group_id === group.id,
              );

              return (
                <Stack key={group.id} spacing={1}>
                  {index > 0 && <Divider />}

                  <Stack
                    sx={{
                      alignItems: "center",
                      justifyContent: "space-between",
                      direction: "row",
                    }}
                  >
                    <Typography sx={{ fontWeight: 700 }}>
                      {group.name}
                    </Typography>

                    <Chip
                      size="small"
                      label={group.is_active ? "Aktif" : "Nonaktif"}
                      color={group.is_active ? "success" : "default"}
                    />
                  </Stack>

                  {group.description && (
                    <Typography variant="body2" color="text.secondary">
                      {group.description}
                    </Typography>
                  )}

                  <Typography variant="caption" color="text.secondary">
                    Minimal {group.min_selections} pilihan Â· Maksimal{" "}
                    {group.max_selections === null
                      ? "tidak dibatasi"
                      : group.max_selections}
                  </Typography>

                  {groupOptions.length === 0 ? (
                    <Typography variant="body2" color="text.secondary">
                      Belum ada pilihan Add-on.
                    </Typography>
                  ) : (
                    <Stack spacing={1}>
                      {groupOptions.map((option) => (
                        <Stack
                          key={option.id}
                          direction="row"
                          spacing={2}
                          sx={{
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <Stack spacing={0.25}>
                            <Typography
                              variant="body2"
                              sx={{ fontWeight: 500 }}
                            >
                              {option.name}
                            </Typography>

                            {option.description && (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                              >
                                {option.description}
                              </Typography>
                            )}
                          </Stack>

                          <Stack spacing={0.5} sx={{ alignItems: "flex-end" }}>
                            <Typography
                              variant="body2"
                              sx={{ fontWeight: 600 }}
                            >
                              {option.price_delta > 0
                                ? `+${formatPrice(option.price_delta)}`
                                : formatPrice(option.price_delta)}
                            </Typography>

                            {!option.is_active && (
                              <Chip
                                size="small"
                                label="Nonaktif"
                                color="default"
                              />
                            )}
                          </Stack>
                        </Stack>
                      ))}
                    </Stack>
                  )}
                </Stack>
              );
            })}
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default MenuItemAddonDetails;

