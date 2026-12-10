import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Avatar, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, IconButton, InputLabel, MenuItem, Select, Stack, Switch, Tab, Tabs, TextField, Typography } from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import PeopleAltOutlinedIcon from "@mui/icons-material/PeopleAltOutlined";
import SecurityOutlinedIcon from "@mui/icons-material/SecurityOutlined";
import PersonOffOutlinedIcon from "@mui/icons-material/PersonOffOutlined";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import RestaurantTabs from "./RestaurantTabs";
import { useAuth } from "../../contexts/AuthContext";
import { supabase } from "../../lib/supabase";
import { useListPagination } from "../common/useListPagination";
import FeedbackSnackbar from "../common/FeedbackSnackbar";
type Role = {
    id: string;
    name: string;
    description: string | null;
    is_system: boolean;
    is_active: boolean;
};
type Member = {
    id: string;
    user_id: string;
    role_id: string | null;
    assignment_status: string;
    access_status: string;
    joined_at: string;
    full_name: string;
    email: string | null;
};
type Invitation = {
    id: string;
    email: string;
    role_id: string;
    status: string;
    expires_at: string;
    created_at: string;
};
type Permission = {
    id: string;
    code: string;
    name: string;
    description: string | null;
    module: string;
    is_owner_only: boolean;
};
type Mode = "inherit" | "allow" | "deny";
const modules: Record<string, string> = { order: "Pesanan & kasir", menu: "Menu & katalog", inventory: "Inventori", kitchen: "Dapur", report: "Laporan", qr: "QR & pemesanan", promotion: "Promosi", settings: "Pengaturan", finance: "Keuangan" };
const humanize = (p: Permission) => p.name || p.code.split(".").map(x => x.replaceAll("_", " ")).join(" · ");
const RestaurantTeam = ({ restaurantId }: {
    restaurantId: string;
}) => {
    const { user } = useAuth();
    const [roles, setRoles] = useState<Role[]>([]), [members, setMembers] = useState<Member[]>([]), [invitations, setInvitations] = useState<Invitation[]>([]), [permissions, setPermissions] = useState<Permission[]>([]), [grants, setGrants] = useState<{
        role_id: string;
        permission_id: string;
    }[]>([]), [overrides, setOverrides] = useState<{
        membership_id: string;
        permission_id: string;
        is_allowed: boolean;
    }[]>([]);
    const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [section, setSection] = useState("team"), [notice, setNotice] = useState<{
        text: string;
        type: "success" | "error";
    } | null>(null);
    const [inviteOpen, setInviteOpen] = useState(false), [email, setEmail] = useState(""), [inviteRole, setInviteRole] = useState(""), [inviteLink, setInviteLink] = useState(""), [copied, setCopied] = useState(false);
    const [memberTarget, setMemberTarget] = useState<Member | null>(null), [memberRole, setMemberRole] = useState(""), [overrideDraft, setOverrideDraft] = useState<Record<string, Mode>>({}), [permissionSearch, setPermissionSearch] = useState(""), [permissionTab, setPermissionTab] = useState("all"), [memberSearch, setMemberSearch] = useState("");
    const [roleTarget, setRoleTarget] = useState<Role | null>(null), [roleDialog, setRoleDialog] = useState(false), [roleName, setRoleName] = useState(""), [roleDescription, setRoleDescription] = useState(""), [roleDraft, setRoleDraft] = useState<string[]>([]), [roleSearch, setRoleSearch] = useState(""), [roleTab, setRoleTab] = useState("all");
    const load = useCallback(async () => {
        setLoading(true);
        const [rr, mr, ir, pr] = await Promise.all([supabase.from("roles").select("id,name,description,is_system,is_active").eq("restaurant_id", restaurantId).order("is_active", { ascending: false }).order("is_system", { ascending: false }).order("name"), supabase.from("restaurant_members").select("id,user_id,role_id,assignment_status,access_status,joined_at").eq("restaurant_id", restaurantId).eq("assignment_status", "active").order("joined_at"), supabase.from("employee_invitations").select("id,email,role_id,status,expires_at,created_at").eq("restaurant_id", restaurantId).order("created_at", { ascending: false }), supabase.from("permissions").select("id,code,name,description,module,is_owner_only").order("module").order("name")]);
        const error = rr.error ?? mr.error ?? ir.error ?? pr.error;
        if (error)
            setNotice({ text: error.message, type: "error" });
        const r = rr.data ?? [], m = mr.data ?? [];
        const [gr, ov, pf] = await Promise.all([r.length ? supabase.from("role_permissions").select("role_id,permission_id").in("role_id", r.map(x => x.id)) : Promise.resolve({ data: [], error: null }), m.length ? supabase.from("member_permission_overrides").select("membership_id,permission_id,is_allowed").in("membership_id", m.map(x => x.id)) : Promise.resolve({ data: [], error: null }), m.length ? supabase.from("profiles").select("id,full_name,email").in("id", m.map(x => x.user_id)) : Promise.resolve({ data: [], error: null })]);
        if (gr.error || ov.error || pf.error)
            setNotice({ text: gr.error?.message ?? ov.error?.message ?? pf.error?.message ?? "Gagal memuat akses.", type: "error" });
        const profiles = new Map((pf.data ?? []).map((x: any) => [x.id, x]));
        setRoles(r);
        setMembers(m.map(x => ({ ...x, full_name: profiles.get(x.user_id)?.full_name ?? "Karyawan", email: profiles.get(x.user_id)?.email ?? null })));
        setInvitations(ir.data ?? []);
        setPermissions(pr.data ?? []);
        setGrants(gr.data ?? []);
        setOverrides(ov.data ?? []);
        setInviteRole(x => x || r.find(x => x.is_active)?.id || "");
        setLoading(false);
    }, [restaurantId]);
    useEffect(() => { void load(); }, [load]);
    const invitationStatus = (i: Invitation) => i.status === "pending" && new Date(i.expires_at).getTime() < Date.now() ? "expired" : i.status;
    const activeRoles = roles.filter(r => r.is_active), pending = invitations.filter(i => invitationStatus(i) === "pending");
    const permissionGroups = useMemo(() => permissions.filter(p => !p.is_owner_only && `${p.name} ${p.code} ${p.description ?? ""}`.toLowerCase().includes(permissionSearch.toLowerCase())).reduce<Record<string, Permission[]>>((a, p) => ((a[p.module] ??= []).push(p), a), {}), [permissions, permissionSearch]);
    const tabItems = [{ key: "all", label: "Semua" }, ...Object.entries(modules).filter(([key]) => permissions.some(p => p.module === key && !p.is_owner_only)).map(([key, label]) => ({ key, label }))];
    const roleCount = (id: string) => grants.filter(g => g.role_id === id).length;
    const effectiveCount = (m: Member) => permissions.filter(p => !p.is_owner_only).filter(p => { const o = overrides.find(x => x.membership_id === m.id && x.permission_id === p.id); return o ? o.is_allowed : grants.some(g => g.role_id === m.role_id && g.permission_id === p.id); }).length;
    const beginMember = (m: Member) => { setMemberTarget(m); setMemberRole(m.role_id ?? ""); setOverrideDraft(Object.fromEntries(overrides.filter(o => o.membership_id === m.id).map(o => [o.permission_id, o.is_allowed ? "allow" : "deny"]))); setPermissionSearch(""); setPermissionTab("all"); };
    const mode = (id: string): Mode => overrideDraft[id] ?? "inherit";
    const setMode = (id: string, v: Mode) => setOverrideDraft(c => { const n = { ...c }; if (v === "inherit")
        delete n[id];
    else
        n[id] = v; return n; });
    const effective = (id: string, rid: string | null, v: Mode) => v === "allow" || (v === "inherit" && grants.some(g => g.role_id === rid && g.permission_id === id));
    const saveMember = async () => {
        if (!memberTarget)
            return;
        setSaving(true);
        let error: any = null;
        if (memberRole !== (memberTarget.role_id ?? "")) {
            const x = await supabase.rpc("change_employee_role", { p_membership_id: memberTarget.id, p_new_role_id: memberRole, p_reason: "Perubahan melalui manajemen akses karyawan" });
            error = x.error;
        }
        if (!error) {
            const rows = overrides.filter(x => x.membership_id === memberTarget.id), before = new Map(rows.map(x => [x.permission_id, x.is_allowed]));
            for (const row of rows)
                if (!(row.permission_id in overrideDraft)) {
                    const x = await supabase.from("member_permission_overrides").delete().eq("membership_id", memberTarget.id).eq("permission_id", row.permission_id);
                    if (x.error) {
                        error = x.error;
                        break;
                    }
                }
            for (const [pid, v] of Object.entries(overrideDraft)) {
                if (v === "inherit")
                    continue;
                const allowed = v === "allow";
                if (before.get(pid) === allowed)
                    continue;
                const x = await supabase.from("member_permission_overrides").upsert({ membership_id: memberTarget.id, permission_id: pid, is_allowed: allowed, created_by: user?.id ?? null }, { onConflict: "membership_id,permission_id" });
                if (x.error) {
                    error = x.error;
                    break;
                }
            }
        }
        if (error)
            setNotice({ text: error.message, type: "error" });
        else {
            setNotice({ text: `Akses ${memberTarget.full_name} diperbarui.`, type: "success" });
            setMemberTarget(null);
            await load();
        }
        setSaving(false);
    };
    const createInvite = async () => { if (!email.trim() || !inviteRole)
        return; setSaving(true); const clean = email.trim().toLowerCase(); const { data, error } = await supabase.rpc("create_employee_invitation", { p_restaurant_id: restaurantId, p_email: clean, p_role_id: inviteRole }); const row = Array.isArray(data) ? data[0] : data; if (error || !row?.invitation_token)
        setNotice({ text: error?.message ?? "Undangan gagal dibuat.", type: "error" });
    else {
        setInviteLink(`${location.origin}/register?inviteToken=${encodeURIComponent(row.invitation_token)}&email=${encodeURIComponent(clean)}`);
        setCopied(false);
        setEmail("");
        await load();
    } setSaving(false); };
    const revoke = async (i: Invitation) => { const { error } = await supabase.rpc("revoke_employee_invitation", { p_invitation_id: i.id }); if (error)
        setNotice({ text: error.message, type: "error" });
    else {
        setNotice({ text: "Undangan dibatalkan.", type: "success" });
        await load();
    } };
    const toggleAccess = async (m: Member) => { const next = m.access_status === "enabled" ? "suspended" : "enabled"; const { error } = await supabase.rpc("set_employee_access_status", { p_membership_id: m.id, p_access_status: next, p_reason: next === "suspended" ? "Akses dinonaktifkan oleh pemilik restoran" : "Akses diaktifkan kembali oleh pemilik restoran" }); if (error)
        setNotice({ text: error.message, type: "error" });
    else {
        setNotice({ text: `Akses ${m.full_name} diperbarui.`, type: "success" });
        await load();
    } };
    const terminate = async (m: Member) => { if (!confirm(`Akhiri akses ${m.full_name} ke restoran ini?`))
        return; const { error } = await supabase.rpc("terminate_employee", { p_membership_id: m.id, p_reason: "Dikeluarkan oleh pemilik restoran" }); if (error)
        setNotice({ text: error.message, type: "error" });
    else {
        setNotice({ text: `${m.full_name} dikeluarkan.`, type: "success" });
        await load();
    } };
    const beginRole = (r?: Role) => { setRoleTarget(r ?? null); setRoleDialog(true); setRoleName(r?.name ?? ""); setRoleDescription(r?.description ?? ""); setRoleDraft(r ? grants.filter(g => g.role_id === r.id).map(g => g.permission_id) : []); setRoleSearch(""); setRoleTab("all"); };
    const saveRole = async () => {
        setSaving(true);
        let id = roleTarget?.id, error: any = null;
        if (roleTarget?.is_system) {
            const x = await supabase.from("role_permissions").delete().eq("role_id", roleTarget.id);
            error = x.error;
        }
        else if (roleTarget) {
            const x = await supabase.from("roles").update({ name: roleName.trim(), description: roleDescription.trim() || null }).eq("id", roleTarget.id);
            error = x.error;
            if (!error) {
                const y = await supabase.from("role_permissions").delete().eq("role_id", roleTarget.id);
                error = y.error;
            }
        }
        else {
            const x = await supabase.from("roles").insert({ restaurant_id: restaurantId, name: roleName.trim(), description: roleDescription.trim() || null, is_system: false, is_active: true, created_by: user?.id ?? null }).select("id").single();
            error = x.error;
            id = x.data?.id;
        }
        if (!error && id && roleDraft.length) {
            const x = await supabase.from("role_permissions").insert(roleDraft.map(permission_id => ({ role_id: id!, permission_id })));
            error = x.error;
        }
        if (error)
            setNotice({ text: error.message, type: "error" });
        else {
            setNotice({ text: roleTarget ? "Izin peran diperbarui." : "Peran dibuat.", type: "success" });
            setRoleDialog(false);
            await load();
        }
        setSaving(false);
    };
    const toggleRole = async (r: Role) => { if (r.is_active && (members.some(m => m.role_id === r.id) || pending.some(i => i.role_id === r.id))) {
        setNotice({ text: "Pindahkan karyawan dan batalkan undangan aktif sebelum menonaktifkan peran ini.", type: "error" });
        return;
    } const { error } = await supabase.from("roles").update({ is_active: !r.is_active }).eq("id", r.id); if (error)
        setNotice({ text: error.message, type: "error" });
    else {
        setNotice({ text: `Peran ${r.name} diperbarui.`, type: "success" });
        await load();
    } };
    const shownMembers = members.filter(m => `${m.full_name} ${m.email ?? ""} ${roles.find(r => r.id === m.role_id)?.name ?? ""}`.toLowerCase().includes(memberSearch.toLowerCase()));
    const { pageItems: pagedMembers, controls: memberPagination } = useListPagination(shownMembers);
    const { pageItems: pagedRoles, controls: rolePagination } = useListPagination(roles);
    const { pageItems: pagedInvitations, controls: invitationPagination } = useListPagination(invitations);
    if (loading)
        return <Box sx={{ py: 10, display: "grid", placeItems: "center" }}><CircularProgress /></Box>;
    const bannerContent = section === "team"
        ? { title: "Akses karyawan", description: "Atur anggota tim, peran, izin, dan status akses.", action: "Undang karyawan" }
        : section === "roles"
            ? { title: "Peran & izin", description: "Atur izin dasar untuk setiap jabatan di restoran.", action: "Buat peran" }
            : { title: "Undangan karyawan", description: "Pantau status undangan dan kelola tautan yang masih aktif.", action: null };
    return <Box>
  <FeedbackSnackbar open={Boolean(notice)} severity={notice?.type} message={notice?.text} onClose={() => setNotice(null)} />
  <RestaurantTabs value={section} onChange={setSection} ariaLabel="Bagian manajemen karyawan" tabs={[{ value: "team", label: `Karyawan ${members.length}` }, { value: "roles", label: `Peran & izin ${activeRoles.length}` }, { value: "invitations", label: `Undangan ${pending.length}` }]}/>
   <Card elevation={0} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: { xs: 1.75, sm: 2.25 }, my: 2.25, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)", flexWrap: { xs: "wrap", sm: "nowrap" } }}><Avatar sx={{ width: 48, height: 48, bgcolor: "#f8e8d7", color: "#a64b0b" }}>{section === "roles" ? <SecurityOutlinedIcon /> : <PeopleAltOutlinedIcon />}</Avatar><Box sx={{ flex: 1, minWidth: 160 }}><Typography variant="h5" sx={{ fontWeight: 850, color: "#29231f" }}>{bannerContent.title}</Typography><Typography variant="body2" color="text.secondary">{bannerContent.description}</Typography></Box>{bannerContent.action && <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => section === "team" ? (setInviteLink(""), setInviteOpen(true)) : beginRole()} sx={{ minHeight: 42, whiteSpace: "nowrap", ml: { xs: "auto", sm: 0 } }}>{bannerContent.action}</Button>}</Card>
   {section === "team" && <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3,minmax(0,1fr))" }, gap: 1.25, mb: 2 }}>{[{ label: "Karyawan aktif", value: members.filter(m => m.access_status === "enabled").length, icon: <PeopleAltOutlinedIcon />, color: "#b64e06", bg: "#fff3e8" }, { label: "Akses ditangguhkan", value: members.filter(m => m.access_status !== "enabled").length, icon: <PersonOffOutlinedIcon />, color: "#a83f3f", bg: "#fff0ef" }, { label: "Izin terperinci", value: permissions.filter(p => !p.is_owner_only).length, icon: <SecurityOutlinedIcon />, color: "#347654", bg: "#eaf5ef" }].map(x => <Card key={x.label} elevation={0} sx={{ border: "1px solid #ece5dd", borderRadius: 2.75 }}><CardContent sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 1.75, "&:last-child": { pb: 1.75 } }}><Avatar variant="rounded" sx={{ width: 44, height: 44, borderRadius: 2, bgcolor: x.bg, color: x.color }}>{x.icon}</Avatar><Box><Typography variant="h5" sx={{ fontWeight: 900, lineHeight: 1.1 }}>{x.value}</Typography><Typography variant="body2" color="text.secondary">{x.label}</Typography></Box></CardContent></Card>)}</Box>}
  {section === "team" && <Card elevation={0} sx={{ border: "1px solid #ece5dd", borderRadius: 3, overflow: "hidden" }}><CardContent sx={{ p: { xs: 1.5, md: 2.5 } }}><Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, mb: 2 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Tim restoran</Typography><Typography variant="body2" color="text.secondary">Buka kelola akses untuk mengatur izin satu per satu.</Typography></Box><TextField size="small" placeholder="Cari nama atau peran" value={memberSearch} onChange={e => setMemberSearch(e.target.value)} sx={{ minWidth: { sm: 260 }, "& .MuiOutlinedInput-root": { borderRadius: 2.25, bgcolor: "#fff" } }} slotProps={{ input: { startAdornment: <SearchRoundedIcon sx={{ mr: 1, color: "text.secondary" }}/> } }}/></Stack>
   {!shownMembers.length ? <Box sx={{ py: 6, textAlign: "center" }}><Avatar sx={{ mx: "auto", mb: 1, bgcolor: "#fff1e4", color: "#b64e06" }}><PeopleAltOutlinedIcon /></Avatar><Typography sx={{ fontWeight: 800 }}>{members.length ? "Tidak ada karyawan yang cocok" : "Belum ada karyawan bergabung"}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Undang anggota tim untuk mulai mengatur aksesnya.</Typography></Box> : <Stack spacing={1.25}>{pagedMembers.map(m => <Card key={m.id} variant="outlined" sx={{ borderColor: "#eee7df", borderRadius: 2.5 }}><CardContent sx={{ display: "flex", alignItems: { xs: "flex-start", md: "center" }, flexDirection: { xs: "column", md: "row" }, gap: 1.5, p: 1.75, "&:last-child": { pb: 1.75 } }}><Avatar sx={{ bgcolor: "#f7e6d5", color: "#8b4316", fontWeight: 850 }}>{m.full_name.slice(0, 1).toUpperCase()}</Avatar><Box sx={{ flexGrow: 1, minWidth: 0 }}><Typography sx={{ fontWeight: 800 }}>{m.full_name}</Typography><Typography variant="body2" color="text.secondary">{m.email ?? "Email tidak tersedia"}</Typography></Box><Chip size="small" variant="outlined" label={roles.find(r => r.id === m.role_id)?.name ?? "Belum ada peran"}/><Chip size="small" color={m.access_status === "enabled" ? "success" : "error"} label={m.access_status === "enabled" ? "Akses aktif" : "Ditangguhkan"}/><Typography variant="caption" color="text.secondary">{effectiveCount(m)} izin aktif</Typography><Button variant="contained" size="small" startIcon={<SecurityOutlinedIcon />} onClick={() => beginMember(m)}>Kelola akses</Button><IconButton title={m.access_status === "enabled" ? "Tangguhkan akses" : "Aktifkan kembali"} onClick={() => void toggleAccess(m)} color={m.access_status === "enabled" ? "warning" : "success"}><PersonOffOutlinedIcon /></IconButton><Button size="small" color="error" onClick={() => void terminate(m)}>Keluarkan</Button></CardContent></Card>)}</Stack>}{memberPagination}
  </CardContent></Card>}
  {section === "roles" && <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", xl: "minmax(300px,.8fr) minmax(0,1.2fr)" }, gap: 2 }}><Card elevation={0} sx={{ border: "1px solid #ece5dd", borderRadius: 3 }}><CardContent sx={{ p: 2.5 }}><Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 2 }}><Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Peran tim</Typography><Typography variant="body2" color="text.secondary">Izin dasar tiap jabatan.</Typography></Box></Stack><Stack spacing={1}>{pagedRoles.map(r => <Card key={r.id} variant="outlined" sx={{ borderRadius: 2.5, borderColor: "#eee7df", opacity: r.is_active ? 1 : .65 }}><CardContent sx={{ p: 1.6, "&:last-child": { pb: 1.6 } }}><Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Avatar sx={{ width: 38, height: 38, bgcolor: "#f7e6d5", color: "#8b4316" }}><SecurityOutlinedIcon /></Avatar><Box sx={{ flex: 1, minWidth: 0 }}><Typography sx={{ fontWeight: 800 }}>{r.name}</Typography><Typography variant="caption" color="text.secondary">{r.description || (r.is_system ? "Peran bawaan" : "Peran khusus")} · {roleCount(r.id)} izin</Typography></Box><Switch size="small" checked={r.is_active} onChange={() => void toggleRole(r)} slotProps={{ input: { "aria-label": `Aktifkan peran ${r.name}` } }}/></Stack><Stack direction="row" sx={{ justifyContent: "flex-end", mt: 1 }}><Button size="small" onClick={() => beginRole(r)}>Atur izin</Button></Stack></CardContent></Card>)}</Stack>{rolePagination}</CardContent></Card>
   <Card elevation={0} sx={{ border: "1px solid #ece5dd", borderRadius: 3 }}><CardContent sx={{ p: 2.5 }}><Typography variant="h6" sx={{ fontWeight: 850 }}>Cakupan akses</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Izin dirinci per modul, lalu dapat disesuaikan untuk tiap karyawan.</Typography><Stack spacing={1} sx={{ mt: 2 }}>{Object.entries(modules).filter(([key]) => permissions.some(p => p.module === key && !p.is_owner_only)).map(([key, label]) => <Stack key={key} direction="row" spacing={1.5} sx={{ p: 1.4, bgcolor: "#faf8f5", borderRadius: 2, alignItems: "center" }}><SecurityOutlinedIcon sx={{ color: "#a84b0a" }}/><Typography sx={{ flex: 1, fontWeight: 750 }}>{label}</Typography><Chip size="small" label={`${permissions.filter(p => p.module === key && !p.is_owner_only).length} izin`}/></Stack>)}</Stack><Alert severity="info" sx={{ mt: 2 }}>Izin khusus pemilik dikunci oleh sistem dan tidak dapat diberikan kepada karyawan.</Alert></CardContent></Card></Box>}
  {section === "invitations" && <Card elevation={0} sx={{ border: "1px solid #ece5dd", borderRadius: 3 }}><CardContent sx={{ p: { xs: 1.5, md: 2.5 } }}><Typography variant="h6" sx={{ fontWeight: 850, mb: 2 }}>Undangan karyawan</Typography>{!invitations.length ? <Typography color="text.secondary">Belum ada undangan.</Typography> : <Stack spacing={1}>{pagedInvitations.map(i => { const s = invitationStatus(i); return <Stack key={i.id} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", p: 1.5, border: "1px solid #eee7df", borderRadius: 2 }}><Box><Typography sx={{ fontWeight: 750 }}>{i.email}</Typography><Typography variant="caption" color="text.secondary">{roles.find(r => r.id === i.role_id)?.name ?? "Peran"} · berlaku sampai {new Date(i.expires_at).toLocaleDateString("id-ID")}</Typography></Box><Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Chip size="small" color={s === "pending" ? "warning" : s === "accepted" ? "success" : "default"} label={s === "pending" ? "Menunggu" : s === "accepted" ? "Diterima" : s === "revoked" ? "Dibatalkan" : "Kedaluwarsa"}/>{s === "pending" && <Button size="small" color="error" onClick={() => void revoke(i)}>Batalkan</Button>}</Stack></Stack>; })}</Stack>}{invitationPagination}</CardContent></Card>}
  <Dialog open={inviteOpen} onClose={() => !saving && setInviteOpen(false)} fullWidth maxWidth="sm" slotProps={{ paper: { sx: { borderRadius: 3.5, overflow: "hidden" } } }}><DialogTitle component="div" sx={{ p: 2.5, background: "linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)", borderBottom: "1px solid #eee7df" }}><Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}><Avatar variant="rounded" sx={{ bgcolor: "#f8e8d7", color: "#a64b0b", borderRadius: 2 }}><PeopleAltOutlinedIcon /></Avatar><Box><Typography variant="h6" sx={{ fontWeight: 900 }}>{inviteLink ? "Undangan siap dibagikan" : "Undang karyawan"}</Typography><Typography variant="body2" color="text.secondary">{inviteLink ? "Bagikan tautan agar karyawan dapat bergabung." : "Masukkan email dan pilih peran untuk anggota baru."}</Typography></Box></Stack></DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 2.25 }}>{inviteLink ? <><Alert severity="success">Tautan berlaku 72 jam dan hanya ditampilkan sekali.</Alert><TextField multiline minRows={3} fullWidth value={inviteLink} slotProps={{ input: { readOnly: true } }}/><Button variant="outlined" startIcon={<ContentCopyRoundedIcon />} onClick={() => { void navigator.clipboard.writeText(inviteLink); setCopied(true); }}>{copied ? "Tautan tersalin" : "Salin tautan undangan"}</Button></> : <><TextField label="Email karyawan" type="email" required value={email} onChange={e => setEmail(e.target.value)}/><FormControl fullWidth><InputLabel id="inv-role">Peran karyawan</InputLabel><Select labelId="inv-role" value={inviteRole} label="Peran karyawan" onChange={e => setInviteRole(e.target.value)}>{activeRoles.map(r => <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>)}</Select></FormControl><Alert severity="info">Buat tautan undangan lalu bagikan. Email belum dikirim otomatis.</Alert></>}</Stack></DialogContent><DialogActions sx={{px:2.5,pb:2.25}}>{inviteLink ? <Button onClick={() => setInviteOpen(false)}>Selesai</Button> : <><Button onClick={() => setInviteOpen(false)}>Batal</Button><Button variant="contained" onClick={() => void createInvite()} disabled={saving || !email.trim() || !inviteRole} sx={{borderRadius:2,bgcolor:"#a64b0b","&:hover":{bgcolor:"#883d0a"}}}>{saving ? "Membuat..." : "Buat undangan"}</Button></>}</DialogActions></Dialog>
  <Dialog open={Boolean(memberTarget)} onClose={() => !saving && setMemberTarget(null)} fullWidth maxWidth="md" slotProps={{ paper: { sx: { borderRadius: 3.5, maxHeight: "92vh", overflow: "hidden" } } }}><DialogTitle component="div" sx={{p:2.5,background:"linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)",borderBottom:"1px solid #eee7df"}}><Stack direction="row" spacing={1.25} sx={{alignItems:"center"}}><Avatar variant="rounded" sx={{bgcolor:"#f8e8d7",color:"#a64b0b",borderRadius:2}}><SecurityOutlinedIcon/></Avatar><Box><Typography variant="h6" sx={{fontWeight:900}}>Kelola akses · {memberTarget?.full_name}</Typography><Typography variant="body2" color="text.secondary">Atur peran dasar dan izin khusus karyawan ini.</Typography></Box></Stack></DialogTitle><DialogContent dividers sx={{ p: { xs: 2, md: 3 } }}>{memberTarget && <Stack spacing={2}><Card variant="outlined" sx={{ borderRadius: 2.5 }}><CardContent sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 1.7, "&:last-child": { pb: 1.7 } }}><Avatar>{memberTarget.full_name.slice(0, 1)}</Avatar><Box sx={{ flex: 1 }}><Typography sx={{ fontWeight: 800 }}>{memberTarget.full_name}</Typography><Typography variant="body2" color="text.secondary">{memberTarget.email}</Typography></Box><Chip size="small" color={memberTarget.access_status === "enabled" ? "success" : "error"} label={memberTarget.access_status === "enabled" ? "Akses aktif" : "Ditangguhkan"}/></CardContent></Card>
   <FormControl fullWidth><InputLabel id="member-role">Peran dasar</InputLabel><Select labelId="member-role" value={memberRole} label="Peran dasar" disabled={memberTarget.access_status !== "enabled"} onChange={e => setMemberRole(e.target.value)}>{activeRoles.map(r => <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>)}</Select></FormControl>{memberTarget.access_status !== "enabled" && <Alert severity="warning">Akses ditangguhkan. Aktifkan karyawan untuk mengubah perannya; override izin tetap dapat diatur.</Alert>}
   <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}><Typography sx={{ fontWeight: 850 }}>Izin per modul</Typography><TextField size="small" placeholder="Cari izin" value={permissionSearch} onChange={e => setPermissionSearch(e.target.value)} slotProps={{ input: { startAdornment: <SearchRoundedIcon sx={{ mr: 1, color: "text.secondary" }}/> } }}/></Stack>
   <Tabs value={permissionTab} onChange={(_, v) => setPermissionTab(v)} variant="scrollable" scrollButtons="auto" sx={{ borderBottom: "1px solid #eee7df", minHeight: 42 }}>{tabItems.map(t => <Tab key={t.key} value={t.key} label={t.label} sx={{ textTransform: "none", fontWeight: 750, minHeight: 42 }}/>)}</Tabs>
   {Object.entries(permissionGroups).filter(([key]) => permissionTab === "all" || permissionTab === key).map(([key, list]) => <Box key={key}><Typography variant="subtitle1" sx={{ fontWeight: 850, mb: 1 }}>{modules[key] ?? key}</Typography><Stack spacing={.8}>{list.map(p => { const v = mode(p.id), inherited = grants.some(g => g.role_id === memberRole && g.permission_id === p.id), allowed = effective(p.id, memberRole, v); return <Card key={p.id} variant="outlined" sx={{ borderRadius: 2, borderColor: v === "allow" ? "#b9ddc1" : v === "deny" ? "#edc1bd" : "#eee7df", bgcolor: v === "allow" ? "#f4fbf5" : v === "deny" ? "#fff8f7" : "#fff" }}><CardContent sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, p: 1.25, "&:last-child": { pb: 1.25 } }}><Box sx={{ flex: 1, minWidth: 180 }}><Typography sx={{ fontWeight: 750 }}>{humanize(p)}</Typography>{p.description && <Typography variant="caption" color="text.secondary">{p.description}</Typography>}</Box><Chip size="small" variant="outlined" label={inherited ? "Dari peran: aktif" : "Dari peran: nonaktif"}/><FormControl size="small" sx={{ width: 145 }}><Select value={v} onChange={e => setMode(p.id, e.target.value as Mode)} aria-label={`Izin ${humanize(p)}`}><MenuItem value="inherit">Ikuti peran</MenuItem><MenuItem value="allow">Izinkan</MenuItem><MenuItem value="deny">Tolak</MenuItem></Select></FormControl><Chip size="small" color={allowed ? "success" : "default"} label={allowed ? "Efektif: ya" : "Efektif: tidak"}/></CardContent></Card>; })}</Stack></Box>)}{!Object.keys(permissionGroups).length && <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>Izin tidak ditemukan.</Typography>}
  </Stack>}</DialogContent><DialogActions sx={{ p: 2 }}><Button onClick={() => setMemberTarget(null)}>Batal</Button><Button variant="contained" disabled={saving} onClick={() => void saveMember()}>{saving ? "Menyimpan..." : "Simpan akses"}</Button></DialogActions></Dialog>
  <Dialog open={roleDialog} onClose={() => !saving && setRoleDialog(false)} fullWidth maxWidth="md" slotProps={{ paper: { sx: { borderRadius: 3.5, maxHeight: "92vh", overflow: "hidden" } } }}><DialogTitle component="div" sx={{p:2.5,background:"linear-gradient(120deg,#fffaf3 0%,#f4e4d2 100%)",borderBottom:"1px solid #eee7df"}}><Stack direction="row" spacing={1.25} sx={{alignItems:"center"}}><Avatar variant="rounded" sx={{bgcolor:"#f8e8d7",color:"#a64b0b",borderRadius:2}}><SecurityOutlinedIcon/></Avatar><Box><Typography variant="h6" sx={{fontWeight:900}}>{roleTarget ? `Atur izin · ${roleTarget.name}` : "Buat peran baru"}</Typography><Typography variant="body2" color="text.secondary">Pilih izin dasar. Hak pemilik tetap dikunci oleh sistem.</Typography></Box></Stack></DialogTitle><DialogContent dividers sx={{ p: { xs: 2, md: 3 } }}><Stack spacing={2}>{!roleTarget?.is_system && <><TextField fullWidth required label="Nama peran" value={roleName} onChange={e => setRoleName(e.target.value)}/><TextField fullWidth label="Deskripsi" value={roleDescription} onChange={e => setRoleDescription(e.target.value)}/></>}<Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "space-between" }}><Typography sx={{ fontWeight: 850 }}>Pilih izin ({roleDraft.length})</Typography><TextField size="small" placeholder="Cari izin" value={roleSearch} onChange={e => setRoleSearch(e.target.value)}/></Stack><Tabs value={roleTab} onChange={(_, v) => setRoleTab(v)} variant="scrollable" scrollButtons="auto">{tabItems.map(t => <Tab key={t.key} value={t.key} label={t.label} sx={{ textTransform: "none", fontWeight: 750 }}/>)}</Tabs>{Object.entries(permissions.filter(p => !p.is_owner_only && `${p.name} ${p.code} ${p.description ?? ""}`.toLowerCase().includes(roleSearch.toLowerCase())).reduce<Record<string, Permission[]>>((a, p) => ((a[p.module] ??= []).push(p), a), {})).filter(([key]) => roleTab === "all" || roleTab === key).map(([key, list]) => <Box key={key}><Typography variant="subtitle1" sx={{ fontWeight: 850, mb: 1 }}>{modules[key] ?? key}</Typography><Stack spacing={.7}>{list.map(p => <Stack key={p.id} direction="row" spacing={1} sx={{ alignItems: "center", p: 1.2, border: "1px solid #eee7df", borderRadius: 2 }}><Box sx={{ flex: 1 }}><Typography sx={{ fontWeight: 750 }}>{humanize(p)}</Typography>{p.description && <Typography variant="caption" color="text.secondary">{p.description}</Typography>}</Box><Switch checked={roleDraft.includes(p.id)} onChange={() => setRoleDraft(c => c.includes(p.id) ? c.filter(id => id !== p.id) : [...c, p.id])} slotProps={{ input: { "aria-label": `Izin ${humanize(p)}` } }}/></Stack>)}</Stack></Box>)}</Stack></DialogContent><DialogActions sx={{ p: 2 }}><Button onClick={() => setRoleDialog(false)}>Batal</Button><Button variant="contained" disabled={saving || (!roleTarget?.is_system && !roleName.trim())} onClick={() => void saveRole()}>{saving ? "Menyimpan..." : "Simpan peran"}</Button></DialogActions></Dialog>
 </Box>;
};
export default RestaurantTeam;
