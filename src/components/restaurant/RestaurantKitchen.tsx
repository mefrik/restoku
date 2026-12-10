import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import FeedbackSnackbar from "../common/FeedbackSnackbar";
import { closestCenter, DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import {
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import LunchDiningRoundedIcon from "@mui/icons-material/LunchDiningRounded";
import SoupKitchenRoundedIcon from "@mui/icons-material/SoupKitchenRounded";
import RoomServiceRoundedIcon from "@mui/icons-material/RoomServiceRounded";
import DoneAllRoundedIcon from "@mui/icons-material/DoneAllRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import { supabase } from "../../lib/supabase";

type TicketLine = {
  restaurant_id: string;
  order_id: string;
  order_number: string;
  order_status: string;
  service_type: string;
  table_name: string | null;
  customer_name?: string | null;
  order_created_at: string;
  order_item_id: string;
  kitchen_batch_number: number;
  item_created_at: string;
  menu_item_name: string;
  category_name?: string | null;
  quantity: number;
  item_notes: string | null;
  packaging_details: { packaging_name: string; quantity: number; unit_price: number }[];
  variant_names: string[];
  addon_names: string[];
  order_note: string | null;
  kitchen_station_name: string | null;
  latest_kitchen_status: string | null;
  status_updated_at: string | null;
};
type Ticket = {
  id: string;
  key: string;
  number: string;
  batchNumber: number;
  orderStatus: string;
  batchCreatedAt: string;
  status: string;
  type: string;
  table: string | null;
  customerName: string | null;
  orderNote: string | null;
  createdAt: string;
  latestUpdate: string | null;
  lines: TicketLine[];
};
type KitchenColumn = {
  statuses: string[];
  dropStatus: string;
  title: string;
  color: "warning" | "info" | "primary" | "success";
  action: string;
  emptyMessage: string;
  emptyDescription: string;
  accent: string;
  surface: string;
  border: string;
  icon: ReactNode;
};

const columns: KitchenColumn[] = [
  { statuses: ["pending", "confirmed"], dropStatus: "confirmed", title: "Siap dimasak", color: "info", action: "Masak", emptyMessage: "Belum ada menu siap dimasak", emptyDescription: "Menu baru akan muncul di sini saat pesanan masuk.", accent: "#9d5a67", surface: "#fbf1f3", border: "#e8cad0", icon: <LunchDiningRoundedIcon /> },
  { statuses: ["preparing"], dropStatus: "preparing", title: "Sedang disiapkan", color: "primary", action: "Sajikan", emptyMessage: "Belum ada menu yang sedang disiapkan", emptyDescription: "Menu yang sedang dikerjakan akan tampil di sini.", accent: "#4e7c9b", surface: "#eef7fc", border: "#c9e0ed", icon: <SoupKitchenRoundedIcon /> },
  { statuses: ["ready"], dropStatus: "ready", title: "Siap disajikan", color: "success", action: "Antar", emptyMessage: "Belum ada menu siap disajikan", emptyDescription: "Menu yang selesai dimasak akan menunggu di sini.", accent: "#a18419", surface: "#fffbea", border: "#f0e5a6", icon: <RoomServiceRoundedIcon /> },
  { statuses: ["served"], dropStatus: "served", title: "Sudah disajikan", color: "success", action: "", emptyMessage: "Belum ada menu yang disajikan hari ini", emptyDescription: "Menu akan tercatat di sini setelah diserahkan ke pelanggan.", accent: "#3f7f6d", surface: "#eff9f4", border: "#cce8d9", icon: <DoneAllRoundedIcon /> },
];

const isDrinkLine = (line: TicketLine) => /minum|drink|beverage|kopi|coffee|teh|tea|jus|juice|soda|latte|smoothie/i.test(`${line.category_name ?? ""} ${line.menu_item_name}`);

const DraggableKitchenTicket = ({ id, disabled, children }: { id: string; disabled: boolean; children: ReactNode }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id, disabled });
  return (
    <Box
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onPointerDownCapture={(event) => {
        const interactive = (event.target as HTMLElement).closest("button, a, input, select, textarea, [role='button']");
        if (interactive && interactive !== event.currentTarget) event.stopPropagation();
      }}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      sx={{ minWidth: 0, opacity: isDragging ? .25 : 1, zIndex: isDragging ? 10 : 1, position: "relative", cursor: disabled ? "default" : isDragging ? "grabbing" : "grab", touchAction: "none" }}
    >{children}</Box>
  );
};

const KitchenDropZone = ({ id, children }: { id: string; children: ReactNode }) => {
  const { isOver, setNodeRef } = useDroppable({ id, data: { status: id } });
  return <Box ref={setNodeRef} sx={{ minWidth: 0, borderRadius: 3, outline: isOver ? "2px dashed #b45309" : "2px solid transparent", outlineOffset: 2, transition: "outline-color 140ms ease" }}>{children}</Box>;
};

const RestaurantKitchen = ({ restaurantId }: { restaurantId: string }) => {
  const [rows, setRows] = useState<TicketLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [activeDragWidth, setActiveDragWidth] = useState(380);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from("v_kitchen_display")
      .select("restaurant_id, order_id, order_number, order_status, service_type, table_name, order_created_at, order_item_id, menu_item_name, quantity, item_notes, kitchen_station_name, latest_kitchen_status, status_updated_at, kitchen_batch_number, item_created_at")
      .eq("restaurant_id", restaurantId)
      .in("order_status", ["pending", "confirmed", "preparing", "ready", "completed"])
      .order("order_created_at", { ascending: true });

    if (queryError) {
      setError(queryError.message);
    } else {
      const baseRows = data ?? [];
      const itemIds = [...new Set(baseRows.map((line) => line.order_item_id))];
      const orderIds = [...new Set(baseRows.map((line) => line.order_id))];
      const [{ data: variantRows, error: variantError }, { data: addonRows, error: addonError }, { data: packagingRows, error: packagingError }, { data: orderRows, error: orderError }, { data: menuRows, error: menuError }, { data: categoryRows, error: categoryError }] = itemIds.length ? await Promise.all([
        supabase.from("order_item_variants").select("order_item_id, variant_name").eq("restaurant_id", restaurantId).in("order_item_id", itemIds),
        supabase.from("order_item_addons").select("order_item_id, addon_name").eq("restaurant_id", restaurantId).in("order_item_id", itemIds),
        supabase.from("order_item_packaging").select("order_item_id, packaging_name, quantity, unit_price").eq("restaurant_id", restaurantId).in("order_item_id", itemIds),
        supabase.from("orders").select("id, notes, customer_name").eq("restaurant_id", restaurantId).in("id", orderIds),
        supabase.from("menu_items").select("name, category_id").eq("restaurant_id", restaurantId),
        supabase.from("menu_categories").select("id, name").eq("restaurant_id", restaurantId),
      ]) : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
      const variantsByItem = new Map<string, string[]>();
      (variantRows ?? []).forEach((variant) => variantsByItem.set(variant.order_item_id, [...(variantsByItem.get(variant.order_item_id) ?? []), variant.variant_name]));
      const addonsByItem = new Map<string, string[]>();
      (addonRows ?? []).forEach((addon) => addonsByItem.set(addon.order_item_id, [...(addonsByItem.get(addon.order_item_id) ?? []), addon.addon_name]));
      const packagingByItem = new Map<string, { packaging_name: string; quantity: number; unit_price: number }[]>();
      (packagingRows ?? []).forEach((packageRow) => packagingByItem.set(packageRow.order_item_id, [...(packagingByItem.get(packageRow.order_item_id) ?? []), { packaging_name: packageRow.packaging_name, quantity: Number(packageRow.quantity), unit_price: Number(packageRow.unit_price) }]));
      const notesByOrder = new Map((orderRows ?? []).map((order) => [order.id, order.notes]));
      const customerNamesByOrder = new Map((orderRows ?? []).map((order) => [order.id, order.customer_name]));
      const categoriesById = new Map((categoryRows ?? []).map((category) => [category.id, category.name]));
      const categoryByMenuName = new Map((menuRows ?? []).map((item) => [item.name.trim().toLocaleLowerCase("id-ID"), categoriesById.get(item.category_id) ?? null]));
      setError(variantError?.message ?? addonError?.message ?? packagingError?.message ?? orderError?.message ?? menuError?.message ?? categoryError?.message ?? "");
      setRows(baseRows.map((line) => ({ ...line, customer_name: customerNamesByOrder.get(line.order_id) ?? null, category_name: categoryByMenuName.get(line.menu_item_name.trim().toLocaleLowerCase("id-ID")) ?? null, variant_names: variantsByItem.get(line.order_item_id) ?? [], addon_names: addonsByItem.get(line.order_item_id) ?? [], packaging_details: packagingByItem.get(line.order_item_id) ?? [], order_note: notesByOrder.get(line.order_id) ?? null })));
    }
    setLoading(false);
  }, [restaurantId]);

  useEffect(() => {
    void load();
    const channel = supabase
      .channel(`kitchen-${restaurantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurantId}` }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "order_kitchen_events", filter: `restaurant_id=eq.${restaurantId}` }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "order_item_packaging", filter: `restaurant_id=eq.${restaurantId}` }, () => void load())
      .subscribe();
    const fallback = window.setInterval(() => void load(), 30000);
    return () => {
      window.clearInterval(fallback);
      void supabase.removeChannel(channel);
    };
  }, [load, restaurantId]);

  const tickets = useMemo(() => {
    const grouped = new Map<string, Ticket>();
    rows.forEach((line) => {
      const batchNumber = Number(line.kitchen_batch_number ?? 1);
      const key = `${line.order_id}:${batchNumber}`;
      const current = grouped.get(key);
      if (current) current.lines.push(line);
      else grouped.set(key, {
        id: line.order_id,
        key,
        number: line.order_number,
        batchNumber,
        orderStatus: line.order_status,
        batchCreatedAt: line.item_created_at,
        status: line.order_status,
        type: line.service_type,
        table: line.table_name,
        customerName: line.customer_name ?? null,
        orderNote: line.order_note,
        createdAt: line.order_created_at,
        latestUpdate: line.status_updated_at,
        lines: [line],
      });
    });
    return [...grouped.values()].map((ticket) => {
      const statuses = ticket.lines.map((line) => line.latest_kitchen_status);
      if (statuses.length && statuses.every((status) => status === "served")) return { ...ticket, status: "served" };
      if (ticket.batchNumber === 1 && ticket.orderStatus === "completed") {
        if (statuses.length && statuses.every((status) => status === "ready" || status === "served") && statuses.some((status) => status === "ready")) return { ...ticket, status: "ready" };
        if (statuses.some((status) => status === "started")) return { ...ticket, status: "preparing" };
        if (statuses.some((status) => status === "queued" || status === "accepted" || status === "recalled")) return { ...ticket, status: "confirmed" };
        return { ...ticket, status: "served" };
      }
      if (ticket.batchNumber === 1) return ticket;
      if (statuses.some((status) => status === "queued" || status === "accepted" || status === "recalled")) return { ...ticket, status: "confirmed" };
      if (statuses.length && statuses.every((status) => status === "ready")) return { ...ticket, status: "ready" };
      if (statuses.some((status) => status === "started")) return { ...ticket, status: "preparing" };
      return ticket;
    }).sort((a, b) => new Date(a.batchNumber === 1 ? a.createdAt : a.batchCreatedAt).getTime() - new Date(b.batchNumber === 1 ? b.createdAt : b.batchCreatedAt).getTime());
  }, [rows]);

  const visibleTickets = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("id-ID");
    if (!query) return tickets;
    return tickets.filter((ticket) => [
      ticket.number,
      ticket.table ?? "",
      ticket.orderNote ?? "",
      ticket.type === "takeaway" ? "takeaway bawa pulang" : "dine in makan di tempat",
      ...ticket.lines.map((line) => line.menu_item_name),
    ].join(" ").toLocaleLowerCase("id-ID").includes(query));
  }, [search, tickets]);

  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over) return;
    const ticket = tickets.find((entry) => entry.key === String(active.id));
    const target = String(over.data.current?.status ?? "");
    if (!ticket) return;
    const stageRank: Record<string, number> = { pending: 0, confirmed: 0, preparing: 1, ready: 2, served: 3 };
    const currentRank = stageRank[ticket.status];
    const targetRank = stageRank[target];
    if (targetRank === undefined || currentRank === undefined || targetRank === currentRank) return;

    setBusyId(ticket.id);
    setError("");
    let actionError: string | null = null;
    const callEvent = async (line: TicketLine, eventType: string) => {
      const { error: rpcError } = await supabase.rpc("record_order_kitchen_event", {
        p_order_id: ticket.id,
        p_order_item_id: line.order_item_id,
        p_event_type: eventType,
        p_notes: null,
      });
      if (rpcError) actionError = rpcError.message;
      return !rpcError;
    };

    if (targetRank < currentRank) {
      const { error: revertError } = await supabase.rpc("revert_order_kitchen_batch_to_stage", {
        p_order_id: ticket.id,
        p_batch_number: ticket.batchNumber,
        p_target_stage: target,
      });
      if (revertError) actionError = revertError.message;
    } else if (ticket.batchNumber === 1 && ticket.orderStatus !== "completed") {
      let orderStage = ticket.orderStatus;
      if (orderStage === "pending") {
        const { error: confirmError } = await supabase.rpc("confirm_order", { p_order_id: ticket.id });
        if (confirmError) actionError = confirmError.message;
        else orderStage = "confirmed";
      }
      if (!actionError && targetRank >= 1 && ["confirmed", "pending"].includes(orderStage)) {
        const { error: startError } = await supabase.rpc("start_order_preparation", { p_order_id: ticket.id });
        if (startError) actionError = startError.message;
        else orderStage = "preparing";
      }
      if (!actionError && targetRank >= 2 && orderStage === "preparing") {
        const { error: readyError } = await supabase.rpc("mark_order_ready", { p_order_id: ticket.id });
        if (readyError) actionError = readyError.message;
      }
    }

    if (!actionError && targetRank > currentRank) {
      const targetEventRank: Record<string, number> = { queued: -1, accepted: 0, recalled: 0, started: 1, ready: 2, served: 3 };
      const events = ["accepted", "started", "ready", "served"];
      for (const line of ticket.lines) {
        let rank = targetEventRank[line.latest_kitchen_status ?? "queued"] ?? -1;
        for (const event of events) {
          const eventRank = targetEventRank[event];
          if (eventRank <= rank || eventRank > targetRank) continue;
          if (!(await callEvent(line, event))) break;
          rank = eventRank;
        }
        if (actionError) break;
      }
    }
    setBusyId("");
    if (actionError) setError(actionError);
    await load();
  };

  const advanceTicket = (ticket: Ticket) => {
    const target: Record<string, string> = { pending: "preparing", confirmed: "preparing", preparing: "ready", ready: "served" };
    const next = target[ticket.status];
    if (!next) return;
    void handleDragEnd({ active: { id: ticket.key }, over: { data: { current: { status: next } } } } as unknown as DragEndEvent);
  };
  const elapsed = (createdAt: string) => Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000));
  const activeTicketCount = visibleTickets.filter((ticket) => ticket.status !== "served").length;
  const activeDragTicket = tickets.find((ticket) => ticket.key === activeDragId);
  const activeDragColumn = activeDragTicket ? columns.find((column) => column.statuses.includes(activeDragTicket.status)) : undefined;

  return (
    <Box>
      <Card elevation={0} sx={{ mb: 2.25, border: "1px solid #eee7df", borderRadius: 3, background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)" }}>
        <CardContent sx={{ px: { xs: 1.25, sm: 1.5 }, py: { xs: 1.1, sm: 1.25 }, "&:last-child": { pb: { xs: 1.1, sm: 1.25 } }, display: "flex", alignItems: "center" }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ width: "100%", alignItems: "center", justifyContent: "space-between" }}>
            <TextField fullWidth value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nomor pesanan, menu, atau meja" slotProps={{ input: { startAdornment: <SearchRoundedIcon sx={{ mr: 1, color: "#8b7764" }} /> } }} sx={{ maxWidth: 560, "& .MuiOutlinedInput-root": { minHeight: 42, borderRadius: 2.5, bgcolor: "rgba(255,255,255,.82)" } }} />
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <Chip variant="outlined" label={`${activeTicketCount} antrean aktif`} sx={{ height: 38, px: 1, bgcolor: "rgba(255,255,255,.72)", borderColor: "#e6d7c7", fontSize: 16, fontWeight: 850, "& .MuiChip-label": { px: 1.25 } }} />
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <FeedbackSnackbar open={Boolean(error)} severity="error" message={error} onClose={() => setError("")} />
      {loading ? (
        <Box sx={{ py: 10, display: "grid", placeItems: "center" }}><CircularProgress sx={{ color: "#a64b0b" }} /></Box>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={(event) => { setActiveDragId(String(event.active.id)); setActiveDragWidth(event.active.rect.current.initial?.width ?? 380); }} onDragCancel={() => setActiveDragId(null)} onDragEnd={(event) => { setActiveDragId(null); void handleDragEnd(event); }}>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))", xl: "repeat(4, minmax(0, 1fr))" }, gap: 1.75, alignItems: "start" }}>
          {columns.map((column) => {
            const columnTickets = visibleTickets.filter((ticket) => column.statuses.includes(ticket.status));
            return (
              <KitchenDropZone key={column.title} id={column.dropStatus}>
              <Card key={column.title} elevation={0} sx={{ minHeight: 340, border: `1px solid ${column.border}`, borderRadius: 3, bgcolor: "#fff", overflow: "hidden", boxShadow: "0 8px 24px rgba(64,45,28,.045)" }}>
                <Box sx={{ height: 5, background: `linear-gradient(90deg, ${column.accent}, ${column.border})` }} />
                <CardContent sx={{ p: 1.5 }}>
                  <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", p: 1, mb: 1.4, borderRadius: 2.25, bgcolor: column.surface, border: `1px solid ${column.border}` }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
                      <Avatar sx={{ width: 36, height: 36, bgcolor: column.accent, color: "#fff", boxShadow: `0 4px 10px ${column.accent}33` }}>{column.icon}</Avatar>
                      <Typography sx={{ fontSize: 14, lineHeight: 1.2, fontWeight: 900, color: "#302922" }}>{column.title}</Typography>
                    </Stack>
                    <Chip label={columnTickets.length} sx={{ minWidth: 38, height: 34, bgcolor: column.accent, color: "#fff", fontSize: 16, fontWeight: 900, borderRadius: 2 }} />
                  </Stack>
                  {!columnTickets.length ? (
                    <Box sx={{ mt: 2, minHeight: 180, px: 1.5, display: "grid", placeContent: "center", textAlign: "center", border: "1px dashed #e3d8cb", borderRadius: 2.5, bgcolor: "rgba(255,255,255,.55)" }}>
                      <Avatar sx={{ mx: "auto", mb: 1, bgcolor: column.surface, color: column.accent }}>{column.icon}</Avatar>
                      <Typography variant="body2" sx={{ fontWeight: 750, color: "#54483d" }}>{column.emptyMessage}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ mt: .5 }}>{column.emptyDescription}</Typography>
                    </Box>
                  ) : (
                    <Stack spacing={1.25}>
                      {columnTickets.map((ticket) => {
                        const ticketTime = ticket.batchNumber === 1 ? ticket.createdAt : ticket.batchCreatedAt;
                        const waitingMinutes = elapsed(ticketTime);
                        const orderedLines = [...ticket.lines].sort((a, b) => Number(isDrinkLine(a)) - Number(isDrinkLine(b)) || a.menu_item_name.localeCompare(b.menu_item_name, "id-ID"));
                        return (
                          <DraggableKitchenTicket key={ticket.key} id={ticket.key} disabled={false}>
                          <Card elevation={0} sx={{ border: "1px solid #eee4d8", borderLeft: `4px solid ${column.accent}`, borderRadius: 2.5, bgcolor: "#fff", boxShadow: "0 6px 20px rgba(68,48,28,.06)", transition: "box-shadow 160ms ease, transform 160ms ease", "&:hover": { boxShadow: "0 10px 26px rgba(68,48,28,.1)", transform: "translateY(-1px)" } }}>
                            <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
                              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start", gap: 1, mb: 1.1 }}>
                                <Box sx={{ minWidth: 0 }}>
                                  <Stack direction="row" spacing={.75} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                                    <Typography sx={{ fontSize: 14, lineHeight: 1.25, fontWeight: 900, color: "#26221e", overflowWrap: "anywhere" }}>{ticket.number}</Typography>
                                  </Stack>
                                  <Stack direction="row" spacing={.65} sx={{ mt: .45, alignItems: "center", flexWrap: "wrap" }}>
                                    <Chip size="small" label={ticket.batchNumber === 1 ? "Pesanan awal" : `Tambahan #${ticket.batchNumber - 1}`} sx={{ height: 21, bgcolor: "#fff3e5", color: "#8b4513", fontSize: 10, fontWeight: 800 }} />
                                    <Typography variant="caption" color="text.secondary">{ticket.table ? `Meja ${ticket.table}` : ticket.type === "takeaway" ? ticket.customerName?.trim() || "Pelanggan" : "Makan di tempat"}</Typography>
                                  </Stack>
                                </Box>
                                <Stack spacing={.5} sx={{ alignItems: "flex-end", flexShrink: 0 }}>
                                  <Chip size="small" icon={<AccessTimeRoundedIcon />} color={waitingMinutes > 20 ? "error" : "default"} label={`${waitingMinutes} mnt`} sx={{ height: 25, fontWeight: 800, bgcolor: waitingMinutes > 20 ? undefined : "#f7f3ee", color: waitingMinutes > 20 ? undefined : "#685d52", "& .MuiChip-icon": { color: "inherit", fontSize: 16 } }} />
                                  <Chip size="small" label={ticket.type === "takeaway" ? "Takeaway" : "Dine In"} sx={{ height: 29, px: .35, bgcolor: ticket.type === "takeaway" ? "#fff4dc" : "#eaf5ef", color: ticket.type === "takeaway" ? "#8a6414" : "#3f7056", fontSize: 12, fontWeight: 900, "& .MuiChip-label": { px: 1.1 } }} />
                                </Stack>
                              </Stack>

                              <Divider sx={{ mb: .6, borderColor: "#f1ebe4" }} />
                              <Box sx={{ mb: 1, px: 1, py: .75, borderRadius: 1.5, bgcolor: "#f8f6f2" }}>
                                <Typography variant="caption" sx={{ display: "block", color: "#766b5f", fontWeight: 750 }}>Catatan pesanan</Typography>
                                <Typography variant="body2" sx={{ color: ticket.orderNote?.trim() ? "#40372f" : "#897f75", fontStyle: ticket.orderNote?.trim() ? "normal" : "italic", overflowWrap: "anywhere" }}>{ticket.orderNote?.trim() || "-"}</Typography>
                              </Box>
                              <Stack divider={<Divider flexItem sx={{ borderColor: "#f3eee8" }} />}>
                                {orderedLines.map((line, index) => {
                                  const group = isDrinkLine(line) ? "Minuman" : "Makanan";
                                  const previousGroup = index > 0 && isDrinkLine(orderedLines[index - 1]) ? "Minuman" : "Makanan";
                                  return (
                                    <Box key={line.order_item_id}>
                                      {(index === 0 || group !== previousGroup) && <Stack direction="row" spacing={1} sx={{ alignItems: "center", py: .8 }}><Divider sx={{ flex: 1, borderColor: column.border }} /><Typography variant="overline" sx={{ color: column.accent, fontSize: 10, lineHeight: 1, fontWeight: 900, letterSpacing: .7 }}>{group}</Typography><Divider sx={{ flex: 1, borderColor: column.border }} /></Stack>}
                                      <Box sx={{ py: 1.05 }}>
                                      <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
                                        <Avatar variant="rounded" sx={{ width: "auto", minWidth: 38, height: 34, px: .65, borderRadius: 1.5, bgcolor: "#f8e8d7", color: "#a64b0b", fontSize: 13, fontWeight: 900 }}>{Number(line.quantity).toLocaleString("id-ID")}x</Avatar>
                                        <Box sx={{ minWidth: 0, flex: 1 }}>
                                          <Stack direction="row" spacing={.7} sx={{ alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap" }}>
                                            <Typography variant="body2" sx={{ fontWeight: 800, color: "#302922", lineHeight: 1.4 }}>{line.menu_item_name}</Typography>
                                          </Stack>
                                          {line.variant_names.length > 0 && <Typography variant="caption" sx={{ display: "block", mt: .3, color: "#8b4b19", fontWeight: 700 }}>Varian: {line.variant_names.join(", ")}</Typography>}
                                          {line.addon_names.length > 0 && <Box sx={{ mt: .3 }}><Typography variant="caption" sx={{ display: "block", color: activeDragColumn?.accent, fontWeight: 800 }}>Add-on:</Typography><Stack spacing={.1}>{line.addon_names.map((addonName, addonIndex) => <Typography key={`${line.order_item_id}-addon-${addonIndex}`} variant="caption" sx={{ display: "block", color: activeDragColumn?.accent, lineHeight: 1.35 }}>- {addonName}</Typography>)}</Stack></Box>}
                                          {line.service_type === "takeaway" && line.packaging_details.length > 0 && <Box sx={{ mt: .45, px: .8, py: .55, borderRadius: 1.5, bgcolor: "#fff8e8", color: "#745817" }}><Typography variant="caption" sx={{ display: "block", fontWeight: 850 }}>Kemasan takeaway</Typography><Stack spacing={.1}>{line.packaging_details.map((component, packageIndex) => <Typography key={`${line.order_item_id}-packaging-${packageIndex}`} variant="caption" sx={{ display: "block", lineHeight: 1.35 }}>- {component.packaging_name} · siapkan {Number(line.quantity) * Number(component.quantity)} unit · {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(component.quantity) * Number(component.unit_price))}/porsi</Typography>)}</Stack></Box>}
                                          {line.kitchen_station_name && <Typography variant="caption" color="text.secondary">{line.kitchen_station_name}</Typography>}
                                          {line.item_notes && <Box sx={{ mt: .65, px: 1, py: .6, borderRadius: 1.5, bgcolor: "#fff7ed", color: "#9a4d0d", fontSize: 12, lineHeight: 1.4 }}>Catatan: {line.item_notes}</Box>}
                                        </Box>
                                      </Stack>
                                      </Box>
                                    </Box>
                                  );
                                })}
                              </Stack>

                              {ticket.status !== "served" && <Button fullWidth size="small" variant="contained" startIcon={column.icon} onClick={() => advanceTicket(ticket)} disabled={busyId === ticket.id} sx={{ mt: .85, minHeight: 44, borderRadius: 2, bgcolor: column.accent, color: "#fff", fontWeight: 850, boxShadow: "none", "&:hover": { bgcolor: column.accent, filter: "brightness(.92)", boxShadow: "none" } }}>{busyId === ticket.id ? "Memperbarui…" : column.action}</Button>}
                            </CardContent>
                          </Card>
                          </DraggableKitchenTicket>
                        );
                      })}
                    </Stack>
                  )}
                </CardContent>
              </Card>
              </KitchenDropZone>
            );
          })}
        </Box>
        {createPortal(<DragOverlay zIndex={2000} dropAnimation={null}>
          {activeDragTicket ? <Card elevation={0} sx={{ width: `min(${activeDragWidth}px, calc(100vw - 24px))`, maxHeight: "calc(100vh - 24px)", overflowY: "auto", border: "1px solid #e9d9c7", borderLeft: `4px solid ${activeDragColumn?.accent ?? "#a64b0b"}`, borderRadius: 2.75, bgcolor: "#fff", boxShadow: "0 24px 60px rgba(36,25,15,.32)", pointerEvents: "none" }}>
            <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start", gap: 1, mb: 1.1 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontSize: 14, lineHeight: 1.25, fontWeight: 900, color: "#26221e", overflowWrap: "anywhere" }}>{activeDragTicket.number}</Typography>
                  <Stack direction="row" spacing={.65} sx={{ mt: .45, alignItems: "center", flexWrap: "wrap" }}>
                    <Chip size="small" label={activeDragTicket.batchNumber === 1 ? "Pesanan awal" : `Tambahan #${activeDragTicket.batchNumber - 1}`} sx={{ height: 21, bgcolor: "#fff3e5", color: "#8b4513", fontSize: 10, fontWeight: 800 }} />
                    <Typography variant="caption" color="text.secondary">{activeDragTicket.table ? `Meja ${activeDragTicket.table}` : activeDragTicket.type === "takeaway" ? activeDragTicket.customerName?.trim() || "Pelanggan" : "Makan di tempat"}</Typography>
                  </Stack>
                </Box>
                <Stack spacing={.5} sx={{ alignItems: "flex-end", flexShrink: 0 }}>
                  <Chip size="small" icon={<AccessTimeRoundedIcon />} label={`${elapsed(activeDragTicket.batchNumber === 1 ? activeDragTicket.createdAt : activeDragTicket.batchCreatedAt)} mnt`} sx={{ height: 25, fontWeight: 800, bgcolor: "#f7f3ee", color: "#685d52", "& .MuiChip-icon": { color: "inherit", fontSize: 16 } }} />
                  <Chip size="small" label={activeDragTicket.type === "takeaway" ? "Takeaway" : "Dine In"} sx={{ height: 29, px: .35, bgcolor: activeDragTicket.type === "takeaway" ? "#fff4dc" : "#eaf5ef", color: activeDragTicket.type === "takeaway" ? "#8a6414" : "#3f7056", fontSize: 12, fontWeight: 900, "& .MuiChip-label": { px: 1.1 } }} />
                </Stack>
              </Stack>
              <Divider sx={{ mb: .6, borderColor: "#f1ebe4" }} />
              <Box sx={{ mb: 1, px: 1, py: .75, borderRadius: 1.5, bgcolor: "#f8f6f2" }}>
                <Typography variant="caption" sx={{ display: "block", color: "#766b5f", fontWeight: 750 }}>Catatan pesanan</Typography>
                <Typography variant="body2" sx={{ color: activeDragTicket.orderNote?.trim() ? "#40372f" : "#897f75", fontStyle: activeDragTicket.orderNote?.trim() ? "normal" : "italic", overflowWrap: "anywhere" }}>{activeDragTicket.orderNote?.trim() || "-"}</Typography>
              </Box>
              <Stack divider={<Divider flexItem sx={{ borderColor: "#f3eee8" }} />}>
                {[...activeDragTicket.lines].sort((a, b) => Number(isDrinkLine(a)) - Number(isDrinkLine(b)) || a.menu_item_name.localeCompare(b.menu_item_name, "id-ID")).map((line, index, orderedLines) => {
                  const group = isDrinkLine(line) ? "Minuman" : "Makanan";
                  const previousGroup = index > 0 && isDrinkLine(orderedLines[index - 1]) ? "Minuman" : "Makanan";
                  return <Box key={line.order_item_id} sx={{ py: 1.05 }}>
                    {(index === 0 || group !== previousGroup) && <Stack direction="row" spacing={1} sx={{ alignItems: "center", py: .4 }}><Divider sx={{ flex: 1, borderColor: activeDragColumn?.border }} /><Typography variant="overline" sx={{ color: activeDragColumn?.accent, fontSize: 10, lineHeight: 1, fontWeight: 900, letterSpacing: .7 }}>{group}</Typography><Divider sx={{ flex: 1, borderColor: activeDragColumn?.border }} /></Stack>}
                    <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
                      <Avatar variant="rounded" sx={{ width: "auto", minWidth: 38, height: 34, px: .65, borderRadius: 1.5, bgcolor: "#f8e8d7", color: "#a64b0b", fontSize: 13, fontWeight: 900 }}>{Number(line.quantity).toLocaleString("id-ID")}x</Avatar>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 800, color: "#302922", lineHeight: 1.4 }}>{line.menu_item_name}</Typography>
                        {line.variant_names.length > 0 && <Typography variant="caption" sx={{ display: "block", mt: .3, color: "#8b4b19", fontWeight: 700 }}>Varian: {line.variant_names.join(", ")}</Typography>}
                        {line.addon_names.length > 0 && <Box sx={{ mt: .3 }}><Typography variant="caption" sx={{ display: "block", color: activeDragColumn?.accent, fontWeight: 800 }}>Add-on:</Typography><Stack spacing={.1}>{line.addon_names.map((addonName, addonIndex) => <Typography key={`${line.order_item_id}-addon-${addonIndex}`} variant="caption" sx={{ display: "block", color: activeDragColumn?.accent, lineHeight: 1.35 }}>- {addonName}</Typography>)}</Stack></Box>}
                        {line.service_type === "takeaway" && line.packaging_details.length > 0 && <Box sx={{ mt: .45, px: .8, py: .55, borderRadius: 1.5, bgcolor: "#fff8e8", color: "#745817" }}><Typography variant="caption" sx={{ display: "block", fontWeight: 850 }}>Kemasan takeaway</Typography><Stack spacing={.1}>{line.packaging_details.map((component, packageIndex) => <Typography key={`${line.order_item_id}-packaging-${packageIndex}`} variant="caption" sx={{ display: "block", lineHeight: 1.35 }}>- {component.packaging_name} · siapkan {Number(line.quantity) * Number(component.quantity)} unit · {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(component.quantity) * Number(component.unit_price))}/porsi</Typography>)}</Stack></Box>}
                        {line.kitchen_station_name && <Typography variant="caption" color="text.secondary">{line.kitchen_station_name}</Typography>}
                        {line.item_notes && <Box sx={{ mt: .65, px: 1, py: .6, borderRadius: 1.5, bgcolor: "#fff7ed", color: "#9a4d0d", fontSize: 12, lineHeight: 1.4 }}>Catatan: {line.item_notes}</Box>}
                      </Box>
                    </Stack>
                  </Box>;
                })}
              </Stack>
              {activeDragTicket.status !== "served" && <Button fullWidth size="small" variant="contained" startIcon={activeDragColumn?.icon} sx={{ mt: .85, minHeight: 44, borderRadius: 2, bgcolor: activeDragColumn?.accent ?? "#a64b0b", color: "#fff", fontWeight: 850, boxShadow: "none" }}>{activeDragColumn?.action}</Button>}
            </CardContent>
          </Card> : null}
        </DragOverlay>, document.body)}
        </DndContext>
      )}
    </Box>
  );
};

export default RestaurantKitchen;

