import { useState } from "react";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import VisibilityOffRoundedIcon from "@mui/icons-material/VisibilityOffRounded";
import MailOutlineRoundedIcon from "@mui/icons-material/MailOutlineRounded";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Alert,
  IconButton,
  InputAdornment,
  Box,
  Button,
  Stack,
  TextField,
  Typography,
} from "@mui/material";

import { supabase } from "../lib/supabase";
import AuthShell from "../components/auth/AuthShell";

const LoginPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword,setShowPassword]=useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setErrorMessage("");
    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        throw error;
      }

      if (!data.session) {
        throw new Error("Sesi login tidak berhasil dibuat.");
      }

      const requestedNext = searchParams.get("next");
      const isSafeNext =
        requestedNext?.startsWith("/") &&
        !requestedNext.startsWith("//") &&
        !requestedNext.includes("\\") &&
        !requestedNext.startsWith("/login");
      const requestedNextPath = requestedNext?.split(/[?#]/, 1)[0];
      const isRestaurantPickerNext =
        requestedNextPath === "/restaurants" ||
        requestedNextPath === "/restaurants/";

      if (isSafeNext && requestedNext && !isRestaurantPickerNext) {
        navigate(requestedNext, { replace: true });
        return;
      }

      let destination =
        isSafeNext && requestedNext ? requestedNext : "/restaurants";
      try {
        const { data: assignments, error: assignmentError } = await supabase
          .from("restaurant_members")
          .select("restaurant_id, restaurants!inner(is_active)")
          .eq("user_id", data.session.user.id)
          .eq("assignment_status", "active")
          .eq("access_status", "enabled")
          .eq("restaurants.is_active", true);

        const assignedRestaurantIds = [
          ...new Set((assignments ?? []).map((assignment) => assignment.restaurant_id)),
        ];

        if (!assignmentError && assignedRestaurantIds.length === 1) {
          destination = "/restaurants/" + assignedRestaurantIds[0];
        }
      } catch {
        // Keep the restaurant list as a safe fallback when membership lookup fails.
      }

      navigate(destination, { replace: true });
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat login.",
      );
    } finally {
      setLoading(false);
    }
  };

  return <AuthShell eyebrow="SENANG MELIHATMU KEMBALI" title="Senang melihatmu kembali." description="Masuk untuk mengelola pesanan, menu, tim, dan perkembangan restoranmu." footer={<Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>Belum punya akun? <Link to="/register" style={{ color: "#a44d0a", fontWeight: 700 }}>Daftar sekarang</Link></Typography>}>
    <Stack spacing={3}>
      <Box><Typography variant="h4" sx={{ fontWeight: 900, letterSpacing: "-.04em", color: "#29241f" }}>Masuk ke Restoku</Typography><Typography color="text.secondary" sx={{ mt: .75 }}>Gunakan email dan kata sandi akunmu.</Typography></Box>
      {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
      <Box component="form" onSubmit={handleLogin}><Stack spacing={2.25}><TextField label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required fullWidth autoComplete="email" placeholder="nama@email.com" slotProps={{ input: { startAdornment: <InputAdornment position="start"><MailOutlineRoundedIcon sx={{ color: "#9a8f83", fontSize: 20 }} /></InputAdornment> } }} /><TextField label="Kata sandi" type={showPassword?"text":"password"} value={password} onChange={(event) => setPassword(event.target.value)} required fullWidth autoComplete="current-password" slotProps={{ input: { startAdornment: <InputAdornment position="start"><LockOutlinedIcon sx={{ color: "#9a8f83", fontSize: 20 }} /></InputAdornment>, endAdornment: <InputAdornment position="end"><IconButton onClick={()=>setShowPassword(value=>!value)} edge="end" aria-label={showPassword?"Sembunyikan kata sandi":"Tampilkan kata sandi"}>{showPassword?<VisibilityOffRoundedIcon/>:<VisibilityRoundedIcon/>}</IconButton></InputAdornment> } }} /><Button type="submit" variant="contained" size="large" fullWidth disabled={loading} sx={{ mt: .5, minHeight: 54, fontWeight: 850, borderRadius: 2.5, bgcolor: "#b45309", boxShadow: "0 8px 18px rgba(180,83,9,.18)", "&:hover": { bgcolor: "#934306", boxShadow: "0 10px 22px rgba(180,83,9,.24)" } }}>{loading ? "Memproses..." : "Masuk"}</Button></Stack></Box>
    </Stack>
  </AuthShell>;
};

export default LoginPage;





