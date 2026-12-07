import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  CircularProgress,
  Stack,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import RestaurantMenuOutlinedIcon from "@mui/icons-material/RestaurantMenuOutlined";

import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";

const OwnerDashboardPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [restaurants, setRestaurants] = useState<Array<{ id: string; name: string; address: string | null; city: string | null; is_active: boolean }>>([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState(true);

  useEffect(() => {
    let active = true;
    const loadRestaurants = async () => {
      const { data, error } = await supabase
        .from("restaurants")
        .select("id, name, address, city, is_active")
        .order("created_at", { ascending: false });
      if (!active) return;
      if (error) setErrorMessage(error.message);
      else setRestaurants(data ?? []);
      setLoadingRestaurants(false);
    };
    void loadRestaurants();
    return () => { active = false; };
  }, []);

  const handleLogout = async () => {
    setLoading(true);
    setErrorMessage("");

    const { error } = await supabase.auth.signOut();

    if (error) {
      setErrorMessage(error.message);
      setLoading(false);
      return;
    }

    navigate("/login", { replace: true });
  };

  const fullName =
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    "Owner Restoku";

  return <Box sx={{ minHeight: "100vh", bgcolor: "#f5f8fc", py: { xs: 3, md: 5 } }}>
    <Container maxWidth="lg">
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 4 }}>
        <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#92400E", width: 42, height: 42 }}><RestaurantMenuOutlinedIcon /></Avatar><Box><Typography sx={{ fontWeight: 900, letterSpacing: "-.045em", color: "#14243a" }}>RESTOKU</Typography><Typography variant="caption" color="text.secondary">RUANG PEMILIK</Typography></Box></Stack>
        <Button variant="outlined" color="inherit" onClick={handleLogout} disabled={loading}>{loading ? "Keluar..." : "Keluar"}</Button>
      </Stack>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1.4fr) minmax(260px, .6fr)" }, gap: 2.5, mb: 4 }}>
        <Card elevation={0} sx={{ overflow: "hidden", borderRadius: 4, color: "#fff", background: "linear-gradient(120deg,#3D2419 0%,#92400E 72%,#B45309 100%)", position: "relative" }}><CardContent sx={{ p: { xs: 3, md: 4 } }}><Chip label="DASHBOARD PEMILIK" size="small" sx={{ mb: 2, color: "#e0f2fe", bgcolor: "rgba(255,255,255,.14)", fontWeight: 800 }} /><Typography variant="h3" sx={{ fontWeight: 850, letterSpacing: "-.045em", fontSize: { xs: "2rem", md: "2.55rem" }, lineHeight: 1.1 }}>Halo, {fullName.split(" ")[0]}.</Typography><Typography sx={{ mt: 1.25, maxWidth: 520, color: "rgba(255,255,255,.78)", lineHeight: 1.65 }}>Pilih restoran untuk mulai mengelola menu, transaksi, stok, dan aktivitas tim.</Typography><Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => navigate("/restaurants")} sx={{ mt: 2.5, bgcolor: "#fff", color: "#92400E", fontWeight: 800, "&:hover": { bgcolor: "#FDF1E7" } }}>Kelola restoran</Button></CardContent></Card>
        <Card elevation={0} sx={{ borderRadius: 4, border: "1px solid #e5ebf2" }}><CardContent sx={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", p: 3 }}><Typography variant="body2" color="text.secondary">Akun yang sedang digunakan</Typography><Typography sx={{ mt: 1, fontWeight: 800, color: "#17283f", overflowWrap: "anywhere" }}>{fullName}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .35, overflowWrap: "anywhere" }}>{user?.email}</Typography><Chip size="small" label="Owner" color="primary" sx={{ mt: 2, alignSelf: "flex-start", fontWeight: 700 }} /></CardContent></Card>
      </Box>
      <Stack direction={{ xs: "column", sm: "row" }} sx={{ justifyContent: "space-between", alignItems: { sm: "end" }, mb: 2 }}><Box><Typography variant="h5" sx={{ fontWeight: 850, color: "#17283f" }}>Restoran kamu</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Data restoran dimuat langsung dari akun Supabase-mu.</Typography></Box><Button onClick={() => navigate("/restaurants")} endIcon={<ArrowForwardRoundedIcon />}>Manajemen restoran</Button></Stack>
      {errorMessage && <Alert severity="error" sx={{ mb: 2 }}>{errorMessage}</Alert>}
      {loadingRestaurants ? <Box sx={{ py: 8, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : restaurants.length === 0 ? <Card elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3 }}><CardContent sx={{ py: 6, textAlign: "center" }}><Typography variant="h6" sx={{ fontWeight: 800 }}>Belum ada restoran</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Buat restoran pertamamu untuk mulai mencoba Restoku.</Typography><Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => navigate("/restaurants")} sx={{ mt: 2 }}>Buat restoran</Button></CardContent></Card> : <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>{restaurants.map((restaurant) => <Card key={restaurant.id} elevation={0} sx={{ border: "1px solid #e5ebf2", borderRadius: 3, transition: "transform .2s ease, box-shadow .2s ease", "&:hover": { transform: "translateY(-3px)", boxShadow: "0 14px 30px rgba(23,40,63,.08)" } }}><CardContent sx={{ p: 2.5 }}><Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ width: 46, height: 46, bgcolor: "#F8E7D8", color: "#2456a6", fontWeight: 850 }}>{restaurant.name.slice(0, 1).toUpperCase()}</Avatar><Box sx={{ minWidth: 0, flexGrow: 1 }}><Typography sx={{ fontWeight: 850 }} noWrap>{restaurant.name}</Typography><Typography variant="body2" color="text.secondary" noWrap>{[restaurant.city, restaurant.address].filter(Boolean).join(" Â· ") || "Alamat belum diisi"}</Typography></Box></Stack><Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mt: 2.5 }}><Chip size="small" color={restaurant.is_active ? "success" : "default"} label={restaurant.is_active ? "Aktif" : "Nonaktif"} /><Button size="small" variant="contained" disabled={!restaurant.is_active} endIcon={<ArrowForwardRoundedIcon />} onClick={() => navigate(`/restaurants/${restaurant.id}`)}>Buka</Button></Stack></CardContent></Card>)}</Box>}
    </Container>
  </Box>;
};

export default OwnerDashboardPage;

