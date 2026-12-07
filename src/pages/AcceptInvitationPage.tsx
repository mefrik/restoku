import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Box, Button, CircularProgress, Container, Paper, Stack, Typography } from "@mui/material";
import { supabase } from "../lib/supabase";

const AcceptInvitationPage = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") ?? "";
  const [error, setError] = useState("");
  const [working, setWorking] = useState(true);
  useEffect(() => {
    let active = true;
    const accept = async () => {
      if (!token) { if (active) { setError("Tautan undangan tidak memiliki token."); setWorking(false); } return; }
      try {
        const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
        const tokenHash = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
        const { data: membershipId, error: acceptError } = await supabase.rpc("accept_employee_invitation", { p_token_hash: tokenHash });
        if (acceptError) throw acceptError;
        const { data: membership, error: membershipError } = await supabase.from("restaurant_members").select("restaurant_id").eq("id", membershipId).maybeSingle();
        if (membershipError) throw membershipError;
        if (!membership?.restaurant_id) throw new Error("Undangan diterima, tetapi restoran tujuan tidak ditemukan pada akun ini.");
        if (active) navigate(`/restaurants/${membership.restaurant_id}`, { replace: true });
      } catch (caught) {
        if (active) { setError(caught instanceof Error ? caught.message : "Undangan gagal diterima."); setWorking(false); }
      }
    };
    void accept();
    return () => { active = false; };
  }, [navigate, token]);

  return <Container maxWidth="sm" sx={{ py: { xs: 6, md: 10 }}}><Paper elevation={0} sx={{ p: { xs: 3, sm: 5 }, border: "1px solid #e5ebf2", borderRadius: 4, textAlign: "center" }}><Stack spacing={2.5} sx={{ alignItems: "center" }}><Box sx={{ width: 54, height: 54, borderRadius: 2.5, bgcolor: "#FDF1E7", color: "#B45309", display: "grid", placeItems: "center", fontWeight: 900 }}>R</Box><Box><Typography variant="h4" sx={{ fontWeight: 850, letterSpacing: "-.035em" }}>Bergabung ke tim restoran</Typography><Typography color="text.secondary" sx={{ mt: 1 }}>Restoku sedang memverifikasi dan mengaktifkan undanganmu.</Typography></Box>{working && !error && <CircularProgress />}{error && <Alert severity="error" sx={{ width: "100%" }}>{error}<Typography variant="body2" sx={{ mt: 1 }}>Pastikan masuk dengan akun yang memakai email undangan dan sudah mengonfirmasi email.</Typography></Alert>}{error && <Button variant="contained" onClick={() => navigate("/login")}>Masuk ke akun</Button>}</Stack></Paper></Container>;
};
export default AcceptInvitationPage;

