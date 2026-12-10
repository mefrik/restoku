import { useEffect, useState, type ReactNode } from "react";
import {
  Alert, AppBar, Avatar, Box, Chip, Divider, Drawer, IconButton, List, ListItemButton,
  ListItemIcon, ListItemText, Toolbar, Tooltip, Typography, useMediaQuery, useTheme,
} from "@mui/material";
import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import MenuRoundedIcon from "@mui/icons-material/MenuRounded";
import PeopleOutlineOutlinedIcon from "@mui/icons-material/PeopleOutlineOutlined";
import PointOfSaleOutlinedIcon from "@mui/icons-material/PointOfSaleOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import RestaurantMenuOutlinedIcon from "@mui/icons-material/RestaurantMenuOutlined";
import TableRestaurantRoundedIcon from "@mui/icons-material/TableRestaurantRounded";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import KitchenOutlinedIcon from "@mui/icons-material/KitchenOutlined";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import StorefrontOutlinedIcon from "@mui/icons-material/StorefrontOutlined";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import CloudDoneOutlinedIcon from "@mui/icons-material/CloudDoneOutlined";
import CloudOffOutlinedIcon from "@mui/icons-material/CloudOffOutlined";
import CloudQueueOutlinedIcon from "@mui/icons-material/CloudQueueOutlined";
import SyncRoundedIcon from "@mui/icons-material/SyncRounded";
import FullscreenRoundedIcon from "@mui/icons-material/FullscreenRounded";
import FullscreenExitRoundedIcon from "@mui/icons-material/FullscreenExitRounded";
import { supabase } from "../../lib/supabase";
import {
  emptyOfflineSyncStatus,
  OFFLINE_SYNC_STATUS_EVENT,
  type OfflineSyncStatus,
} from "../../lib/offlineStatus";

interface RestaurantLayoutProps {
  restaurantSlug: string;
  roleName: string;
  isOwner: boolean;
  allowedSections: string[];
  children: ReactNode;
}
const drawerWidth = 284;
const primaryItems = [
  { label: "Ringkasan", path: "", icon: <DashboardOutlinedIcon /> },
  { label: "Kasir", path: "kasir", icon: <PointOfSaleOutlinedIcon /> },
  { label: "Pesanan", path: "pesanan", icon: <ReceiptLongOutlinedIcon /> },
  { label: "Dapur", path: "dapur", icon: <KitchenOutlinedIcon /> },
];
const managementItems = [
  { label: "Meja", path: "meja", icon: <TableRestaurantRoundedIcon /> },
  { label: "Menu", path: "menu", icon: <RestaurantMenuOutlinedIcon /> },
  { label: "Inventori", path: "inventori", icon: <Inventory2OutlinedIcon /> },
  { label: "Karyawan", path: "karyawan", icon: <PeopleOutlineOutlinedIcon /> },
  { label: "Finance", path: "finance", icon: <AccountBalanceWalletOutlinedIcon /> },
  { label: "Pengaturan", path: "pengaturan", icon: <SettingsOutlinedIcon /> },
];

const RestaurantLayout = ({
  restaurantSlug,
  roleName,
  isOwner,
  allowedSections,
  children,
}: RestaurantLayoutProps) => {
  const navigate = useNavigate();
  const { section } = useParams();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [isOnline, setIsOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine,
  );
  const [syncStatus, setSyncStatus] = useState<OfflineSyncStatus>(
    emptyOfflineSyncStatus,
  );
  const [logoutError,setLogoutError]=useState("");
  const { user } = useAuth();
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const updateFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", updateFullscreen);
    updateFullscreen();
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);
  useEffect(() => {
    const updateOnlineStatus = () => setIsOnline(navigator.onLine);
    const updateSyncStatus = (event: Event) => {
      setSyncStatus((event as CustomEvent<OfflineSyncStatus>).detail);
    };
    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);
    window.addEventListener(OFFLINE_SYNC_STATUS_EVENT, updateSyncStatus);
    return () => {
      window.removeEventListener("online", updateOnlineStatus);
      window.removeEventListener("offline", updateOnlineStatus);
      window.removeEventListener(OFFLINE_SYNC_STATUS_EVENT, updateSyncStatus);
    };
  }, []);
  const metadata = user?.user_metadata ?? {};
  const displayName = [metadata.full_name, metadata.name, metadata.display_name].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  ) ?? user?.email?.split("@")[0] ?? "Pengguna";
  const avatarUrl = [metadata.avatar_url, metadata.picture, metadata.photo_url].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  const dateTime = new Intl.DateTimeFormat("id-ID", {
    weekday: "short", day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).format(now);
  const syncLabel = !isOnline
    ? syncStatus.pendingCount > 0
      ? `Offline · ${syncStatus.pendingCount} antrean`
      : "Offline"
    : syncStatus.syncing
      ? `Sinkronisasi · ${syncStatus.pendingCount}`
      : syncStatus.attentionCount > 0
        ? `${syncStatus.attentionCount} perlu ditinjau`
        : syncStatus.pendingCount > 0
          ? `${syncStatus.pendingCount} menunggu sync`
          : "Terhubung";
  const syncIcon = !isOnline
    ? <CloudOffOutlinedIcon />
    : syncStatus.syncing
      ? <SyncRoundedIcon />
      : syncStatus.pendingCount > 0 || syncStatus.attentionCount > 0
        ? <CloudQueueOutlinedIcon />
        : <CloudDoneOutlinedIcon />;
  const syncTone = !isOnline
    ? { color: "#9A3412", bgcolor: "#FFF1E8", borderColor: "#F3C9B3" }
    : syncStatus.syncing
      ? { color: "#1D4ED8", bgcolor: "#EFF6FF", borderColor: "#BFDBFE" }
      : syncStatus.pendingCount > 0 || syncStatus.attentionCount > 0
        ? { color: "#92400E", bgcolor: "#FFFBEB", borderColor: "#FDE68A" }
        : { color: "#356A49", bgcolor: "#EDF5EE", borderColor: "#DCEBDD" };
  const syncTooltip = syncStatus.lastSyncedAt && isOnline && syncStatus.pendingCount === 0
    ? `Terakhir sinkron ${new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" }).format(new Date(syncStatus.lastSyncedAt))}`
    : syncStatus.attentionCount > 0
      ? "Ada transaksi yang perlu ditinjau sebelum dapat disinkronkan."
      : isOnline
        ? "Koneksi internet aktif."
        : "Koneksi internet terputus. Transaksi kasir yang sudah diantrekan menunggu sinkronisasi.";
  const visiblePrimaryItems = primaryItems.filter((item) =>
    allowedSections.includes(item.path),
  );
  const visibleManagementItems = managementItems.filter((item) =>
    allowedSections.includes(item.path),
  );
  const allItems = [...visiblePrimaryItems, ...visibleManagementItems];
  const activeItem = allItems.find((item) => item.path === (section ?? "")) ?? {
    label: "Akses fitur",
  };
  const pageDescription: Record<string, string> = {
    "": "Semua aktivitas restoranmu, dalam satu tempat.",
    kasir: "Pilih menu, periksa pesanan, lalu kirim ke antrean dapur.",
    pesanan: "Pantau antrean dan perbarui progres pesanan restoran.",
    dapur: "Pantau antrean dapur dan perbarui status persiapan secara langsung.",
    menu: "Kelola produk, kategori, varian, dan add-on restoran.",
    meja: "Kelola meja restoran, status penggunaan, dan QR pemesanan.",
    inventori: "Kelola stok, kemasan, dan saldo inventori restoran.",
    karyawan: "Kelola akses, peran, dan undangan karyawan.",
    pengaturan: "Atur profil restoran dan operasional umum.",
    finance: "Kelola struk, pembayaran, pajak, dan biaya layanan.",
  };
  const activeDescription = pageDescription[section ?? ""] ?? "Kelola operasional restoranmu dengan mudah.";
  const compactSidebar = !isMobile && sidebarCollapsed;
  const currentDrawerWidth = compactSidebar ? 88 : drawerWidth;
  const toggleFullscreen = async () => {
    setFullscreenError("");
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        setFullscreenError("Browser ini belum mendukung mode layar penuh.");
      }
    } catch {
      setFullscreenError("Mode layar penuh tidak dapat diaktifkan oleh browser.");
    }
  };
  const handleLogout = async () => {
    setLogoutError("");
    const { error } = await supabase.auth.signOut();
    if (error) { setLogoutError(error.message); return; }
    setMobileOpen(false);
    navigate("/login", { replace: true });
  };
  const openSection = (path: string) => {
    navigate(path ? `/restaurant/${restaurantSlug}/${path}` : `/restaurant/${restaurantSlug}`);
    setMobileOpen(false);
  };
  const renderItems = (items: typeof primaryItems) => (
    <List disablePadding sx={{ display: "grid", gap: 0.5 }}>
      {items.map((item) => {
        const selected = item.path === (section ?? "");
        return <Tooltip key={item.path || "overview"} title={compactSidebar ? item.label : ""} placement="right" arrow>
          <ListItemButton selected={selected} onClick={() => openSection(item.path)} sx={{
          position: "relative", minHeight: 46, px: compactSidebar ? 0 : 1.5, borderRadius: 2, justifyContent: compactSidebar ? "center" : "flex-start",
          transition: "padding 240ms ease, background-color 180ms ease, border-color 180ms ease",
          color: selected ? "#f0b477" : "#b8b5b0",
          "& .MuiListItemIcon-root": { minWidth: compactSidebar ? 0 : 38, color: "inherit", justifyContent: "center", transition: "min-width 240ms ease" },
          "& .MuiListItemText-primary": { fontSize: 14, fontWeight: selected ? 750 : 550 },
          "& .MuiListItemText-root": { minWidth: 0, maxWidth: compactSidebar ? 0 : 180, overflow: "hidden", whiteSpace: "nowrap", opacity: compactSidebar ? 0 : 1, m: compactSidebar ? 0 : undefined, transition: "max-width 220ms ease, opacity 150ms ease, margin 220ms ease" },
          "&.Mui-selected": {
            bgcolor: "#30271f",
            backgroundImage: "linear-gradient(105deg, rgba(180,83,9,.20), rgba(180,83,9,.055))",
            border: "1px solid rgba(240,180,119,.16)",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,.035)",
          },
          "&.Mui-selected::before": { content: '""', position: "absolute", left: 0, top: 9, bottom: 9, width: 3, borderRadius: "0 4px 4px 0", bgcolor: "#d88945" },
          "&.Mui-selected:hover": { bgcolor: "#382c23", backgroundImage: "linear-gradient(105deg, rgba(180,83,9,.25), rgba(180,83,9,.08))" },
          "&:hover": { bgcolor: "#232528" },
        }}><ListItemIcon>{item.icon}</ListItemIcon><ListItemText primary={item.label} /></ListItemButton>
        </Tooltip>;
      })}
    </List>
  );
  const drawer = <Box sx={{ height: "100%", display: "flex", flexDirection: "column", bgcolor: "#17191c", borderRadius: "inherit", overflow: "hidden" }}>
    <Toolbar sx={{ minHeight: compactSidebar ? 116 : 76, px: compactSidebar ? 1 : 2.5, pt: compactSidebar ? 2.5 : 0, gap: 1.25, justifyContent: compactSidebar ? "flex-start" : "flex-start", flexDirection: compactSidebar ? "column" : "row", transition: "min-height 240ms ease, padding 240ms ease" }}>
      <Box sx={{ width: 38, height: 38, flexShrink: 0, borderRadius: 2, display: "grid", placeItems: "center", color: "#fff", bgcolor: "#d88945", boxShadow: "0 6px 14px rgba(216,137,69,.2)" }}><RestaurantMenuOutlinedIcon /></Box>
      {!compactSidebar && <Typography sx={{ color: "#f1eee9", fontWeight: 750, letterSpacing: ".01em", flexGrow: 1 }}>Restoku</Typography>}
    </Toolbar>
    <Box sx={{ px: compactSidebar ? .75 : 1.5, pt: 1 }}>
      {visiblePrimaryItems.length > 0 && <>
        {!compactSidebar && <Typography variant="overline" sx={{ px: 1, color: "#96938f", fontWeight: 800, letterSpacing: ".1em" }}>OPERASIONAL</Typography>}
        {renderItems(visiblePrimaryItems)}
      </>}
      {visibleManagementItems.length > 0 && <>
        {!compactSidebar && <Typography variant="overline" sx={{ display: "block", mt: 2.5, px: 1, color: "#96938f", fontWeight: 800, letterSpacing: ".1em" }}>MANAJEMEN</Typography>}
        {renderItems(visibleManagementItems)}
      </>}
    </Box>
    <Box sx={{ flexGrow: 1 }} />
    <Box sx={{ px: compactSidebar ? .75 : 1.5, pb: 1.2, pt: 1, borderTop: "1px solid #303235" }}>
      <Tooltip title={compactSidebar ? (isFullscreen ? "Keluar layar penuh" : "Layar penuh") : ""} placement="right" arrow><ListItemButton onClick={() => void toggleFullscreen()} aria-pressed={isFullscreen} sx={{ minHeight: 46, mb: .4, px: compactSidebar ? 0 : 1.5, borderRadius: 2, justifyContent: compactSidebar ? "center" : "flex-start", color: isFullscreen ? "#f0b477" : "#c8b7a8", "&:hover": { bgcolor: "#232528", color: "#f0b477" }, "& .MuiListItemIcon-root": { minWidth: compactSidebar ? 0 : 38, color: "inherit", justifyContent: "center" }, "& .MuiListItemText-root": { minWidth: 0, maxWidth: compactSidebar ? 0 : 180, overflow: "hidden", whiteSpace: "nowrap", opacity: compactSidebar ? 0 : 1, m: compactSidebar ? 0 : undefined, transition: "max-width 220ms ease, opacity 150ms ease" } }}><ListItemIcon>{isFullscreen ? <FullscreenExitRoundedIcon /> : <FullscreenRoundedIcon />}</ListItemIcon><ListItemText primary={isFullscreen ? "Keluar layar penuh" : "Layar penuh"} /></ListItemButton></Tooltip>
      {isOwner && <Tooltip title={compactSidebar ? "Kembali ke restoran" : ""} placement="right" arrow><ListItemButton onClick={() => { navigate("/restaurants"); setMobileOpen(false); }} sx={{ minHeight: 46, mb: .4, px: compactSidebar ? 0 : 1.5, borderRadius: 2, justifyContent: compactSidebar ? "center" : "flex-start", color: "#c8b7a8", "&:hover": { bgcolor: "#232528", color: "#f0b477" }, "& .MuiListItemIcon-root": { minWidth: compactSidebar ? 0 : 38, color: "inherit", justifyContent: "center" }, "& .MuiListItemText-root": { minWidth: 0, maxWidth: compactSidebar ? 0 : 180, overflow: "hidden", whiteSpace: "nowrap", opacity: compactSidebar ? 0 : 1, m: compactSidebar ? 0 : undefined, transition: "max-width 220ms ease, opacity 150ms ease" } }}><ListItemIcon><StorefrontOutlinedIcon /></ListItemIcon><ListItemText primary="Kembali ke restoran" /></ListItemButton></Tooltip>}
      <Tooltip title={compactSidebar ? "Keluar" : ""} placement="right" arrow><ListItemButton onClick={() => void handleLogout()} sx={{ minHeight: 46, px: compactSidebar ? 0 : 1.5, borderRadius: 2, justifyContent: compactSidebar ? "center" : "flex-start", color: "#d3a18f", transition: "background-color 180ms ease", "&:hover": { bgcolor: "rgba(190,76,57,.14)", color: "#f0a995" }, "& .MuiListItemIcon-root": { minWidth: compactSidebar ? 0 : 38, color: "inherit", justifyContent: "center" }, "& .MuiListItemText-root": { minWidth: 0, maxWidth: compactSidebar ? 0 : 180, overflow: "hidden", whiteSpace: "nowrap", opacity: compactSidebar ? 0 : 1, m: compactSidebar ? 0 : undefined, transition: "max-width 220ms ease, opacity 150ms ease" } }}><ListItemIcon><LogoutRoundedIcon /></ListItemIcon><ListItemText primary="Keluar" /></ListItemButton></Tooltip>
    </Box>
  </Box>;

  return <Box sx={{ display: "flex", minHeight: "100vh", bgcolor: "#F7F8FA" }}>
    <Drawer variant={isMobile ? "temporary" : "permanent"} open={!isMobile || mobileOpen} onClose={() => setMobileOpen(false)} ModalProps={{ keepMounted: true }} sx={{ width: isMobile ? undefined : currentDrawerWidth, flexShrink: 0, transition: "width 260ms cubic-bezier(.2,.8,.2,1)", "& .MuiDrawer-paper": { width: compactSidebar ? 64 : 260, height: "calc(100% - 24px)", top: 12, left: 12, boxSizing: "border-box", border: "1px solid #303235", borderRadius: "24px", overflow: "visible", bgcolor: "#17191c", boxShadow: "0 18px 50px rgba(20,18,16,.14)", transition: "width 260ms cubic-bezier(.2,.8,.2,1)" } }}>{drawer}{!isMobile && <IconButton size="small" aria-label={compactSidebar ? "Perlebar sidebar" : "Ciutkan sidebar"} onClick={() => setSidebarCollapsed((value) => !value)} sx={{ position: "absolute", top: "50%", right: -14, zIndex: 1301, transform: "translateY(-50%)", width: 34, height: 44, color: "#c8b7a8", bgcolor: "#17191c", border: "1px solid #303235", borderLeft: "none", borderRadius: "0 14px 14px 0", boxShadow: "5px 5px 14px rgba(20,18,16,.16)", transition: "right 180ms ease, color 180ms ease, box-shadow 180ms ease", "&:hover": { bgcolor: "#17191c", color: "#f0b477", boxShadow: "7px 7px 17px rgba(20,18,16,.2)" } }}>{compactSidebar ? <ChevronRightRoundedIcon fontSize="small" /> : <ChevronLeftRoundedIcon fontSize="small" />}</IconButton>}</Drawer>
    <Box component="main" sx={{ minWidth: 0, flexGrow: 1 }}>{logoutError && <Alert severity="error" onClose={() => setLogoutError("")} sx={{ mx: 2, mt: 1 }}>{logoutError}</Alert>}{fullscreenError && <Alert severity="error" onClose={() => setFullscreenError("")} sx={{ mx: 2, mt: 1 }}>{fullscreenError}</Alert>}
      <AppBar position="sticky" color="inherit" elevation={0} sx={{ top: 12, mx: { xs: 1, sm: 1.5 }, mt: 1.5, width: "auto", border: "1px solid #E8E3DD", borderRadius: 3.5, bgcolor: "rgba(255,255,255,.94)", backdropFilter: "blur(12px)", boxShadow: "0 12px 34px rgba(56,39,25,.07)" }}>
        <Toolbar sx={{ minHeight: { xs: 82, sm: 68 }, px: { xs: 2, md: 3 }, gap: 1.5 }}>
          {isMobile && <IconButton aria-label="Buka navigasi" onClick={() => setMobileOpen(true)} edge="start" sx={{ color: "#334155" }}><MenuRoundedIcon /></IconButton>}
          <Box sx={{ flexGrow: 1, minWidth: 0, display: "flex", alignItems: { xs: "flex-start", lg: "center" }, flexDirection: { xs: "column", lg: "row" }, gap: { xs: .2, lg: 1.5 } }}>
            <Typography sx={{ flexShrink: 0, fontWeight: 800, color: "#1F2937", fontSize: { xs: 16, sm: 18 }, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{activeItem.label}</Typography>
            <Divider orientation="vertical" flexItem sx={{ display: { xs: "none", lg: "block" }, borderColor: "#D8CFC5", my: .25 }} />
            <Typography sx={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: { xs: "normal", lg: "nowrap" }, color: "#786B60", fontSize: { xs: 10.5, sm: 12 }, lineHeight: 1.3 }}>{activeDescription}</Typography>
          </Box>
          <Box sx={{ display: { xs: "none", md: "flex" }, alignItems: "center", gap: .8, px: 1.5, py: .9, borderRadius: 2.5, bgcolor: "#F8F5F1", border: "1px solid #EEE7DF" }}>
            <AccessTimeRoundedIcon sx={{ fontSize: 18, color: "#A45B2A" }} />
            <Typography sx={{ color: "#594A3E", fontWeight: 700, fontSize: 12, whiteSpace: "nowrap" }}>{dateTime}</Typography>
          </Box>
          <Tooltip title={syncTooltip}>
            <Chip
              icon={syncIcon}
              label={isMobile
                ? !isOnline ? "Offline" : syncStatus.syncing ? "Sync…" : syncStatus.pendingCount ? `${syncStatus.pendingCount} antrean` : "Online"
                : syncLabel}
              size="small"
              aria-live="polite"
              sx={{
                flexShrink: 0,
                height: 34,
                borderRadius: 2.5,
                fontWeight: 750,
                border: "1px solid",
                ...syncTone,
                "& .MuiChip-icon": { color: "inherit", fontSize: 17 },
              }}
            />
          </Tooltip>
          <Chip label="Restoran aktif" size="small" sx={{ display: { xs: "none", sm: "inline-flex" }, color: "#356A49", bgcolor: "#EDF5EE", border: "1px solid #DCEBDD", fontWeight: 750, borderRadius: 2.5, height: 34, px: .4 }} />
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.1, pl: { xs: 0, sm: 1.5 }, ml: { xs: 0, sm: .2 }, borderLeft: { xs: "none", sm: "1px solid #E8E3DD" } }}>
            <Avatar src={avatarUrl} alt={displayName} sx={{ width: 40, height: 40, bgcolor: "#F5E6D8", color: "#A75B26", fontSize: 14, fontWeight: 800, border: "2px solid #fff", boxShadow: "0 0 0 1px #EAD8C8" }}>{displayName.trim().charAt(0).toUpperCase() || "U"}</Avatar>
            <Box sx={{ display: "block", maxWidth: { xs: 88, sm: 165 }, minWidth: 0 }}>
              <Typography sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: { xs: 11, sm: 13 }, color: "#24344B", fontWeight: 800, lineHeight: 1.35 }}>{displayName}</Typography>
              <Typography sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: { xs: 10, sm: 11 }, color: "#8B7462", fontWeight: 650, lineHeight: 1.3 }}>{roleName}</Typography>
            </Box>
          </Box>
        </Toolbar>
      </AppBar>
      <Box key={section ?? "overview"} className="restaurant-page-transition" sx={{ px: { xs: 1, sm: 1.5, lg: 1.5 }, py: { xs: 2, sm: 2.5, lg: 2.5 }, width: "100%" }}>{children}</Box>
    </Box>
  </Box>;
};

export default RestaurantLayout;






