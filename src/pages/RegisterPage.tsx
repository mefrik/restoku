import { useState } from "react";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import VisibilityOffRoundedIcon from "@mui/icons-material/VisibilityOffRounded";
import MailOutlineRoundedIcon from "@mui/icons-material/MailOutlineRounded";
import PersonOutlineRoundedIcon from "@mui/icons-material/PersonOutlineRounded";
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

const RegisterPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const invitationToken = searchParams.get("inviteToken");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword,setShowPassword]=useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const handleRegister = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setErrorMessage("");
    setSuccessMessage("");

    if (password.length < 8) {
      setErrorMessage("Password minimal 8 karakter.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Konfirmasi password tidak cocok.");
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: invitationToken
            ? `${window.location.origin}/accept-invitation?token=${encodeURIComponent(invitationToken)}`
            : `${window.location.origin}/login`,
          data: {
            full_name: fullName.trim(),
          },
        },
      });

      if (error) {
        throw error;
      }

      if (data.session) {
        if (invitationToken) {
          navigate(`/accept-invitation?token=${encodeURIComponent(invitationToken)}`, { replace: true });
          return;
        }
        setSuccessMessage(
          "Registrasi berhasil! Akun Owner kamu sudah dibuat. Silakan lanjut login.",
        );
      } else {
        setSuccessMessage(
          "Registrasi berhasil! Silakan periksa email untuk melakukan konfirmasi akun sebelum login.",
        );
      }

      setFullName("");
      setEmail("");
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat registrasi.",
      );
    } finally {
      setLoading(false);
    }
  };

  return <AuthShell eyebrow="MULAI BERSAMA RESTOKU" title="Mulai kelola restoran dengan lebih rapi." description="Buat akun pemilik, siapkan restoran, lalu ajak tim mengelola operasional dalam satu ruang kerja." footer={<Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>Sudah punya akun? <Link to="/login" style={{ color: "#a44d0a", fontWeight: 700 }}>Masuk di sini</Link></Typography>}>
    <Stack spacing={2.25}>
      <Box><Typography variant="h4" sx={{ fontWeight: 900, letterSpacing: "-.04em", color: "#29241f" }}>Buat akun baru</Typography><Typography color="text.secondary" sx={{ mt: .75 }}>Lengkapi detail berikut untuk memulai.</Typography></Box>
      {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
      {successMessage && <Alert severity="success">{successMessage}</Alert>}
      {invitationToken && <Alert severity="info">Akun ini akan ditautkan ke undangan karyawan setelah verifikasi email.</Alert>}
      <Box component="form" onSubmit={handleRegister}><Stack spacing={1.75}><TextField label="Nama lengkap" value={fullName} onChange={(event) => setFullName(event.target.value)} required fullWidth autoComplete="name" placeholder="Nama yang ingin ditampilkan" slotProps={{ input: { startAdornment: <InputAdornment position="start"><PersonOutlineRoundedIcon sx={{ color: "#9a8f83", fontSize: 20 }} /></InputAdornment> } }} /><TextField label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required fullWidth autoComplete="email" placeholder="nama@email.com" slotProps={{ input: { startAdornment: <InputAdornment position="start"><MailOutlineRoundedIcon sx={{ color: "#9a8f83", fontSize: 20 }} /></InputAdornment> } }} /><TextField label="Kata sandi" type={showPassword?"text":"password"} value={password} onChange={(event) => setPassword(event.target.value)} required fullWidth autoComplete="new-password" helperText="Gunakan setidaknya 8 karakter" slotProps={{ input: { startAdornment: <InputAdornment position="start"><LockOutlinedIcon sx={{ color: "#9a8f83", fontSize: 20 }} /></InputAdornment>, endAdornment: <InputAdornment position="end"><IconButton onClick={()=>setShowPassword(value=>!value)} edge="end" aria-label={showPassword?"Sembunyikan kata sandi":"Tampilkan kata sandi"}>{showPassword?<VisibilityOffRoundedIcon/>:<VisibilityRoundedIcon/>}</IconButton></InputAdornment> } }} /><TextField label="Ulangi kata sandi" type={showPassword?"text":"password"} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required fullWidth autoComplete="new-password" slotProps={{ input: { startAdornment: <InputAdornment position="start"><LockOutlinedIcon sx={{ color: "#9a8f83", fontSize: 20 }} /></InputAdornment> } }} /><Button type="submit" variant="contained" size="large" fullWidth disabled={loading} sx={{ mt: .5, minHeight: 54, fontWeight: 850, borderRadius: 2.5, bgcolor: "#b45309", boxShadow: "0 8px 18px rgba(180,83,9,.18)", "&:hover": { bgcolor: "#934306", boxShadow: "0 10px 22px rgba(180,83,9,.24)" } }}>{loading ? "Memproses..." : "Buat akun"}</Button></Stack></Box>
    </Stack>
  </AuthShell>;
};

export default RegisterPage;


