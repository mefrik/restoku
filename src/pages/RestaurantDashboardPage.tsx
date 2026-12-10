import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
} from "@mui/material";
import { supabase } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import { getAllowedRestaurantSections } from "../lib/restaurantAccess";
import RestaurantLayout from "../components/restaurant/RestaurantLayout";
import RestaurantModulePlaceholder from "../components/restaurant/RestaurantModulePlaceholder";
import { getOfflineCatalog, isOfflineNetworkError, saveOfflineCatalog } from "../lib/offlineOrders";
import MenuCategories from "../components/restaurant/MenuCategories";
import MenuItems from "../components/restaurant/MenuItems";
import MenuAddons from "../components/restaurant/MenuAddons";
import MenuPackaging from "../components/restaurant/MenuPackaging";
import RestaurantTabs from "../components/restaurant/RestaurantTabs";

const RestaurantOverview = lazy(() => import("../components/restaurant/RestaurantOverview"));
const RestaurantOperations = lazy(() => import("../components/restaurant/RestaurantOperations"));
const RestaurantInventory = lazy(() => import("../components/restaurant/RestaurantInventory"));
const RestaurantSettings = lazy(() => import("../components/restaurant/RestaurantSettings"));
const RestaurantTables = lazy(() => import("../components/restaurant/RestaurantTables"));
const RestaurantFinance = lazy(() => import("../components/restaurant/RestaurantFinance"));
const RestaurantTeam = lazy(() => import("../components/restaurant/RestaurantTeam"));
const RestaurantKitchen = lazy(() => import("../components/restaurant/RestaurantKitchen"));

interface Restaurant {
  id: string;
  slug: string;
  name: string;
  owner_id: string;
  address: string | null;
  city: string | null;
  phone: string | null;
}

type CachedWorkspace = {
  restaurant: Restaurant;
  roleName: string;
  isOwner: boolean;
  allowedSections: string[];
  permissionCodes: string[];
  operationalMode: "modern" | "conventional";
};

interface MenuManagementProps {
  restaurantId: string;
  permissionCodes: string[];
  isOwner: boolean;
}

const MenuManagement = ({ restaurantId, permissionCodes, isOwner }: MenuManagementProps) => {
  const [tab, setTab] = useState(0);
  const canViewPackaging = isOwner || permissionCodes.includes("menu.packaging.view") || permissionCodes.includes("menu.packaging.create") || permissionCodes.includes("menu.packaging.update");
  const tabs = [{ value: 0, label: "Produk" }, { value: 2, label: "Add-on" }, ...(canViewPackaging ? [{ value: 3, label: "Kemasan" }] : []), { value: 1, label: "Kategori" }];

  return (
    <Box>
      <Box sx={{ mb: 2.5 }}><RestaurantTabs value={tab} onChange={setTab} ariaLabel="Bagian menu" tabs={tabs} /></Box>

      {tab === 0 && <MenuItems restaurantId={restaurantId} />}
      {tab === 1 && <MenuCategories restaurantId={restaurantId} />}
      {tab === 2 && <MenuAddons restaurantId={restaurantId} />}
      {tab === 3 && canViewPackaging && <MenuPackaging restaurantId={restaurantId} />}
    </Box>
  );
};

const RestaurantDashboardPage = () => {
  const { restaurantId: legacyRestaurantId, restaurantSlug, section } = useParams();
  const sectionRef = useRef(section);
  sectionRef.current = section;
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const { user } = useAuth();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [accessError, setAccessError] = useState("");
  const [allowedSections, setAllowedSections] = useState<string[]>([]);
  const [permissionCodes, setPermissionCodes] = useState<string[]>([]);
  const [isRestaurantOwner, setIsRestaurantOwner] = useState(false);
  const [isSuspended, setIsSuspended] = useState(false);
  const [roleName, setRoleName] = useState("Memuat izin…");
  const [operationalMode, setOperationalMode] = useState<"modern" | "conventional">("modern");

  useEffect(() => {
    let active = true;

    const fetchRestaurant = async () => {
      const restaurantIdentifier = restaurantSlug ?? legacyRestaurantId;
      if (!restaurantIdentifier) {
        setErrorMessage("ID restoran tidak ditemukan.");
        setLoading(false);
        return;
      }
      setLoading(true);
      setAccessError("");
      setAllowedSections([]);
      setPermissionCodes([]);
      setIsRestaurantOwner(false);
      setIsSuspended(false);
      setOperationalMode("modern");

      const restoreWorkspace = async () => {
        if (!user?.id) return false;
        const cached = await getOfflineCatalog<CachedWorkspace>(user.id, `workspace:${restaurantIdentifier}`).catch(() => null);
        if (!cached) return false;
        setRestaurant(cached.data.restaurant);
        setRoleName(cached.data.roleName);
        setIsRestaurantOwner(cached.data.isOwner);
        setAllowedSections(cached.data.allowedSections);
        setPermissionCodes(cached.data.permissionCodes);
        setOperationalMode(cached.data.operationalMode);
        setErrorMessage("");
        setAccessError("");
        return true;
      };

      if (!navigator.onLine && await restoreWorkspace()) {
        if (active) setLoading(false);
        return;
      }

      const restaurantQuery = supabase
        .from("restaurants")
        .select("id, slug, name, owner_id, address, city, phone");
      const { data, error } = restaurantSlug
        ? await restaurantQuery.eq("slug", restaurantSlug).eq("is_active", true).maybeSingle()
        : await restaurantQuery.eq("id", restaurantIdentifier).eq("is_active", true).maybeSingle();

      if (!active) return;

      if (error || !data) {
        if (isOfflineNetworkError(error) && await restoreWorkspace()) {
          if (active) setLoading(false);
          return;
        }
        if (user?.id && legacyRestaurantId) {
          const { data: membership } = await supabase
            .from("restaurant_members")
            .select("access_status")
            .eq("restaurant_id", legacyRestaurantId)
            .eq("user_id", user.id)
            .maybeSingle();

          if (!active) return;
          setIsSuspended(membership?.access_status === "suspended");
        } else if (restaurantSlug) {
          setIsSuspended(true);
        }

        if (error) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage(
            "Restoran tidak ditemukan, tidak aktif, atau kamu tidak memiliki akses.",
          );
        }
      } else {
        if (!restaurantSlug && data.slug) {
          const legacySection = sectionRef.current;
          navigateRef.current(`/restaurant/${data.slug}${legacySection ? `/${legacySection}` : ""}`, { replace: true });
          return;
        }
        setRestaurant(data);
        try {
          const { data: modeResult } = await supabase.rpc("get_restaurant_operational_mode", { p_restaurant_id: data.id });
          const nextOperationalMode = modeResult === "conventional" ? "conventional" : "modern";
          if (active) setOperationalMode(nextOperationalMode);
          const isOwner = data.owner_id === user?.id;
          let permissionCodes = new Set<string>();
          let nextRoleName = isOwner ? "Pemilik" : "Anggota tim";

          if (!isOwner && user?.id) {
            const { data: membership, error: membershipError } = await supabase
              .from("restaurant_members")
              .select("id, role_id")
              .eq("restaurant_id", data.id)
              .eq("user_id", user.id)
              .eq("assignment_status", "active")
              .eq("access_status", "enabled")
              .maybeSingle();

            if (membershipError) throw membershipError;

            if (membership) {
              const [permissionResult, overrideResult, rolePermissionResult] =
                await Promise.all([
                  supabase
                    .from("permissions")
                    .select("id, code, is_owner_only"),
                  supabase
                    .from("member_permission_overrides")
                    .select("permission_id, is_allowed")
                    .eq("membership_id", membership.id),
                  membership.role_id
                    ? supabase
                        .from("role_permissions")
                        .select("permission_id")
                        .eq("role_id", membership.role_id)
                    : Promise.resolve({ data: [], error: null }),
                ]);

              const queryError =
                permissionResult.error ??
                overrideResult.error ??
                rolePermissionResult.error;
              if (queryError) throw queryError;

              const rolePermissionIds = new Set(
                (rolePermissionResult.data ?? []).map((row) => row.permission_id),
              );
              const overrides = new Map(
                (overrideResult.data ?? []).map((row) => [
                  row.permission_id,
                  row.is_allowed,
                ]),
              );

              permissionCodes = new Set(
                (permissionResult.data ?? [])
                  .filter((permission) => {
                    if (permission.is_owner_only) return false;
                    const override = overrides.get(permission.id);
                    return override ?? rolePermissionIds.has(permission.id);
                  })
                  .map((permission) => permission.code),
              );

              if (membership.role_id) {
                const { data: role, error: roleError } = await supabase
                  .from("roles")
                  .select("name")
                  .eq("id", membership.role_id)
                  .maybeSingle();
                if (!roleError && role?.name) nextRoleName = role.name;
              }
            }
          }

          if (active) {
            const codes = [...permissionCodes];
            const sections = getAllowedRestaurantSections(new Set(codes), isOwner);
            const allowed = nextOperationalMode === "conventional" ? sections.filter((item) => item !== "dapur") : sections;
            setRoleName(nextRoleName);
            setPermissionCodes(codes);
            setIsRestaurantOwner(isOwner);
            setAllowedSections(allowed);
            const cachedWorkspace: CachedWorkspace = {
              restaurant: data,
              roleName: nextRoleName,
              isOwner,
              allowedSections: allowed,
              permissionCodes: codes,
              operationalMode: nextOperationalMode,
            };
            await Promise.all([
              saveOfflineCatalog(user?.id ?? "", `workspace:${restaurantSlug ?? legacyRestaurantId}`, cachedWorkspace),
              saveOfflineCatalog(user?.id ?? "", `workspace:${data.slug}`, cachedWorkspace),
              saveOfflineCatalog(user?.id ?? "", `workspace:${data.id}`, cachedWorkspace),
            ]).catch(() => undefined);
          }
        } catch (error) {
          if (isOfflineNetworkError(error as { code?: string | null; message?: string }) && await restoreWorkspace()) {
            if (active) setLoading(false);
            return;
          }
          if (active) {
            setAllowedSections([]);
            setPermissionCodes([]);
            setIsRestaurantOwner(false);
            setRoleName("Akses tidak tersedia");
            setAccessError("Izin fitur gagal dimuat. Muat ulang halaman atau hubungi pengelola restoran.");
          }
        }
      }

      if (active) setLoading(false);
    };

    void fetchRestaurant();

    return () => {
      active = false;
    };
  }, [legacyRestaurantId, restaurantSlug, user?.id]);

  if (loading) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          alignItems: "center",
          justifyContent: "center",
          display: "flex",
        }}
      >
        <CircularProgress />
      </Box>
    );
  }

  if (errorMessage || !restaurant) {
    return (
      <Container maxWidth="md" sx={{ py: 5 }}>
        <Alert severity="error" sx={{ mb: 3 }}>
          {errorMessage || "Restoran tidak dapat dibuka."}
        </Alert>

        <Button variant="outlined" onClick={() => navigate(isSuspended ? "/" : "/restaurants")}>
          {isSuspended ? "Kembali ke Homepage" : "Kembali ke Manajemen Restoran"}
        </Button>
      </Container>
    );
  }

  const changeOperationalMode = (nextMode: "modern" | "conventional") => {
    setOperationalMode(nextMode);
    if (nextMode === "conventional") {
      setAllowedSections((current) => current.filter((item) => item !== "dapur"));
    } else {
      setAllowedSections(getAllowedRestaurantSections(new Set(permissionCodes), isRestaurantOwner));
    }
  };

  const currentSection = section ?? "";
  if (allowedSections.length > 0 && !allowedSections.includes(currentSection)) {
    const fallbackSection = allowedSections[0];
    return (
      <Navigate
        to={
          fallbackSection
            ? "/restaurant/" + restaurant.slug + "/" + fallbackSection
            : "/restaurant/" + restaurant.slug
        }
        replace
      />
    );
  }

  return (
    <RestaurantLayout
      restaurantSlug={restaurant.slug}
      roleName={roleName}
      isOwner={isRestaurantOwner}
      allowedSections={allowedSections}
    >
      <Suspense
        fallback={
          <Box sx={{ minHeight: 240, display: "grid", placeItems: "center" }}>
            <CircularProgress size={28} />
          </Box>
        }
      >
      {allowedSections.length === 0 ? (
        <Alert severity={accessError ? "error" : "info"}>
          {accessError ||
            "Belum ada fitur yang diberikan untuk akun ini. Minta pemilik atau pengelola restoran mengatur izin akses."}
        </Alert>
      ) : null}

      {!section && allowedSections.includes("") && <RestaurantOverview restaurantId={restaurant.id} canViewInventory={isRestaurantOwner || permissionCodes.some((code) => ["inventory.view", "inventory.stock.view"].includes(code))} canViewOrders={allowedSections.includes("pesanan")} canViewMenu={allowedSections.includes("menu")} canOpenCashier={allowedSections.includes("kasir")} canViewKitchen={allowedSections.includes("dapur")} operationalMode={operationalMode} />}

      {section === "kasir" && allowedSections.includes("kasir") && (
        <RestaurantOperations restaurantId={restaurant.id} mode="pos" operationalMode={operationalMode} restaurantName={restaurant.name} restaurantAddress={restaurant.address} restaurantCity={restaurant.city} restaurantPhone={restaurant.phone} />
      )}

      {section === "pesanan" && allowedSections.includes("pesanan") && (
        <RestaurantOperations restaurantId={restaurant.id} mode="orders" operationalMode={operationalMode} restaurantName={restaurant.name} restaurantAddress={restaurant.address} restaurantCity={restaurant.city} restaurantPhone={restaurant.phone} />
      )}

      {section === "dapur" && allowedSections.includes("dapur") && (
        <RestaurantKitchen restaurantId={restaurant.id} />
      )}

      {section === "menu" && allowedSections.includes("menu") && (
        <MenuManagement restaurantId={restaurant.id} permissionCodes={permissionCodes} isOwner={isRestaurantOwner} />
      )}

      {section === "inventori" && allowedSections.includes("inventori") && (
        <RestaurantInventory
          restaurantId={restaurant.id}
          permissionCodes={permissionCodes}
          isOwner={isRestaurantOwner}
        />
      )}

      {section === "karyawan" && allowedSections.includes("karyawan") && (
        <RestaurantTeam restaurantId={restaurant.id} />
      )}
      {section === "finance" && allowedSections.includes("finance") && (
        <RestaurantFinance restaurantId={restaurant.id} />
      )}

      {section === "meja" && allowedSections.includes("meja") && (
        <RestaurantTables restaurantId={restaurant.id} />
      )}

      {section === "pengaturan" && allowedSections.includes("pengaturan") && (
        <RestaurantSettings restaurantId={restaurant.id} isOwner={isRestaurantOwner} canViewSettings={isRestaurantOwner || permissionCodes.includes("settings.view")} canManageSettings={isRestaurantOwner || permissionCodes.includes("settings.update")} canManageOperationalMode={isRestaurantOwner || permissionCodes.includes("operations.mode.update")} onOperationalModeChange={changeOperationalMode} />
      )}

      {section &&
        ![
          "kasir",
          "pesanan",
          "dapur",
          "menu",
          "meja",
          "inventori",
          "karyawan",
          "pengaturan",
          "finance",
        ].includes(section) && (
          <RestaurantModulePlaceholder
            title="Halaman tidak ditemukan"
            description="Modul yang kamu cari belum tersedia."
          />
        )}
      </Suspense>
    </RestaurantLayout>
  );
};

export default RestaurantDashboardPage;






