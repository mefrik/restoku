import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from "react";
import {
  Alert,
  Autocomplete,
  Avatar,
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  CardActionArea,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Checkbox,
  Divider,
  Drawer,
  FormControl,
  Fab,
  IconButton,
  InputLabel,
  MenuItem,
  Portal,
  Select,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import RemoveRoundedIcon from "@mui/icons-material/RemoveRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import RestaurantRoundedIcon from "@mui/icons-material/RestaurantRounded";
import LocalCafeRoundedIcon from "@mui/icons-material/LocalCafeRounded";
import ShoppingBagOutlinedIcon from "@mui/icons-material/ShoppingBagOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import LunchDiningRoundedIcon from "@mui/icons-material/LunchDiningRounded";
import SoupKitchenRoundedIcon from "@mui/icons-material/SoupKitchenRounded";
import RoomServiceRoundedIcon from "@mui/icons-material/RoomServiceRounded";
import DoneAllRoundedIcon from "@mui/icons-material/DoneAllRounded";
import HourglassTopRoundedIcon from "@mui/icons-material/HourglassTopRounded";
import CancelRoundedIcon from "@mui/icons-material/CancelRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import Slide, { type SlideProps } from "@mui/material/Slide";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../contexts/AuthContext";
import { useListPagination } from "../common/useListPagination";
import FeedbackSnackbar from "../common/FeedbackSnackbar";
import { submitOnEnter } from "../common/submitOnEnter";
import { sortDiningTables, type TableSortMode } from "../../lib/diningTableSort";
import {
  getOfflineOrders,
  isOfflineNetworkError,
  OFFLINE_QUEUE_CHANGED_EVENT,
  OFFLINE_ORDER_SYNCED_EVENT,
  getOfflineCatalog,
  removeOfflineOrder,
  saveOfflineCatalog,
  saveOfflineOrder,
  updateOfflineCatalog,
  type OfflineOrderDraft,
} from "../../lib/offlineOrders";

const CartDrawerSlide = (props: SlideProps) => (
  <Slide {...props} direction="left" />
);

type MenuProduct = {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  image_url: string | null;
  base_price: number;
  is_available: boolean;
  is_active: boolean;
};
type Category = { id: string; name: string };
type MenuVariant = {
  id: string;
  name: string;
  price: number;
  is_default: boolean;
  image_url: string | null;
};
type AddonOption = { id: string; name: string; price_delta: number };
type RecipeIngredient = { inventory_item_id: string; name: string; menu_variant_id: string | null; quantity_change: number };
type TakeawayPackaging = {
  menu_item_id: string;
  inventory_item_id: string;
  packaging_name: string;
  quantity: number;
  unit_price: number;
};
type TakeawayPackagingShortage = {
  menu_item_id: string;
  menu_item_name: string;
  inventory_item_id: string | null;
  packaging_name: string;
  required_quantity: number;
  available_quantity: number;
};
type AddonGroup = {
  id: string;
  name: string;
  min_selections: number;
  max_selections: number;
  options: AddonOption[];
};
type DiningTable = { id: string; table_name: string; area_name: string | null; created_at?: string | null };
type TaxConfig = {
  id: string;
  name: string;
  rate: number;
  is_inclusive: boolean;
  is_default: boolean;
  is_active: boolean;
};
type ChargeConfig = {
  id: string;
  name: string;
  charge_type: "percentage" | "fixed";
  charge_value: number;
  is_default: boolean;
  is_active: boolean;
};
type PosCatalogSnapshot = {
  products: MenuProduct[];
  packaging: TakeawayPackaging[];
  categories: Category[];
  tables: DiningTable[];
  settings: {
    require_table_for_dine_in: boolean | null;
    rounding_increment: number | null;
    enabled_payment_methods: string[] | null;
    cash_received_suggestions: number[] | null;
    table_sort_mode?: TableSortMode | null;
  } | null;
  tax: TaxConfig | null;
  charge: ChargeConfig | null;
  options?: Record<string, {
    variants: MenuVariant[];
    addons: AddonGroup[];
    ingredients: RecipeIngredient[];
    stockOptions: Array<{ option_type: string; option_id: string; is_available: boolean }>;
  }>;
  capacities?: Record<string, number>;
};
const PAYMENT_METHOD_OPTIONS = [
  ["cash", "Tunai"],
  ["bank_transfer", "Transfer"],
  ["qris", "QRIS"],
  ["e_wallet", "E-wallet"],
  ["cryptocurrency", "Cryptocurrency"],
] as const;
const DEFAULT_CASH_SUGGESTIONS = [20000, 50000, 100000];
type CartLine = {
  key: string;
  item: MenuProduct;
  quantity: number;
  variantId: string | null;
  variantName: string | null;
  unitPrice: number;
  addons: AddonOption[];
  notes: string;
  excludedIngredientIds: string[];
};
const getPosCustomerDraft = (restaurantId: string) => {
  if (typeof window === "undefined") return { tableId: "", customerName: "" };
  try {
    const stored = window.sessionStorage.getItem(`restoku:pos-customer:${restaurantId}`);
    if (!stored) return { tableId: "", customerName: "" };
    const parsed = JSON.parse(stored) as { tableId?: unknown; customerName?: unknown };
    return {
      tableId: typeof parsed.tableId === "string" ? parsed.tableId : "",
      customerName: typeof parsed.customerName === "string" ? parsed.customerName : "",
    };
  } catch {
    return { tableId: "", customerName: "" };
  }
};
type OrderRow = {
  id: string;
  order_number: string;
  service_order_number: string;
  invoice_number?: string | null;
  order_status: string;
  service_type: string;
  table_name: string | null;
  table_id?: string | null;
  customer_name: string | null;
  subtotal: number;
  discount_amount?: number;
  tax_amount?: number;
  tax_rate_snapshot?: number | null;
  service_charge?: number;
  cancellation_reason?: string | null;
  cancelled_at?: string | null;
  total_amount: number;
  created_at: string;
  paid_at?: string | null;
  notes: string | null;
  paid_amount?: number;
  cash_received_amount?: number;
  change_amount?: number;
  has_cash_payment?: boolean;
  payment_methods?: string[];
  payment_details?: { method: string; amount: number }[];
  created_by?: string | null;
  created_by_name?: string | null;
  qr_session_id?: string | null;
  order_source?: "cashier" | "waiter" | "qr";
};
type OrderItemRow = {
  id: string;
  menu_item_id: string | null;
  image_url?: string | null;
  menu_item_name: string;
  quantity: number;
  unit_price: number;
  notes: string | null;
  kitchen_batch_number: number;
  created_at: string;
  kitchen_status: string | null;
  variants: { variant_name: string; quantity: number; unit_price: number }[];
  addons: {
    addon_name: string;
    quantity: number;
    unit_price: number;
    notes: string | null;
  }[];
  packaging: {
    packaging_name: string;
    quantity: number;
    unit_price: number;
  }[];
};
type CancellationReason = { id: string; name: string };
type OrderItemProgress = {
  id: string;
  menu_item_name: string;
  quantity: number;
  kitchen_status: string | null;
};
type ItemProgressStyle = {
  label: string;
  color: string;
  background: string;
  border: string;
  icon: ReactElement;
};
type PrintTicket = {
  kind: "kitchen" | "bill";
  restaurantName: string;
  restaurantAddress: string | null;
  restaurantPhone: string | null;
  orderNumber: string;
  orderStatusLabel?: string;
  cancellationReason?: string | null;
  invoiceNumber: string | null;
  customerName: string;
  serviceType: string;
  tableName: string | null;
  createdAt: string;
  paidAt?: string | null;
  createdByName?: string | null;
  notes: string | null;
  receiptImageUrl?: string | null;
  receiptHeader?: string | null;
  receiptFooter?: string | null;
  subtotal?: number;
  discountAmount?: number;
  taxLabel?: string;
  taxAmount?: number;
  serviceLabel?: string;
  serviceAmount?: number;
  roundingAmount?: number;
  totalAmount: number;
  paidAmount?: number;
  paymentSummary?: string | null;
  paymentDetails?: { method: string; amount: number }[];
  cashReceived?: number | null;
  changeAmount?: number | null;
  lines: {
    quantity: number;
    name: string;
    details: string[];
    notes: string | null;
    lineTotal?: number;
  }[];
};

const rupiah = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
const formatCashInput = (value: string) => {
  const digits = value.replace(/\D/g, "");
  return digits ? `Rp. ${Number(digits).toLocaleString("id-ID")}` : "";
};

const PrintTicketView = ({ ticket }: { ticket: PrintTicket }) => (
  <>
    <style>{`.restaurant-print-ticket{display:none}@media print{@page{margin:3mm}html,body{margin:0!important;padding:0!important;background:#fff!important}body *{visibility:hidden!important}.restaurant-print-ticket,.restaurant-print-ticket *{visibility:visible!important}.restaurant-print-ticket{display:block!important;position:absolute!important;left:0!important;top:0!important;width:100%!important;box-sizing:border-box!important;margin:0!important;padding:1mm!important;color:#111!important;background:#fff!important;font:10pt/1.35 Arial,Helvetica,sans-serif!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.restaurant-print-ticket *{box-sizing:border-box!important}}`}</style>
    <Box
      className="restaurant-print-ticket"
      sx={{
        display: "none",
        color: "#111",
        fontFamily: "Arial, Helvetica, sans-serif",
      }}
    >
      {ticket.kind === "bill" && ticket.receiptImageUrl && (
        <Box
          component="img"
          src={ticket.receiptImageUrl}
          alt="Logo restoran"
          sx={{
            display: "block",
            width: "62%",
            maxHeight: 64,
            objectFit: "contain",
            mx: "auto",
            mb: 1,
          }}
        />
      )}
      <Typography
        align="center"
        sx={{
          fontFamily: "inherit",
          fontWeight: 900,
          fontSize: 17,
          lineHeight: 1.2,
        }}
      >
        {ticket.restaurantName}
      </Typography>
      {ticket.restaurantAddress && (
        <Typography align="center" sx={{ fontFamily: "inherit", fontSize: 10 }}>
          {ticket.restaurantAddress}
        </Typography>
      )}
      {ticket.restaurantPhone && (
        <Typography align="center" sx={{ fontFamily: "inherit", fontSize: 10 }}>
          Tel. {ticket.restaurantPhone}
        </Typography>
      )}
      {ticket.kind === "bill" && ticket.receiptHeader && (
        <Typography
          align="center"
          sx={{
            fontFamily: "inherit",
            fontSize: 10,
            mt: 0.75,
            whiteSpace: "pre-wrap",
          }}
        >
          {ticket.receiptHeader}
        </Typography>
      )}
      <Box sx={{ borderTop: "1px dashed #111", my: 1 }} />
      <Typography
        align="center"
        sx={{ fontFamily: "inherit", fontWeight: 900, fontSize: 13 }}
      >
        {ticket.kind === "bill"
          ? "STRUK PEMBAYARAN"
          : "TIKET PESANAN · DAPUR / WAITER"}
      </Typography>
      <Typography sx={{ fontFamily: "inherit", mt: 0.75 }}>
        Order: {ticket.orderNumber}
      </Typography>
      {ticket.kind === "bill" && ticket.invoiceNumber && (
        <Typography sx={{ fontFamily: "inherit" }}>
          Invoice: {ticket.invoiceNumber}
        </Typography>
      )}
      {ticket.kind === "bill" && ticket.orderStatusLabel === "Dibatalkan" && (
        <Typography sx={{ fontFamily: "inherit", fontWeight: 900 }}>
          DIBATALKAN
          {ticket.cancellationReason ? ` · ${ticket.cancellationReason}` : ""}
        </Typography>
      )}
      <Typography sx={{ fontFamily: "inherit" }}>
        {new Intl.DateTimeFormat("id-ID", {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(ticket.createdAt))}
      </Typography>
      {ticket.kind === "bill" && ticket.paidAt && (
        <Typography sx={{ fontFamily: "inherit" }}>
          Dibayar:{" "}
          {new Intl.DateTimeFormat("id-ID", {
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(ticket.paidAt))}
        </Typography>
      )}
      <Typography sx={{ fontFamily: "inherit" }}>
        Layanan: {ticket.serviceType === "takeaway" ? "Takeaway" : "Dine In"}
        {ticket.tableName ? ` · Meja ${ticket.tableName}` : ""}
      </Typography>
      <Typography sx={{ fontFamily: "inherit" }}>
        Pelanggan: {ticket.customerName || "Pelanggan"}
      </Typography>
      {ticket.createdByName && (
        <Typography sx={{ fontFamily: "inherit" }}>
          Dilayani: {ticket.createdByName}
        </Typography>
      )}
      <Box sx={{ borderTop: "1px dashed #111", my: 1 }} />
      {ticket.lines.map((line, index) => (
        <Box
          key={`${line.name}-${index}`}
          sx={{ mb: 0.9, breakInside: "avoid" }}
        >
          {(() => {
            const variants = line.details
              .filter((detail) => detail.startsWith("Varian: "))
              .map((detail) => detail.slice("Varian: ".length));
            const displayName = variants.length
              ? `${line.name} - ${variants.join(", ")}`
              : line.name;
            const visibleDetails = line.details.filter(
              (detail) => !detail.startsWith("Varian: "),
            );
            return <>
          <Stack
            direction="row"
            sx={{
              justifyContent: "space-between",
              gap: 1,
              alignItems: "flex-start",
            }}
          >
            <Typography
              sx={{ fontFamily: "inherit", fontWeight: 750, flex: 1 }}
            >
              {line.quantity} × {displayName}
            </Typography>
            {ticket.kind === "bill" && line.lineTotal != null && (
              <Typography
                sx={{
                  fontFamily: "inherit",
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                }}
              >
                {rupiah(line.lineTotal)}
              </Typography>
            )}
          </Stack>
          {visibleDetails.map((detail, detailIndex) => (
            <Typography
              key={`${detail}-${detailIndex}`}
              sx={{ pl: 1, fontFamily: "inherit", fontSize: ticket.kind === "kitchen" && detail.startsWith("Add-on: ") ? 14 : 10, fontWeight: ticket.kind === "kitchen" && detail.startsWith("Add-on: ") ? 900 : 400, lineHeight: ticket.kind === "kitchen" && detail.startsWith("Add-on: ") ? 1.25 : 1.35 }}
            >
              - {detail}
            </Typography>
          ))}
          {line.notes && (
            <Typography sx={{ pl: 1, fontFamily: "inherit", fontSize: 10 }}>
              Catatan: {line.notes}
            </Typography>
          )}
            </>;
          })()}
        </Box>
      ))}
      {ticket.notes && (
        <Typography sx={{ fontFamily: "inherit", fontSize: 10 }}>
          Catatan order: {ticket.notes}
        </Typography>
      )}
      {ticket.kind === "bill" && (
        <>
          <Box sx={{ borderTop: "1px dashed #111", my: 1 }} />
          <Stack spacing={0.25}>
            <Stack
              direction="row"
              sx={{ justifyContent: "space-between", gap: 1 }}
            >
              <Typography sx={{ fontFamily: "inherit" }}>Subtotal</Typography>
              <Typography sx={{ fontFamily: "inherit" }}>
                {rupiah(Number(ticket.subtotal ?? 0))}
              </Typography>
            </Stack>
            {Number(ticket.discountAmount ?? 0) > 0 && (
              <Stack
                direction="row"
                sx={{ justifyContent: "space-between", gap: 1 }}
              >
                <Typography sx={{ fontFamily: "inherit" }}>Diskon</Typography>
                <Typography sx={{ fontFamily: "inherit" }}>
                  −{rupiah(Number(ticket.discountAmount))}
                </Typography>
              </Stack>
            )}
            {Number(ticket.taxAmount ?? 0) > 0 && (
              <Stack
                direction="row"
                sx={{ justifyContent: "space-between", gap: 1 }}
              >
                <Typography sx={{ fontFamily: "inherit" }}>
                  {ticket.taxLabel || "Pajak"}
                </Typography>
                <Typography sx={{ fontFamily: "inherit" }}>
                  {rupiah(Number(ticket.taxAmount))}
                </Typography>
              </Stack>
            )}
            {Number(ticket.serviceAmount ?? 0) > 0 && (
              <Stack
                direction="row"
                sx={{ justifyContent: "space-between", gap: 1 }}
              >
                <Typography sx={{ fontFamily: "inherit" }}>
                  {ticket.serviceLabel || "Biaya layanan"}
                </Typography>
                <Typography sx={{ fontFamily: "inherit" }}>
                  {rupiah(Number(ticket.serviceAmount))}
                </Typography>
              </Stack>
            )}
            {Number(ticket.roundingAmount ?? 0) !== 0 && (
              <Stack
                direction="row"
                sx={{ justifyContent: "space-between", gap: 1 }}
              >
                <Typography sx={{ fontFamily: "inherit" }}>
                  Pembulatan
                </Typography>
                <Typography sx={{ fontFamily: "inherit" }}>
                  {rupiah(Number(ticket.roundingAmount))}
                </Typography>
              </Stack>
            )}
            <Box sx={{ borderTop: "1px solid #111", my: 0.5 }} />
            <Stack
              direction="row"
              sx={{ justifyContent: "space-between", gap: 1 }}
            >
              <Typography sx={{ fontFamily: "inherit", fontWeight: 900 }}>
                TOTAL
              </Typography>
              <Typography sx={{ fontFamily: "inherit", fontWeight: 900 }}>
                {rupiah(ticket.totalAmount)}
              </Typography>
            </Stack>
            {ticket.paidAmount != null && (
              <Stack
                direction="row"
                sx={{ justifyContent: "space-between", gap: 1 }}
              >
                <Typography sx={{ fontFamily: "inherit" }}>Dibayar</Typography>
                <Typography sx={{ fontFamily: "inherit" }}>
                  {rupiah(ticket.paidAmount)}
                </Typography>
              </Stack>
            )}
            {ticket.paymentDetails?.length
              ? ticket.paymentDetails.map((payment, index) => (
                  <Stack
                    key={`${payment.method}-${index}`}
                    direction="row"
                    sx={{ justifyContent: "space-between", gap: 1 }}
                  >
                    <Typography sx={{ fontFamily: "inherit" }}>
                      {payment.method}
                    </Typography>
                    <Typography
                      sx={{ fontFamily: "inherit", textAlign: "right" }}
                    >
                      {rupiah(payment.amount)}
                    </Typography>
                  </Stack>
                ))
              : ticket.paymentSummary && (
                  <Stack
                    direction="row"
                    sx={{ justifyContent: "space-between", gap: 1 }}
                  >
                    <Typography sx={{ fontFamily: "inherit" }}>
                      Metode
                    </Typography>
                    <Typography
                      sx={{ fontFamily: "inherit", textAlign: "right" }}
                    >
                      {ticket.paymentSummary}
                    </Typography>
                  </Stack>
                )}
            {ticket.paidAmount != null &&
              ticket.paidAmount < ticket.totalAmount && (
                <Stack
                  direction="row"
                  sx={{ justifyContent: "space-between", gap: 1 }}
                >
                  <Typography sx={{ fontFamily: "inherit", fontWeight: 750 }}>
                    Sisa tagihan
                  </Typography>
                  <Typography sx={{ fontFamily: "inherit", fontWeight: 750 }}>
                    {rupiah(ticket.totalAmount - ticket.paidAmount)}
                  </Typography>
                </Stack>
              )}
            {ticket.cashReceived != null && (
              <Stack
                direction="row"
                sx={{ justifyContent: "space-between", gap: 1 }}
              >
                <Typography sx={{ fontFamily: "inherit" }}>
                  Uang diterima
                </Typography>
                <Typography sx={{ fontFamily: "inherit" }}>
                  {rupiah(ticket.cashReceived)}
                </Typography>
              </Stack>
            )}
            {ticket.changeAmount != null && (
              <Stack
                direction="row"
                sx={{ justifyContent: "space-between", gap: 1 }}
              >
                <Typography sx={{ fontFamily: "inherit" }}>
                  Kembalian
                </Typography>
                <Typography sx={{ fontFamily: "inherit" }}>
                  {rupiah(ticket.changeAmount)}
                </Typography>
              </Stack>
            )}
          </Stack>
        </>
      )}
      <Box sx={{ borderTop: "1px dashed #111", my: 1 }} />
      <Typography
        align="center"
        sx={{
          fontFamily: "inherit",
          mt: 0.75,
          fontSize: 10,
          whiteSpace: "pre-wrap",
        }}
      >
        {ticket.kind === "bill"
          ? ticket.receiptFooter || "Terima kasih atas kunjungan Anda."
          : "Salinan untuk dapur / waiter"}
      </Typography>
    </Box>
  </>
);

const statusLabels: Record<string, string> = {
  draft: "Menunggu konfirmasi",
  pending: "Menunggu konfirmasi",
  confirmed: "Dikonfirmasi",
  preparing: "Disiapkan",
  ready: "Siap diantar",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};
const statusColors: Record<
  string,
  "default" | "warning" | "info" | "success" | "error"
> = {
  draft: "default",
  pending: "warning",
  confirmed: "info",
  preparing: "info",
  ready: "success",
  completed: "success",
  cancelled: "error",
};
const orderPaymentDisplay = (order: Pick<OrderRow, "order_status" | "total_amount" | "paid_amount">) => {
  const paidAmount = Number(order.paid_amount ?? 0);
  const totalAmount = Number(order.total_amount ?? 0);
  if (order.order_status === "cancelled")
    return paidAmount > 0
      ? { label: "Ada pembayaran", color: "warning" as const }
      : { label: "Tidak ditagih", color: "default" as const };
  if (paidAmount >= totalAmount && paidAmount > 0)
    return { label: "Lunas", color: "success" as const };
  if (paidAmount > 0)
    return { label: "Dibayar sebagian", color: "warning" as const };
  return { label: "Belum dibayar", color: "error" as const };
};
const orderEmptyStateCopy: Record<
  string,
  { title: string; description: string }
> = {
  all: {
    title: "Belum ada pesanan",
    description:
      "Pesanan baru dari kasir, waiter, atau QR akan muncul di sini.",
  },
  awaiting_payment: {
    title: "Belum ada transaksi menunggu pembayaran",
    description: "Pesanan yang belum lunas akan muncul di tab ini.",
  },
  completed: {
    title: "Belum ada transaksi selesai",
    description: "Transaksi yang sudah lunas akan tampil di sini.",
  },
  cancelled: {
    title: "Belum ada pesanan dibatalkan",
    description: "Pesanan yang dibatalkan akan tercatat di sini.",
  },
  confirmed: {
    title: "Belum ada menu siap dimasak",
    description: "Pesanan yang siap masuk dapur akan muncul di sini.",
  },
  preparing: {
    title: "Belum ada menu sedang disiapkan",
    description: "Menu yang sedang diproses dapur akan muncul di sini.",
  },
  ready: {
    title: "Belum ada menu siap disajikan",
    description: "Menu yang siap diantar ke pelanggan akan muncul di sini.",
  },
  served: {
    title: "Belum ada pesanan yang sudah disajikan",
    description:
      "Pesanan dengan menu yang sudah disajikan akan muncul di sini.",
  },
};
const itemProgressStyles = {
  cooking: {
    color: "#9d5a67",
    background: "#fbf1f3",
    border: "#e8cad0",
    icon: <LunchDiningRoundedIcon sx={{ fontSize: 16 }} />,
  },
  preparing: {
    color: "#4e7c9b",
    background: "#eef7fc",
    border: "#c9e0ed",
    icon: <SoupKitchenRoundedIcon sx={{ fontSize: 16 }} />,
  },
  ready: {
    color: "#8b7115",
    background: "#fffbea",
    border: "#f0e5a6",
    icon: <RoomServiceRoundedIcon sx={{ fontSize: 16 }} />,
  },
  served: {
    color: "#3f7f6d",
    background: "#eff9f4",
    border: "#cce8d9",
    icon: <DoneAllRoundedIcon sx={{ fontSize: 16 }} />,
  },
  waiting: {
    color: "#8a6414",
    background: "#fff8e5",
    border: "#f2df9c",
    icon: <HourglassTopRoundedIcon sx={{ fontSize: 16 }} />,
  },
  cancelled: {
    color: "#a83f45",
    background: "#fff1f1",
    border: "#f0c7c9",
    icon: <CancelRoundedIcon sx={{ fontSize: 16 }} />,
  },
};
const itemProgressStatus = (
  order: OrderRow,
  kitchenStatus: string | null,
): ItemProgressStyle & { label: string } => {
  if (order.order_status === "cancelled")
    return { label: "Dibatalkan", ...itemProgressStyles.cancelled };
  if (kitchenStatus === "served")
    return { label: "Sudah disajikan", ...itemProgressStyles.served };
  if (kitchenStatus === "queued" || kitchenStatus === "accepted")
    return { label: "Siap dimasak", ...itemProgressStyles.cooking };
  if (kitchenStatus === "started")
    return { label: "Sedang disiapkan", ...itemProgressStyles.preparing };
  if (kitchenStatus === "ready")
    return { label: "Siap disajikan", ...itemProgressStyles.ready };
  if (kitchenStatus === "recalled")
    return { label: "Kembali ke dapur", ...itemProgressStyles.cooking };
  if (order.order_status === "ready")
    return { label: "Siap disajikan", ...itemProgressStyles.ready };
  if (order.order_status === "preparing")
    return { label: "Sedang disiapkan", ...itemProgressStyles.preparing };
  if (
    order.order_status === "confirmed" ||
    (order.order_status === "pending" && order.order_source !== "qr")
  )
    return { label: "Siap dimasak", ...itemProgressStyles.cooking };
  if (order.order_status === "pending" && order.order_source === "qr")
    return { label: "Menunggu konfirmasi", ...itemProgressStyles.waiting };
  return { label: "Menunggu diproses", ...itemProgressStyles.waiting };
};
const OrderItemStatusChip = ({
  order,
  kitchenStatus,
}: {
  order: OrderRow;
  kitchenStatus: string | null;
}) => {
  const progress = itemProgressStatus(order, kitchenStatus);
  return (
    <Chip
      size="small"
      icon={progress.icon}
      label={progress.label}
      sx={{
        height: 23,
        bgcolor: progress.background,
        color: progress.color,
        border: `1px solid ${progress.border}`,
        fontWeight: 750,
        "& .MuiChip-icon": { color: progress.color, ml: 0.65 },
      }}
    />
  );
};
const orderStatusDisplay = (
  order: OrderRow,
): {
  label: string;
  color: "default" | "warning" | "info" | "success" | "error";
} => {
  if (order.order_status === "cancelled")
    return { label: statusLabels.cancelled, color: "error" };
  if (order.order_status === "pending" && order.order_source === "qr")
    return { label: "Menunggu konfirmasi QR", color: "warning" };
  if (Number(order.paid_amount ?? 0) >= Number(order.total_amount))
    return { label: "Selesai", color: "success" };
  if (
    order.service_type === "dine_in" &&
    Number(order.paid_amount ?? 0) < Number(order.total_amount)
  )
    return { label: "Menunggu Pembayaran", color: "warning" };
  return {
    label: statusLabels[order.order_status] ?? order.order_status,
    color: statusColors[order.order_status] ?? "default",
  };
};
const nextStatus: Record<string, string> = {
  pending: "confirmed",
  confirmed: "preparing",
  preparing: "ready",
};
const nextLabel: Record<string, string> = {
  pending: "Konfirmasi & kirim ke dapur",
  confirmed: "Mulai disiapkan",
  preparing: "Tandai siap",
};

interface RestaurantOperationsProps {
  restaurantId: string;
  mode: "pos" | "orders";
  operationalMode: "modern" | "conventional";
  restaurantName: string;
  restaurantAddress: string | null;
  restaurantCity: string | null;
  restaurantPhone: string | null;
}

const RestaurantOperations = ({
  restaurantId,
  mode,
  operationalMode,
  restaurantName,
  restaurantAddress,
  restaurantCity,
  restaurantPhone,
}: RestaurantOperationsProps) => {
  const { user } = useAuth();
  const [products, setProducts] = useState<MenuProduct[]>([]);
  const [takeawayPackaging, setTakeawayPackaging] = useState<TakeawayPackaging[]>([]);
  const [takeawayPackagingShortages, setTakeawayPackagingShortages] = useState<TakeawayPackagingShortage[]>([]);
  const [takeawayPackagingChecking, setTakeawayPackagingChecking] = useState(false);
  const [takeawayPackagingCheckError, setTakeawayPackagingCheckError] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [orderTableLabelsById, setOrderTableLabelsById] = useState<
    Record<string, string>
  >({});
  const [requireTable, setRequireTable] = useState(false);
  const [taxConfig, setTaxConfig] = useState<TaxConfig | null>(null);
  const [chargeConfig, setChargeConfig] = useState<ChargeConfig | null>(null);
  const [roundingIncrement, setRoundingIncrement] = useState(1);
  const [enabledPaymentMethods, setEnabledPaymentMethods] = useState<string[]>(PAYMENT_METHOD_OPTIONS.map(([value]) => value));
  const [cashReceivedSuggestions, setCashReceivedSuggestions] = useState<number[]>(DEFAULT_CASH_SUGGESTIONS);
  const [receiptSettings, setReceiptSettings] = useState<{
    receipt_header: string | null;
    receipt_footer: string | null;
    receipt_image_url: string | null;
  }>({ receipt_header: null, receipt_footer: null, receipt_image_url: null });
  const [receiptSettingsLoaded, setReceiptSettingsLoaded] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const orderIdempotencyKey = useRef<string | null>(null);
  const directPaymentIdempotencyKey = useRef<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = window.sessionStorage.getItem(
        `restoku:pos-cart:${restaurantId}`,
      );
      const parsed: unknown = stored ? JSON.parse(stored) : [];
      return Array.isArray(parsed) ? (parsed as CartLine[]) : [];
    } catch {
      return [];
    }
  });
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [offlineOrders, setOfflineOrders] = useState<OfflineOrderDraft[]>([]);
  const [fullyServedOrderIds, setFullyServedOrderIds] = useState<Set<string>>(
    new Set(),
  );
  const [itemProgressByOrder, setItemProgressByOrder] = useState<
    Record<string, OrderItemProgress[]>
  >({});
  const [cancellationReasons, setCancellationReasons] = useState<
    CancellationReason[]
  >([]);
  const [canCancelOrders, setCanCancelOrders] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<OrderRow | null>(null);
  const [cancelReasonId, setCancelReasonId] = useState("");
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine,
  );
  const [productsLoading, setProductsLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [serviceType, setServiceType] = useState("dine_in");
  const [tableId, setTableId] = useState(() => getPosCustomerDraft(restaurantId).tableId);
  const [customerName, setCustomerName] = useState(() => getPosCustomerDraft(restaurantId).customerName);
  const [notes, setNotes] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("awaiting_payment");
  const [orderRowsPerPage, setOrderRowsPerPage] = useState(6);
  const [selectedOrder, setSelectedOrder] = useState<OrderRow | null>(null);
  const [addToOrderTarget, setAddToOrderTarget] = useState<OrderRow | null>(
    null,
  );
  const [orderAdditionCart, setOrderAdditionCart] = useState<CartLine[]>([]);
  const appendOrderIdempotencyKey = useRef<string | null>(null);
  const [orderCatalogOpen, setOrderCatalogOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [orderPaymentMethod, setOrderPaymentMethod] = useState("");
  const [orderPaymentSettingsLoaded, setOrderPaymentSettingsLoaded] =
    useState(false);
  const [orderPaymentSettingsError, setOrderPaymentSettingsError] =
    useState("");
  const [detailPaymentConfirmOpen, setDetailPaymentConfirmOpen] =
    useState(false);
  const [detailPaymentError, setDetailPaymentError] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const [printTicket, setPrintTicket] = useState<PrintTicket | null>(null);
  const [productDialog, setProductDialog] = useState<MenuProduct | null>(null);
  const [selectedItemNote, setSelectedItemNote] = useState("");
  const [selectedQuantity, setSelectedQuantity] = useState(1);
  const [selectedStockCapacity, setSelectedStockCapacity] = useState<number | null>(null);
  const [cartStockCapacities, setCartStockCapacities] = useState<Record<string, number>>({});
  const [cartExpanded, setCartExpanded] = useState(false);
  const [posWide, setPosWide] = useState(false);
  const posGridRef = useRef<HTMLDivElement>(null);
  const [variants, setVariants] = useState<MenuVariant[]>([]);
  const [addonGroups, setAddonGroups] = useState<AddonGroup[]>([]);
  const [optionStockAvailability, setOptionStockAvailability] = useState<Record<string, boolean>>({});
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [selectedAddonIds, setSelectedAddonIds] = useState<
    Record<string, string[]>
  >({});
  const [recipeIngredients, setRecipeIngredients] = useState<RecipeIngredient[]>([]);
  const [excludedIngredientIds, setExcludedIngredientIds] = useState<string[]>([]);
  const [orderItems, setOrderItems] = useState<OrderItemRow[]>([]);
  const [orderDetailsLoading, setOrderDetailsLoading] = useState(false);
  const [notice, setNotice] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  useEffect(() => {
    const updateOnlineStatus = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);
    return () => {
      window.removeEventListener("online", updateOnlineStatus);
      window.removeEventListener("offline", updateOnlineStatus);
    };
  }, []);

  useEffect(() => {
    if (!user || mode !== "pos") return;
    let active = true;
    const loadQueue = async () => {
      try {
        let rows = await getOfflineOrders(user.id, restaurantId);
        if (navigator.onLine) {
          const attentionRows = rows.filter((row) => row.status === "attention");
          const orderNumberByDraftId = new Map(
            attentionRows.flatMap((row) => {
              const orderNumber = row.orderNumber ?? row.message?.match(/Pesanan\s+([A-Z0-9-]+)\s+sudah dibuat/i)?.[1];
              return orderNumber ? [[row.id, orderNumber] as const] : [];
            }),
          );
          const orderNumbers = [...new Set(orderNumberByDraftId.values())];
          if (orderNumbers.length) {
            const { data: orderStatuses, error } = await supabase
              .from("orders")
              .select("order_number, order_status")
              .eq("restaurant_id", restaurantId)
              .in("order_number", orderNumbers);
            if (!error && active) {
              const cancelledOrderNumbers = new Set(
                (orderStatuses ?? [])
                  .filter((order) => order.order_status === "cancelled")
                  .map((order) => order.order_number),
              );
              const staleDrafts = [...orderNumberByDraftId.entries()]
                .filter(([, orderNumber]) => cancelledOrderNumbers.has(orderNumber))
                .map(([draftId]) => draftId);
              if (staleDrafts.length) {
                await Promise.all(staleDrafts.map((draftId) => removeOfflineOrder(draftId)));
                const staleOrderNumbers = new Set(staleDrafts.map((draftId) => orderNumberByDraftId.get(draftId)));
                rows = rows.filter((row) => !staleDrafts.includes(row.id));
                setNotice((current) => current && [...staleOrderNumbers].some((number) => number && current.message.includes(number)) ? null : current);
              }
            }
          }
        }
        if (active) setOfflineOrders(rows);
      } catch {
        if (active) {
          setNotice({ message: "Antrean offline tidak dapat dibaca dari perangkat ini.", type: "error" });
        }
      }
    };
    const announceSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ restaurantId: string; orderNumber: string }>).detail;
      if (detail?.restaurantId === restaurantId) {
        setNotice({ message: `Pesanan ${detail.orderNumber} berhasil disinkronkan.`, type: "success" });
      }
    };
    void loadQueue();
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, loadQueue);
    window.addEventListener(OFFLINE_ORDER_SYNCED_EVENT, announceSynced);
    return () => {
      active = false;
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, loadQueue);
      window.removeEventListener(OFFLINE_ORDER_SYNCED_EVENT, announceSynced);
    };
  }, [user?.id, mode, restaurantId, isOnline]);

  useEffect(() => {
    const key = `restoku:pos-cart:${restaurantId}`;
    if (cart.length) window.sessionStorage.setItem(key, JSON.stringify(cart));
    else window.sessionStorage.removeItem(key);
  }, [cart, restaurantId]);

  useEffect(() => {
    const key = `restoku:pos-customer:${restaurantId}`;
    if (tableId || customerName.trim()) {
      window.sessionStorage.setItem(key, JSON.stringify({ tableId, customerName }));
    } else {
      window.sessionStorage.removeItem(key);
    }
  }, [tableId, customerName, restaurantId]);

  useEffect(() => {
    if (!printTicket) return;
    const timer = window.setTimeout(() => window.print(), 250);
    const clearTicket = () => setPrintTicket(null);
    window.addEventListener("afterprint", clearTicket);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", clearTicket);
    };
  }, [printTicket]);

  useEffect(() => {
    let active = true;

    type ReceiptSettingsData = {
      receipt_header: string | null;
      receipt_footer: string | null;
      receipt_image_url: string | null;
    };

    void supabase
      .rpc("get_restaurant_receipt_settings", {
        p_restaurant_id: restaurantId,
      })
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;

        if (error) {
          setNotice({ message: error.message, type: "error" });
        } else if (data) {
          const receiptData = data as unknown as ReceiptSettingsData;

          setReceiptSettings({
            receipt_header: receiptData.receipt_header ?? null,
            receipt_footer: receiptData.receipt_footer ?? null,
            receipt_image_url: receiptData.receipt_image_url ?? null,
          });
        }

        setReceiptSettingsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [restaurantId]);

  const restoreCachedCatalog = async () => {
    if (!user) return false;
    try {
      const cached = await getOfflineCatalog<PosCatalogSnapshot>(user.id, restaurantId);
      if (!cached) return false;
      const snapshot = cached.data;
      setProducts(snapshot.products);
      setTakeawayPackaging(snapshot.packaging);
      setCategories(snapshot.categories);
      setTables(sortDiningTables(snapshot.tables, snapshot.settings?.table_sort_mode ?? "name"));
      setRequireTable(Boolean(snapshot.settings?.require_table_for_dine_in));
      setRoundingIncrement(Number(snapshot.settings?.rounding_increment ?? 1));
      if (Array.isArray(snapshot.settings?.enabled_payment_methods)) {
        setEnabledPaymentMethods([...new Set(["cash", ...snapshot.settings.enabled_payment_methods])]);
      }
      if (Array.isArray(snapshot.settings?.cash_received_suggestions)) {
        setCashReceivedSuggestions(snapshot.settings.cash_received_suggestions.map(Number).filter((amount) => Number.isFinite(amount) && amount > 0));
      }
      setTaxConfig(snapshot.tax);
      setChargeConfig(snapshot.charge);
      setNotice({
        message: `Katalog offline dari ${new Date(cached.savedAt).toLocaleString("id-ID")}. Stok dan harga terbaru akan diperiksa saat sinkronisasi.`,
        type: "success",
      });
      return true;
    } catch {
      return false;
    }
  };

  const loadProducts = async () => {
    setProductsLoading(true);
    if (!navigator.onLine) {
      const restored = await restoreCachedCatalog();
      if (!restored) {
        setNotice({ message: "Katalog belum pernah disimpan di perangkat ini. Sambungkan internet sebelum mulai kasir offline.", type: "error" });
      }
      setProductsLoading(false);
      return;
    }
    try {
      const [
        productResult,
        packagingResult,
        categoryResult,
        tablesResult,
        settingsResult,
        taxResult,
        chargeResult,
      ] = await Promise.all([
        supabase
          .from("menu_items")
          .select(
            "id, category_id, name, description, image_url, base_price, is_available, is_active",
          )
          .eq("restaurant_id", restaurantId)
          .eq("is_active", true)
          .order("sort_order", { ascending: true }),
        supabase.rpc("get_takeaway_packaging", {
          p_restaurant_id: restaurantId,
        }),
        supabase
          .from("menu_categories")
          .select("id, name")
          .eq("restaurant_id", restaurantId)
          .eq("is_active", true)
          .order("sort_order", { ascending: true }),
        supabase
          .from("restaurant_tables")
          .select("id, table_name, area_name, created_at")
          .eq("restaurant_id", restaurantId)
          .eq("is_active", true)
          .order("sort_order", { ascending: true }),
        supabase
          .from("restaurant_settings")
          .select("require_table_for_dine_in, rounding_increment, enabled_payment_methods, cash_received_suggestions, table_sort_mode")
          .eq("restaurant_id", restaurantId)
          .maybeSingle(),
        supabase
          .from("restaurant_tax_rates")
          .select("id, name, rate, is_inclusive, is_default, is_active")
          .eq("restaurant_id", restaurantId)
          .eq("is_active", true)
          .eq("is_default", true)
          .maybeSingle(),
        supabase
          .from("restaurant_service_charges")
          .select("id, name, charge_type, charge_value, is_default, is_active")
          .eq("restaurant_id", restaurantId)
          .eq("is_active", true)
          .eq("is_default", true)
          .maybeSingle(),
      ]);
      const loadError = productResult.error ?? packagingResult.error ?? categoryResult.error ?? tablesResult.error ?? settingsResult.error ?? taxResult.error ?? chargeResult.error;
      if (loadError) {
        const restored = await restoreCachedCatalog();
        if (!restored) setNotice({ message: loadError.message, type: "error" });
        return;
      }
      {
        const refreshedProducts = productResult.data ?? [];
        setProducts(refreshedProducts.filter((item) => item.is_active));
        const latestById = new Map(
          refreshedProducts.map((item) => [item.id, item]),
        );
        setCart((current) =>
          current.map((line) => {
            const latest = latestById.get(line.item.id);
            return latest
              ? {
                  ...line,
                  item: {
                    ...line.item,
                    ...latest,
                    is_available: Boolean(
                      latest.is_active && latest.is_available,
                    ),
                  },
                }
              : { ...line, item: { ...line.item, is_available: false } };
          }),
        );
      }
      setCategories(categoryResult.data ?? []);
      setTakeawayPackaging((packagingResult.data ?? []) as TakeawayPackaging[]);
      const sortedTables = sortDiningTables(tablesResult.data ?? [], settingsResult.data?.table_sort_mode ?? "name");
      setTables(sortedTables);
      {
        setRequireTable(
          Boolean(settingsResult.data?.require_table_for_dine_in),
        );
        setRoundingIncrement(
          Number(settingsResult.data?.rounding_increment ?? 1),
        );
        if (Array.isArray(settingsResult.data?.enabled_payment_methods))
          setEnabledPaymentMethods([...new Set(["cash", ...settingsResult.data.enabled_payment_methods])]);
        if (Array.isArray(settingsResult.data?.cash_received_suggestions))
          setCashReceivedSuggestions(settingsResult.data.cash_received_suggestions.map(Number).filter((amount: number) => Number.isFinite(amount) && amount > 0));
      }
      setTaxConfig(taxResult.data);
      setChargeConfig(chargeResult.data);
      if (user) {
        const snapshot: PosCatalogSnapshot = {
          products: (productResult.data ?? []).filter((item) => item.is_active),
          packaging: (packagingResult.data ?? []) as TakeawayPackaging[],
          categories: categoryResult.data ?? [],
          tables: sortedTables,
          settings: settingsResult.data,
          tax: taxResult.data,
          charge: chargeResult.data,
        };
        await saveOfflineCatalog(user.id, restaurantId, snapshot).catch(() => undefined);
      }
    } catch (error) {
      setNotice({
        message:
          error instanceof Error ? error.message : "Gagal memuat katalog menu.",
        type: "error",
      });
    } finally {
      setProductsLoading(false);
    }
  };

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    const rows: OrderRow[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("orders")
        .select(
          "id, order_number, service_order_number, order_status, service_type, table_id, table_name, customer_name, subtotal, discount_amount, tax_amount, tax_rate_snapshot, service_charge, total_amount, created_at, notes, cancellation_reason, cancelled_at, created_by, qr_session_id, invoice_number",
        )
        .eq("restaurant_id", restaurantId)
        .order("created_at", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) {
        setNotice({ message: error.message, type: "error" });
        break;
      }
      const page = (data ?? []) as OrderRow[];
      rows.push(...page);
      if (page.length < pageSize) break;
    }
    const orderTableIds = [
      ...new Set(
        rows
          .map((order) => order.table_id)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    if (orderTableIds.length) {
      const { data: orderTables, error: orderTablesError } = await supabase
        .from("restaurant_tables")
        .select("id, table_name, area_name")
        .eq("restaurant_id", restaurantId)
        .in("id", orderTableIds);
      if (orderTablesError)
        setNotice({ message: orderTablesError.message, type: "error" });
      else
        setOrderTableLabelsById(
          Object.fromEntries(
            (orderTables ?? []).map((table) => [
              table.id,
              `${table.table_name}${table.area_name ? ` · ${table.area_name}` : ""}`,
            ]),
          ),
        );
    } else {
      setOrderTableLabelsById({});
    }
    const paidTotals = new Map<string, number>();
    const paymentMethodsByOrder = new Map<string, Set<string>>();
    const paymentDetailsByOrder = new Map<
      string,
      { method: string; amount: number }[]
    >();
    const paidAtTotals = new Map<string, string>();
    const cashReceivedTotals = new Map<string, number>();
    const changeTotals = new Map<string, number>();
    const ordersWithCashPayments = new Set<string>();
    for (let start = 0; start < rows.length; start += 150) {
      const ids = rows.slice(start, start + 150).map((order) => order.id);
      const { data: payments, error } = await supabase
        .from("order_payments")
        .select(
          "order_id, amount, cash_received, change_amount, payment_method, paid_at",
        )
        .eq("restaurant_id", restaurantId)
        .eq("payment_status", "completed")
        .in("order_id", ids);
      if (error) {
        setNotice({ message: error.message, type: "error" });
        break;
      }
      (payments ?? []).forEach((payment) => {
        paidTotals.set(
          payment.order_id,
          (paidTotals.get(payment.order_id) ?? 0) + Number(payment.amount),
        );
        const methods =
          paymentMethodsByOrder.get(payment.order_id) ?? new Set<string>();
        methods.add(payment.payment_method);
        paymentMethodsByOrder.set(payment.order_id, methods);
        paymentDetailsByOrder.set(payment.order_id, [
          ...(paymentDetailsByOrder.get(payment.order_id) ?? []),
          { method: payment.payment_method, amount: Number(payment.amount) },
        ]);
        if (
          payment.paid_at &&
          (!paidAtTotals.has(payment.order_id) ||
            Date.parse(payment.paid_at) >
              Date.parse(paidAtTotals.get(payment.order_id)!))
        )
          paidAtTotals.set(payment.order_id, payment.paid_at);
        if (payment.payment_method === "cash") {
          ordersWithCashPayments.add(payment.order_id);
          cashReceivedTotals.set(
            payment.order_id,
            (cashReceivedTotals.get(payment.order_id) ?? 0) +
              Number(payment.cash_received),
          );
          changeTotals.set(
            payment.order_id,
            (changeTotals.get(payment.order_id) ?? 0) +
              Number(payment.change_amount),
          );
        }
      });
    }
    const kitchenRows = rows;
    const itemCountByOrder = new Map<string, number>();
    const servedItemCountByOrder = new Map<string, number>();
    const progressLinesByOrder = new Map<string, OrderItemProgress[]>();
    const ordersById = new Map(rows.map((order) => [order.id, order]));
    const orderStageStatus: Record<string, string> = {
      confirmed: "accepted",
      preparing: "started",
      ready: "ready",
    };
    const stageRank: Record<string, number> = {
      queued: 0,
      accepted: 1,
      recalled: 1,
      started: 2,
      ready: 3,
      served: 4,
    };
    for (let start = 0; start < kitchenRows.length; start += 150) {
      const ids = kitchenRows
        .slice(start, start + 150)
        .map((order) => order.id);
      const { data: kitchenItems, error: kitchenItemsError } = await supabase
        .from("order_items")
        .select("id, order_id, menu_item_name, quantity, kitchen_batch_number")
        .eq("restaurant_id", restaurantId)
        .in("order_id", ids);
      if (kitchenItemsError) {
        setNotice({ message: kitchenItemsError.message, type: "error" });
        continue;
      }
      const itemRows = kitchenItems ?? [];
      itemRows.forEach((item) =>
        itemCountByOrder.set(
          item.order_id,
          (itemCountByOrder.get(item.order_id) ?? 0) + 1,
        ),
      );
      const itemIds = itemRows.map((item) => item.id);
      if (!itemIds.length) continue;
      const latestStatusByItem = new Map<string, string>();
      for (let eventOffset = 0; ; eventOffset += 1000) {
        const { data: events, error: kitchenEventsError } = await supabase
          .from("order_kitchen_events")
          .select("order_item_id, event_type, event_sequence")
          .eq("restaurant_id", restaurantId)
          .in("order_item_id", itemIds)
          .order("event_sequence", { ascending: false })
          .range(eventOffset, eventOffset + 999);
        if (kitchenEventsError) {
          setNotice({ message: kitchenEventsError.message, type: "error" });
          break;
        }
        (events ?? []).forEach((event) => {
          if (!latestStatusByItem.has(event.order_item_id))
            latestStatusByItem.set(event.order_item_id, event.event_type);
        });
        if ((events ?? []).length < 1000) break;
      }
      itemRows.forEach((item) => {
        const itemStage = latestStatusByItem.get(item.id) ?? null;
        const orderStage =
          orderStageStatus[ordersById.get(item.order_id)?.order_status ?? ""];
        const orderStageIsAhead =
          Number(item.kitchen_batch_number ?? 1) === 1 &&
          orderStage &&
          (stageRank[itemStage ?? "queued"] ?? 0) < stageRank[orderStage];
        const kitchenStatus = orderStageIsAhead ? orderStage : itemStage;
        if (kitchenStatus === "served")
          servedItemCountByOrder.set(
            item.order_id,
            (servedItemCountByOrder.get(item.order_id) ?? 0) + 1,
          );
        progressLinesByOrder.set(item.order_id, [
          ...(progressLinesByOrder.get(item.order_id) ?? []),
          {
            id: item.id,
            menu_item_name: item.menu_item_name,
            quantity: Number(item.quantity),
            kitchen_status: kitchenStatus,
          },
        ]);
      });
    }
    setFullyServedOrderIds(
      new Set(
        [...itemCountByOrder]
          .filter(
            ([orderId, itemCount]) =>
              itemCount > 0 &&
              servedItemCountByOrder.get(orderId) === itemCount,
          )
          .map(([orderId]) => orderId),
      ),
    );
    setItemProgressByOrder(Object.fromEntries(progressLinesByOrder));
    const creatorIds = [
      ...new Set(
        rows
          .map((order) => order.created_by)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const roleNamesByUser = new Map<string, string>();
    const namesByUser = new Map<string, string>();
    if (creatorIds.length) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", creatorIds);
      (profiles ?? []).forEach((profile) => {
        if (profile.full_name) namesByUser.set(profile.id, profile.full_name);
      });
      const { data: members } = await supabase
        .from("restaurant_members")
        .select("user_id, role_id")
        .eq("restaurant_id", restaurantId)
        .eq("assignment_status", "active")
        .eq("access_status", "enabled")
        .in("user_id", creatorIds);
      const roleIds = [
        ...new Set(
          (members ?? [])
            .map((member) => member.role_id)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      if (roleIds.length) {
        const { data: roles } = await supabase
          .from("roles")
          .select("id, name")
          .eq("restaurant_id", restaurantId)
          .in("id", roleIds);
        const names = new Map(
          (roles ?? []).map((role) => [role.id, role.name]),
        );
        (members ?? []).forEach((member) => {
          const name = member.role_id ? names.get(member.role_id) : undefined;
          if (name) roleNamesByUser.set(member.user_id, name);
        });
      }
    }
    const { data: reasonRows, error: reasonError } = await supabase
      .from("restaurant_cancellation_reasons")
      .select("id, name")
      .eq("restaurant_id", restaurantId)
      .eq("is_active", true)
      .order("sort_order");
    if (reasonError) setNotice({ message: reasonError.message, type: "error" });
    else setCancellationReasons(reasonRows ?? []);
    const [
      { data: activeTax, error: activeTaxError },
      { data: activeCharge, error: activeChargeError },
    ] = await Promise.all([
      supabase
        .from("restaurant_tax_rates")
        .select("id, name, rate, is_inclusive, is_default, is_active")
        .eq("restaurant_id", restaurantId)
        .eq("is_active", true)
        .eq("is_default", true)
        .maybeSingle(),
      supabase
        .from("restaurant_service_charges")
        .select("id, name, charge_type, charge_value, is_default, is_active")
        .eq("restaurant_id", restaurantId)
        .eq("is_active", true)
        .eq("is_default", true)
        .maybeSingle(),
    ]);
    if (activeTaxError)
      setNotice({ message: activeTaxError.message, type: "error" });
    else setTaxConfig(activeTax);
    if (activeChargeError)
      setNotice({ message: activeChargeError.message, type: "error" });
    else setChargeConfig(activeCharge);
    setOrders(
      rows.map((order) => {
        const role = order.created_by
          ? (roleNamesByUser.get(order.created_by) ?? "")
          : "";
        const source = order.qr_session_id
          ? "qr"
          : /waiter|pelayan|pramusaji/i.test(role)
            ? "waiter"
            : "cashier";
        return {
          ...order,
          paid_at: paidAtTotals.get(order.id) ?? null,
          paid_amount: paidTotals.get(order.id) ?? 0,
          payment_methods: [...(paymentMethodsByOrder.get(order.id) ?? [])],
          payment_details: paymentDetailsByOrder.get(order.id) ?? [],
          cash_received_amount: cashReceivedTotals.get(order.id) ?? 0,
          change_amount: changeTotals.get(order.id) ?? 0,
          has_cash_payment: ordersWithCashPayments.has(order.id),
          created_by_name: order.created_by
            ? (namesByUser.get(order.created_by) ?? null)
            : null,
          order_source: source,
        };
      }),
    );
    setOrdersLoading(false);
  }, [restaurantId]);

  useEffect(() => {
    if (mode === "pos") {
      void loadProducts();
      const refreshCatalog = () => void loadProducts();
      window.addEventListener("online", refreshCatalog);
      return () => window.removeEventListener("online", refreshCatalog);
    }
    void loadOrders();
  }, [mode, restaurantId, loadOrders, user?.id]);

  useEffect(() => {
    if (mode !== "orders") {
      setOrderPaymentSettingsLoaded(false);
      setOrderPaymentSettingsError("");
      return;
    }

    let active = true;
    setOrderPaymentSettingsLoaded(false);
    setOrderPaymentSettingsError("");

    const loadOrderPaymentSettings = async () => {
      const { data, error } = await supabase
        .from("restaurant_settings")
        .select("enabled_payment_methods, cash_received_suggestions")
        .eq("restaurant_id", restaurantId)
        .maybeSingle();

      if (!active) return;
      if (error) {
        setOrderPaymentSettingsError(
          "Metode pembayaran gagal dimuat. Muat ulang halaman sebelum mencatat pembayaran.",
        );
        setOrderPaymentSettingsLoaded(true);
        return;
      }

      const availableMethodValues = new Set<string>(
        PAYMENT_METHOD_OPTIONS.map(([value]) => value),
      );
      const configuredMethods = Array.isArray(data?.enabled_payment_methods)
        ? data.enabled_payment_methods
        : PAYMENT_METHOD_OPTIONS.map(([value]) => value);
      const activeMethods = configuredMethods.filter(
        (value): value is string =>
          typeof value === "string" && availableMethodValues.has(value),
      );
      setEnabledPaymentMethods([...new Set(["cash", ...activeMethods])]);

      if (Array.isArray(data?.cash_received_suggestions)) {
        setCashReceivedSuggestions(
          data.cash_received_suggestions
            .map(Number)
            .filter((amount: number) => Number.isFinite(amount) && amount > 0),
        );
      } else {
        setCashReceivedSuggestions(DEFAULT_CASH_SUGGESTIONS);
      }
      setOrderPaymentSettingsLoaded(true);
    };

    void loadOrderPaymentSettings().catch(() => {
      if (!active) return;
      setOrderPaymentSettingsError(
        "Metode pembayaran gagal dimuat. Muat ulang halaman sebelum mencatat pembayaran.",
      );
      setOrderPaymentSettingsLoaded(true);
    });

    return () => {
      active = false;
    };
  }, [mode, restaurantId]);

  useEffect(() => {
    if (mode !== "orders" || !user) return;
    let active = true;
    const loadCancelPermission = async () => {
      const { data: restaurant } = await supabase
        .from("restaurants")
        .select("owner_id")
        .eq("id", restaurantId)
        .maybeSingle();
      if (!active) return;
      if (restaurant?.owner_id === user.id) {
        setCanCancelOrders(true);
        return;
      }
      const [{ data: member }, { data: permission }] = await Promise.all([
        supabase
          .from("restaurant_members")
          .select("id, role_id")
          .eq("restaurant_id", restaurantId)
          .eq("user_id", user.id)
          .eq("assignment_status", "active")
          .eq("access_status", "enabled")
          .maybeSingle(),
        supabase
          .from("permissions")
          .select("id")
          .eq("code", "order.cancel")
          .maybeSingle(),
      ]);
      if (!active || !member || !permission) {
        setCanCancelOrders(false);
        return;
      }
      const { data: override } = await supabase
        .from("member_permission_overrides")
        .select("is_allowed")
        .eq("membership_id", member.id)
        .eq("permission_id", permission.id)
        .maybeSingle();
      if (!active) return;
      if (override) {
        setCanCancelOrders(Boolean(override.is_allowed));
        return;
      }
      if (!member.role_id) {
        setCanCancelOrders(false);
        return;
      }
      const { data: roleGrant } = await supabase
        .from("role_permissions")
        .select("id")
        .eq("role_id", member.role_id)
        .eq("permission_id", permission.id)
        .maybeSingle();
      if (active) setCanCancelOrders(Boolean(roleGrant));
    };
    void loadCancelPermission();
    return () => {
      active = false;
    };
  }, [mode, restaurantId, user]);

  useEffect(() => {
    if (mode !== "orders") return;
    let refreshTimer: number | undefined;
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => void loadOrders(), 300);
    };
    const channel = supabase
      .channel(`restaurant-orders-${restaurantId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "order_payments",
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "order_kitchen_events",
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        scheduleRefresh,
      )
      .subscribe();
    return () => {
      window.clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [mode, restaurantId, loadOrders]);

  const filteredProducts = useMemo(
    () =>
      products.filter(
        (product) =>
          (categoryId === "all" || product.category_id === categoryId) &&
          `${product.name} ${product.description ?? ""}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [products, categoryId, search],
  );
  const packagingPriceForLine = (line: CartLine) =>
    serviceType === "takeaway"
      ? takeawayPackaging
          .filter((row) => row.menu_item_id === line.item.id)
          .reduce(
            (sum, row) => sum + Number(row.quantity) * Number(row.unit_price),
            0,
          )
      : 0;
  const subtotal = cart.reduce(
    (sum, line) =>
      sum +
      line.unitPrice * line.quantity +
      line.addons.reduce(
        (addonSum, addon) => addonSum + Number(addon.price_delta),
        0,
      ) *
        line.quantity +
      packagingPriceForLine(line) * line.quantity,
    0,
  );
  const unavailableCartLines = cart.filter((line) => !line.item.is_available);
  const checkTakeawayPackagingStock = useCallback(async (lines: CartLine[]) => {
    const { data, error } = await supabase.rpc("get_takeaway_packaging_stock_shortages", {
      p_restaurant_id: restaurantId,
      p_items: lines.map((line) => ({ menu_item_id: line.item.id, quantity: line.quantity })),
    });
    if (error) throw error;
    return (data ?? []) as TakeawayPackagingShortage[];
  }, [restaurantId]);
  const menuItemsMissingPackaging = [...new Map(
    cart
      .filter((line) => !takeawayPackaging.some((row) => row.menu_item_id === line.item.id))
      .map((line) => [line.item.id, line.item.name] as const),
  )];
  const takeawayPackagingMessages = [
    menuItemsMissingPackaging.length
      ? `Kemasan belum diatur untuk: ${menuItemsMissingPackaging.map(([, name]) => name).join(", ")}. Atur kemasan atau hapus item untuk melanjutkan.`
      : "",
    (() => {
      const stockShortages = takeawayPackagingShortages.filter((entry) => entry.inventory_item_id !== null);
      return stockShortages.length
        ? `Stok kemasan habis: ${[...new Set(stockShortages.map((entry) => `${entry.packaging_name} untuk ${entry.menu_item_name}`))].join(", ")}. Tambah stok atau hapus item untuk melanjutkan.`
        : "";
    })(),
    takeawayPackagingCheckError,
  ].filter(Boolean);
  const takeawayPackagingMessage = takeawayPackagingMessages.join(" ");
  const takeawayPackagingBlocked = serviceType === "takeaway" && (
    menuItemsMissingPackaging.length > 0 ||
    (isOnline && (takeawayPackagingChecking || takeawayPackagingShortages.length > 0 || Boolean(takeawayPackagingCheckError)))
  );

  useEffect(() => {
    if (serviceType !== "takeaway" || cart.length === 0 || !isOnline) {
      setTakeawayPackagingShortages([]);
      setTakeawayPackagingCheckError("");
      setTakeawayPackagingChecking(false);
      return;
    }
    let active = true;
    setTakeawayPackagingChecking(true);
    setTakeawayPackagingCheckError("");
    void checkTakeawayPackagingStock(cart)
      .then((shortages) => {
        if (active) setTakeawayPackagingShortages(shortages);
      })
      .catch(() => {
        if (active) {
          setTakeawayPackagingShortages([]);
          setTakeawayPackagingCheckError("Stok kemasan belum berhasil diperiksa. Periksa koneksi lalu coba lagi.");
        }
      })
      .finally(() => {
        if (active) setTakeawayPackagingChecking(false);
      });
    return () => { active = false; };
  }, [cart, checkTakeawayPackagingStock, isOnline, serviceType]);
  const taxAmount = taxConfig ? (subtotal * Number(taxConfig.rate)) / 100 : 0;
  const serviceAmount = chargeConfig
    ? chargeConfig.charge_type === "percentage"
      ? (subtotal * Number(chargeConfig.charge_value)) / 100
      : Number(chargeConfig.charge_value)
    : 0;
  const checkoutTotal =
    Math.round(
      (subtotal + taxAmount + serviceAmount) / Math.max(1, roundingIncrement),
    ) * Math.max(1, roundingIncrement);
  const matchesOrderSearch = (order: OrderRow) =>
    `${order.service_order_number} ${order.order_number} ${order.customer_name ?? ""} ${order.table_name ?? ""} ${order.table_id ? orderTableLabelsById[order.table_id] ?? "" : ""}`
      .toLowerCase()
      .includes(orderSearch.toLowerCase());
  const isServedOrder = (order: OrderRow) =>
    order.order_status !== "cancelled" && fullyServedOrderIds.has(order.id);
  const matchesProcessStatus = (order: OrderRow, status: string) => {
    if (order.order_status === "cancelled") return false;
    if (status === "served") return isServedOrder(order);
    const itemStatuses = (itemProgressByOrder[order.id] ?? []).map(
      (item) => item.kitchen_status,
    );
    const hasItemStates = itemStatuses.some(Boolean);
    if (status === "confirmed") {
      return (
        itemStatuses.some((itemStatus) =>
          ["queued", "accepted", "recalled"].includes(itemStatus ?? ""),
        ) ||
        (!hasItemStates &&
          (order.order_status === "confirmed" ||
            (order.order_status === "pending" && order.order_source !== "qr")))
      );
    }
    if (status === "preparing") {
      return (
        itemStatuses.includes("started") ||
        (!hasItemStates && order.order_status === "preparing")
      );
    }
    if (status === "ready") {
      return (
        !isServedOrder(order) &&
        (itemStatuses.includes("ready") ||
          (!hasItemStates && order.order_status === "ready"))
      );
    }
    return order.order_status === status;
  };
  const matchesStatusFilter = (order: OrderRow, status: string) =>
    status === "all"
      ? true
      : status === "awaiting_payment"
        ? order.order_status !== "cancelled" &&
          Number(order.paid_amount ?? 0) < Number(order.total_amount)
        : status === "completed"
          ? order.order_status === "completed" ||
            (order.order_status !== "cancelled" &&
              !(
                order.order_status === "pending" && order.order_source === "qr"
              ) &&
              Number(order.paid_amount ?? 0) >= Number(order.total_amount))
          : status === "cancelled"
            ? order.order_status === status
            : matchesProcessStatus(order, status);
  const visibleOrders = orders.filter(
    (order) =>
      matchesOrderSearch(order) && matchesStatusFilter(order, statusFilter),
  );
  useEffect(() => {
    const updateRowsPerPage = () => {
      // Reserve room for the restaurant header, search, status tabs and pagination.
      const compactViewport = window.innerWidth < 600;
      const availableHeight = Math.max(72, window.innerHeight - (compactViewport ? 360 : 330));
      const rowPitch = compactViewport ? 118 : 86;
      setOrderRowsPerPage(Math.max(1, Math.floor(availableHeight / rowPitch)));
    };
    updateRowsPerPage();
    window.addEventListener("resize", updateRowsPerPage);
    return () => window.removeEventListener("resize", updateRowsPerPage);
  }, []);
  const { pageItems: pagedOrders, controls: orderPagination } = useListPagination(visibleOrders, orderRowsPerPage);
  const countForStatus = (status: string) =>
    status === "all"
      ? orders.length
      : orders.filter((order) => matchesStatusFilter(order, status)).length;
  const emptyState =
    orderEmptyStateCopy[statusFilter] ?? orderEmptyStateCopy.all;
  const orderItemBatches = useMemo(() => {
    const batches = new Map<number, OrderItemRow[]>();
    orderItems.forEach((item) => {
      const batch = item.kitchen_batch_number ?? 1;
      batches.set(batch, [...(batches.get(batch) ?? []), item]);
    });
    return [...batches.entries()].sort(([left], [right]) => left - right);
  }, [orderItems]);

  useEffect(() => {
    const element = posGridRef.current;
    if (!element || mode !== "pos") return;
    const observer = new ResizeObserver(([entry]) =>
      setPosWide(entry.contentRect.width >= 960),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [mode]);

  const openProduct = async (item: MenuProduct) => {
    setSaving(true);
    const [variantResult, linkResult, stockOptionResult, ingredientResult] = await Promise.all([
      supabase
        .from("menu_variants")
        .select("id, name, price, is_default, image_url")
        .eq("restaurant_id", restaurantId)
        .eq("menu_item_id", item.id)
        .eq("is_active", true)
        .order("sort_order"),
      supabase
        .from("menu_item_addon_groups")
        .select("addon_group_id")
        .eq("restaurant_id", restaurantId)
        .eq("menu_item_id", item.id),
      supabase.rpc("get_order_menu_stock_options", { p_restaurant_id: restaurantId, p_menu_item_id: item.id }),
      supabase.rpc("get_order_menu_ingredients", {
        p_restaurant_id: restaurantId,
        p_menu_item_id: item.id,
      }),
    ]);
    if (variantResult.error || linkResult.error || stockOptionResult.error || ingredientResult.error) {
      if (!navigator.onLine || isOfflineNetworkError(variantResult.error ?? linkResult.error ?? stockOptionResult.error ?? ingredientResult.error)) {
        const cached = user
          ? await getOfflineCatalog<PosCatalogSnapshot>(user.id, restaurantId).catch(() => null)
          : null;
        const options = cached?.data.options?.[item.id];
        if (options) {
          setProductDialog(item);
          setVariants(options.variants);
          setSelectedVariantId("");
          setRecipeIngredients(options.ingredients);
          setExcludedIngredientIds([]);
          setAddonGroups(options.addons);
          setOptionStockAvailability(Object.fromEntries(options.stockOptions.map((row) => [`${row.option_type}:${row.option_id}`, row.is_available])));
          setSelectedAddonIds({});
          setSelectedItemNote("");
          setSelectedQuantity(1);
          setNotice({ message: `Pilihan menu memakai data tersimpan ${new Date(cached.savedAt).toLocaleString("id-ID")}; kapasitas stok memakai pemeriksaan terakhir yang tersedia.`, type: "success" });
          setSaving(false);
          return;
        }
        try {
          const capacity = await getMenuCapacity({ item, variantId: null, addons: [], excludedIngredientIds: [] }, [...cart, ...orderAdditionCart]);
          if (capacity < 1) throw new Error("Data kapasitas terakhir menunjukkan menu ini habis.");
          const line: CartLine = { key: crypto.randomUUID(), item, quantity: 1, variantId: null, variantName: null, unitPrice: Number(item.base_price), addons: [], notes: "", excludedIngredientIds: [] };
          if (addToOrderTarget) setOrderAdditionCart((current) => [...current, line]);
          else setCart((current) => [...current, line]);
          setNotice({ message: "Menu ditambahkan berdasarkan data terakhir yang tersimpan di perangkat.", type: "success" });
          setSaving(false);
          return;
        } catch {
          setNotice({ message: "Pilihan atau kapasitas menu ini belum tersimpan di perangkat. Menu belum ditambahkan agar stok tidak salah dihitung.", type: "error" });
          setSaving(false);
          return;
        }
      }
      setNotice({
        message:
          variantResult.error?.message ??
          linkResult.error?.message ??
          stockOptionResult.error?.message ??
          ingredientResult.error?.message ??
          "Gagal memuat opsi menu.",
        type: "error",
      });
      setSaving(false);
      return;
    }
    const groupIds = (linkResult.data ?? []).map((link) => link.addon_group_id);
    let loadedGroups: AddonGroup[] = [];
    if (groupIds.length) {
      let groupsQuery = supabase.from("menu_addon_groups").select("id, name, min_selections, max_selections, category_id").in("id", groupIds).eq("is_active", true);
      groupsQuery = item.category_id ? groupsQuery.or(`category_id.is.null,category_id.eq.${item.category_id}`) : groupsQuery.is("category_id", null);
      const [groupResult, addonResult] = await Promise.all([
        groupsQuery,
        supabase
          .from("menu_addons")
          .select("id, addon_group_id, name, price_delta")
          .in("addon_group_id", groupIds)
          .eq("restaurant_id", restaurantId)
          .eq("is_active", true)
          .order("sort_order"),
      ]);
      if (groupResult.error || addonResult.error) {
        setNotice({
          message:
            groupResult.error?.message ??
            addonResult.error?.message ??
            "Gagal memuat add-on.",
          type: "error",
        });
        setSaving(false);
        return;
      }
      loadedGroups = (groupResult.data ?? []).map((group) => ({
        ...group,
        options: (addonResult.data ?? []).filter(
          (addon) => addon.addon_group_id === group.id,
        ),
      }));
    }
    const availableVariants = variantResult.data ?? [];
    const loadedIngredients = (ingredientResult.data ?? []) as RecipeIngredient[];
    const cachedStockOptions = (stockOptionResult.data ?? []) as Array<{ option_type: string; option_id: string; is_available: boolean }>;
    if (!availableVariants.length && !loadedGroups.length && !loadedIngredients.length) {
      try {
        const capacity = await getMenuCapacity(
          { item, variantId: null, addons: [], excludedIngredientIds: [] },
          [...cart, ...orderAdditionCart],
        );
        if (capacity < 1) {
          setNotice({ message: `${item.name} sedang habis.`, type: "error" });
          setSaving(false);
          return;
        }
        const quickLine: CartLine = {
          key: crypto.randomUUID(),
          item,
          quantity: 1,
          variantId: null,
          variantName: null,
          unitPrice: Number(item.base_price),
          addons: [],
          notes: "",
          excludedIngredientIds: [],
        };
        const appendQuickLine = (current: CartLine[]) => {
          const existingLine = current.find(
            (line) =>
              line.item.id === item.id &&
              line.variantId === null &&
              line.addons.length === 0 &&
              line.excludedIngredientIds.length === 0 &&
              !line.notes,
          );
          return existingLine
            ? current.map((line) =>
                line.key === existingLine.key
                  ? { ...line, quantity: line.quantity + 1 }
                  : line,
              )
            : [...current, quickLine];
        };
        if (addToOrderTarget)
          setOrderAdditionCart(appendQuickLine);
        else setCart(appendQuickLine);
        setSaving(false);
        return;
      } catch (error) {
        setNotice({
          message: error instanceof Error ? error.message : "Stok menu gagal diperiksa.",
          type: "error",
        });
        setSaving(false);
        return;
      }
    }
    if (user) {
      void updateOfflineCatalog<PosCatalogSnapshot>(user.id, restaurantId, (current) => {
        if (!current) return {
          products: [], packaging: [], categories: [], tables: [], settings: null, tax: null, charge: null,
          options: { [item.id]: { variants: availableVariants, addons: loadedGroups, ingredients: loadedIngredients, stockOptions: cachedStockOptions } },
        };
        return {
          ...current,
          options: {
            ...current.options,
            [item.id]: {
              variants: availableVariants,
              addons: loadedGroups,
              ingredients: loadedIngredients,
              stockOptions: cachedStockOptions,
            },
          },
        };
      }).catch(() => undefined);
    }
    setProductDialog(item);
    setVariants(availableVariants);
    setSelectedVariantId("");
    setRecipeIngredients(loadedIngredients);
    setExcludedIngredientIds([]);
    setAddonGroups(loadedGroups);
    setOptionStockAvailability(Object.fromEntries(cachedStockOptions.map((row) => [`${row.option_type}:${row.option_id}`, row.is_available])));
    setSelectedAddonIds({});
    setSelectedItemNote("");
    setSelectedQuantity(1);
    setSaving(false);
  };

  const visibleRecipeIngredients = useMemo(() => {
    const amounts = new Map<string, { name: string; quantity: number }>();
    recipeIngredients
      .filter((ingredient) => ingredient.menu_variant_id === null)
      .forEach((ingredient) => amounts.set(ingredient.inventory_item_id, {
        name: ingredient.name,
        quantity: Number(ingredient.quantity_change),
      }));
    recipeIngredients
      .filter((ingredient) => ingredient.menu_variant_id === selectedVariantId)
      .forEach((ingredient) => {
        const current = amounts.get(ingredient.inventory_item_id);
        amounts.set(ingredient.inventory_item_id, {
          name: ingredient.name,
          quantity: (current?.quantity ?? 0) + Number(ingredient.quantity_change),
        });
      });
    return [...amounts.entries()]
      .filter(([, value]) => value.quantity > 0)
      .map(([inventory_item_id, value]) => ({ inventory_item_id, name: value.name }));
  }, [recipeIngredients, selectedVariantId]);

  const selectProductVariant = (variantId: string) => {
    setSelectedVariantId(variantId);
    setExcludedIngredientIds([]);
  };

  const toggleAddonChoice = (group: AddonGroup, addonId: string) => {
    setSelectedAddonIds((current) => {
      const currentIds = current[group.id] ?? [];
      if (currentIds.includes(addonId)) return { ...current, [group.id]: currentIds.filter((id) => id !== addonId) };
      if (group.max_selections <= 0) return current;
      const nextIds = currentIds.length >= group.max_selections
        ? [...currentIds.slice(0, group.max_selections - 1), addonId]
        : [...currentIds, addonId];
      return { ...current, [group.id]: nextIds };
    });
  };

  const getMenuCapacity = async (
    line: Pick<CartLine, "item" | "variantId" | "addons" | "excludedIngredientIds">,
    reservedLines: Array<Pick<CartLine, "item" | "variantId" | "addons" | "excludedIngredientIds" | "quantity">> = [],
  ) => {
    const signature = JSON.stringify({
      itemId: line.item.id,
      variantId: line.variantId,
      addonIds: line.addons.map((addon) => addon.id),
      excludedIngredientIds: line.excludedIngredientIds,
      reserved: reservedLines.map((reserved) => ({
        itemId: reserved.item.id,
        quantity: reserved.quantity,
        variantId: reserved.variantId,
        addonIds: reserved.addons.map((addon) => addon.id),
        excludedIngredientIds: reserved.excludedIngredientIds,
      })),
    });
    const { data, error } = await supabase.rpc("get_order_menu_stock_capacity", {
      p_restaurant_id: restaurantId,
      p_menu_item_id: line.item.id,
      p_variant_id: line.variantId,
      p_addon_ids: line.addons.map((addon) => addon.id),
      p_excluded_inventory_ids: line.excludedIngredientIds,
      p_reserved_items: reservedLines.map((reserved) => ({ menu_item_id: reserved.item.id, variant_id: reserved.variantId, addon_ids: reserved.addons.map((addon) => addon.id), excluded_inventory_ids: reserved.excludedIngredientIds, quantity: reserved.quantity })),
    });
    if (error) {
      if (!navigator.onLine || isOfflineNetworkError(error)) {
        if (user) {
          const cached = await getOfflineCatalog<PosCatalogSnapshot>(user.id, restaurantId);
          const baseSignature = JSON.stringify({
            itemId: line.item.id,
            variantId: line.variantId,
            addonIds: line.addons.map((addon) => addon.id),
            excludedIngredientIds: line.excludedIngredientIds,
            reserved: [],
          });
          const cachedCapacity = cached?.data.capacities?.[signature] ??
            (cached?.data.capacities?.[baseSignature] === undefined
              ? undefined
              : Math.max(0, cached.data.capacities[baseSignature] - reservedLines
                .filter((reserved) => reserved.item.id === line.item.id && reserved.variantId === line.variantId &&
                  JSON.stringify(reserved.addons.map((addon) => addon.id)) === JSON.stringify(line.addons.map((addon) => addon.id)) &&
                  JSON.stringify(reserved.excludedIngredientIds) === JSON.stringify(line.excludedIngredientIds))
                .reduce((total, reserved) => total + reserved.quantity, 0)));
          if (cachedCapacity !== undefined) return cachedCapacity;
        }
      }
      throw error;
    }
    const capacity = Number(data ?? 0);
    if (user) {
      void updateOfflineCatalog<PosCatalogSnapshot>(user.id, restaurantId, (current) => ({
        products: current?.products ?? [],
        packaging: current?.packaging ?? [],
        categories: current?.categories ?? [],
        tables: current?.tables ?? [],
        settings: current?.settings ?? null,
        tax: current?.tax ?? null,
        charge: current?.charge ?? null,
        ...current,
        capacities: { ...current?.capacities, [signature]: capacity },
      })).catch(() => undefined);
    }
    return capacity;
  };

  const stockCapacitySignature = JSON.stringify(
    [...cart, ...orderAdditionCart].map((line) => ({
      key: line.key,
      itemId: line.item.id,
      quantity: line.quantity,
      variantId: line.variantId,
      addonIds: line.addons.map((addon) => addon.id),
      excludedIngredientIds: line.excludedIngredientIds,
    })),
  );
  const stockCapacityLines = useMemo(() => {
    const rows = JSON.parse(stockCapacitySignature) as Array<{
      key: string;
      itemId: string;
      quantity: number;
      variantId: string | null;
      addonIds: string[];
      excludedIngredientIds: string[];
    }>;
    return rows.map((line) => ({
      key: line.key,
      quantity: line.quantity,
      item: { id: line.itemId } as MenuProduct,
      variantId: line.variantId,
      addons: line.addonIds.map((id) => ({ id }) as AddonOption),
      excludedIngredientIds: line.excludedIngredientIds,
    }));
  }, [stockCapacitySignature]);

  useEffect(() => {
    let active = true;
    if (!productDialog) { setSelectedStockCapacity(null); return () => { active = false; }; }
    const variant = variants.find((entry) => entry.id === selectedVariantId);
    const addons = addonGroups.flatMap((group) => (selectedAddonIds[group.id] ?? []).map((id) => group.options.find((option) => option.id === id)).filter((option): option is AddonOption => Boolean(option)));
    void getMenuCapacity({ item: productDialog, variantId: variant?.id ?? null, addons, excludedIngredientIds }, stockCapacityLines).then((capacity) => { if (active) setSelectedStockCapacity(capacity); }).catch(() => { if (active) setSelectedStockCapacity(0); });
    return () => { active = false; };
  }, [productDialog?.id, selectedVariantId, selectedAddonIds, excludedIngredientIds, restaurantId, stockCapacityLines]);

  useEffect(() => {
    let active = true;
    void Promise.all(stockCapacityLines.map(async (line) => [
      line.key,
      await getMenuCapacity(line, stockCapacityLines.filter((other) => other.key !== line.key)).catch(() => 0),
    ] as const)).then((entries) => {
      if (active) setCartStockCapacities(Object.fromEntries(entries));
    });
    return () => { active = false; };
  }, [stockCapacityLines, restaurantId]);

  const addConfiguredProduct = async () => {
    if (!productDialog) return;
    const variant = variants.find((option) => option.id === selectedVariantId);
    const addons = addonGroups.flatMap((group) =>
      (selectedAddonIds[group.id] ?? [])
        .map((id) => group.options.find((option) => option.id === id))
        .filter((option): option is AddonOption => Boolean(option)),
    );
    const invalidGroup = addonGroups.find((group) => {
      const count = selectedAddonIds[group.id]?.length ?? 0;
      return count < group.min_selections || count > group.max_selections;
    });

    if (invalidGroup) {
      setNotice({
        message: `${invalidGroup.name}: pilih ${invalidGroup.min_selections}–${invalidGroup.max_selections} opsi.`,
        type: "error",
      });
      return;
    }
    const omittedIngredients = visibleRecipeIngredients
      .filter((ingredient) => excludedIngredientIds.includes(ingredient.inventory_item_id))
      .map((ingredient) => ingredient.name);
    const kitchenNotes = [
      omittedIngredients.length ? `Tidak menggunakan: ${omittedIngredients.join(", ")}` : "",
      selectedItemNote.trim(),
    ].filter(Boolean).join(". ");
    const capacityLine = { item: productDialog, variantId: variant?.id ?? null, addons, excludedIngredientIds: [...excludedIngredientIds] };
    try {
      const maxQuantity = await getMenuCapacity(capacityLine, [...cart, ...orderAdditionCart]);
      if (selectedQuantity > maxQuantity) {
        setNotice({ message: `Stok tersisa hanya cukup untuk ${maxQuantity} porsi dengan pilihan ini.`, type: "error" });
        return;
      }
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : "Stok menu gagal diperiksa.", type: "error" });
      return;
    }
    const configuredLine = {
      key: crypto.randomUUID(),
      item: productDialog,
      quantity: selectedQuantity,
      variantId: variant?.id ?? null,
      variantName: variant?.name ?? null,
      unitPrice: Number(variant?.price ?? productDialog.base_price),
      addons,
      notes: kitchenNotes,
      excludedIngredientIds: [...excludedIngredientIds],
    };
    if (addToOrderTarget)
      setOrderAdditionCart((current) => [...current, configuredLine]);
    else setCart((current) => [...current, configuredLine]);
    setProductDialog(null);
    setSelectedItemNote("");
  };

  const changeQuantity = (lineKey: string, amount: number) =>
    setCart((current) =>
      current
        .map((line) =>
          line.key === lineKey
            ? { ...line, quantity: line.quantity + amount }
            : line,
        )
        .filter((line) => line.quantity > 0),
    );

  const increaseSelectedQuantity = async () => {
    if (!productDialog) return;
    const variant = variants.find((entry) => entry.id === selectedVariantId);
    const addons = addonGroups.flatMap((group) => (selectedAddonIds[group.id] ?? []).map((id) => group.options.find((option) => option.id === id)).filter((option): option is AddonOption => Boolean(option)));
    try {
      const maxQuantity = await getMenuCapacity({ item: productDialog, variantId: variant?.id ?? null, addons, excludedIngredientIds }, [...cart, ...orderAdditionCart]);
      if (selectedQuantity >= maxQuantity) {
        setNotice({ message: `Stok saat ini hanya mencukupi maksimal ${maxQuantity} porsi untuk pilihan ini.`, type: "error" });
        return;
      }
      setSelectedQuantity((quantity) => quantity + 1);
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : "Stok menu gagal diperiksa.", type: "error" });
    }
  };

  const increaseCartLineQuantity = async (line: CartLine, isOrderAddition = false) => {
    try {
      const reserved = [...cart, ...orderAdditionCart].filter((entry) => entry.key !== line.key);
      const maxQuantity = await getMenuCapacity(line, reserved);
      if (line.quantity >= maxQuantity) {
        setNotice({ message: `Stok hanya mencukupi maksimal ${maxQuantity} porsi untuk pilihan ini.`, type: "error" });
        return;
      }
      if (isOrderAddition) setOrderAdditionCart((current) => current.map((entry) => entry.key === line.key ? { ...entry, quantity: entry.quantity + 1 } : entry));
      else changeQuantity(line.key, 1);
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : "Stok menu gagal diperiksa.", type: "error" });
    }
  };

  const changeLineNote = (lineKey: string, value: string) =>
    setCart((current) =>
      current.map((line) =>
        line.key === lineKey ? { ...line, notes: value } : line,
      ),
    );
  const submitOrder = async (payImmediately = false) => {
    if (serviceType === "takeaway" && menuItemsMissingPackaging.length > 0) {
      setNotice({ message: takeawayPackagingMessage, type: "error" });
      return;
    }
    if (serviceType === "takeaway" && isOnline && takeawayPackagingBlocked) {
      setNotice({ message: takeawayPackagingMessage || "Stok kemasan belum berhasil diperiksa. Periksa koneksi lalu coba lagi.", type: "error" });
      return;
    }
    if (!customerName.trim()) {
      setNotice({ message: "Nama pelanggan wajib diisi sebelum pesanan dikirim.", type: "error" });
      return;
    }
    if (
      payImmediately &&
      paymentMethod === "cash" &&
      Number(cashReceived) < checkoutTotal
    ) {
      setCheckoutError(
        "Uang yang dibayar pelanggan kurang dari total pesanan.",
      );
      return;
    }
    if (!cart.length || !user) return;
    setCheckoutError("");
    setSaving(true);
    setNotice(null);
    const orderKey = orderIdempotencyKey.current ?? crypto.randomUUID();
    orderIdempotencyKey.current = orderKey;
    const paymentKey = payImmediately
      ? directPaymentIdempotencyKey.current ?? crypto.randomUUID()
      : null;
    if (paymentKey) directPaymentIdempotencyKey.current = paymentKey;
    const orderItemsPayload = cart.map(
      ({ item, quantity, variantId, addons, notes: itemNotes, excludedIngredientIds: excludedIds }) => ({
        menu_item_id: item.id,
        quantity,
        notes: itemNotes.trim() || null,
        excluded_inventory_item_ids: excludedIds,
        ...(variantId ? { variant_id: variantId } : {}),
        addons: addons.map((addon) => ({ addon_id: addon.id, quantity: 1 })),
      }),
    );
    const draft: OfflineOrderDraft = {
      id: orderKey,
      userId: user.id,
      restaurantId,
      serviceType: serviceType === "takeaway" ? "takeaway" : "dine_in",
      items: orderItemsPayload,
      orderKey,
      paymentKey,
      payImmediately,
      paymentMethod: payImmediately ? paymentMethod : null,
      cashReceived: paymentMethod === "cash" ? Number(cashReceived) : 0,
      expectedTotal: checkoutTotal,
      tableId: serviceType === "dine_in" && tableId ? tableId : null,
      customerName: customerName.trim() || null,
      notes: notes.trim() || null,
      createdAt: new Date().toISOString(),
      status: "pending",
      message: null,
      orderNumber: null,
    };
    const clearSubmittedCart = () => {
      orderIdempotencyKey.current = null;
      directPaymentIdempotencyKey.current = null;
      setCart([]);
      setCartExpanded(false);
      setCheckoutOpen(false);
      setCashReceived("");
      setTableId("");
      setCustomerName("");
      setNotes("");
    };
    const keepForSync = async (errorMessage: string, retryable: boolean) => {
      const status = retryable ? "pending" : "attention";
      try {
        await saveOfflineOrder({ ...draft, status, message: errorMessage });
        if (retryable) clearSubmittedCart();
        setNotice({
          message: retryable
            ? "Transaksi tersimpan aman di perangkat dan akan disinkronkan otomatis saat koneksi pulih."
            : errorMessage,
          type: retryable ? "success" : "error",
        });
      } catch {
        setNotice({
          message: "Transaksi belum dikirim dan gagal disimpan ke antrean perangkat. Keranjang tetap tersedia; jangan tutup tab ini.",
          type: "error",
        });
      }
      setSaving(false);
    };

    if (!navigator.onLine) {
      await keepForSync("Menunggu koneksi internet untuk memeriksa menu dan stok.", true);
      return;
    }

    if (serviceType === "takeaway") {
      try {
        const shortages = await checkTakeawayPackagingStock(cart);
        setTakeawayPackagingShortages(shortages);
        setTakeawayPackagingCheckError("");
        if (shortages.length) {
          setSaving(false);
          return;
        }
      } catch {
        const message = "Stok kemasan belum berhasil diperiksa. Periksa koneksi lalu coba lagi.";
        setTakeawayPackagingCheckError(message);
        setCheckoutError(message);
        setSaving(false);
        return;
      }
    }

    const { data: latestAvailability, error: availabilityError } = await supabase
      .from("menu_items")
      .select("id, name, is_available, is_active")
      .eq("restaurant_id", restaurantId)
      .in("id", [...new Set(cart.map((line) => line.item.id))]);
    if (availabilityError) {
      await keepForSync(
        availabilityError.message,
        !navigator.onLine || isOfflineNetworkError(availabilityError),
      );
      return;
    }
    const latestById = new Map((latestAvailability ?? []).map((item) => [item.id, item]));
    const unavailableNames = cart
      .filter((line) => {
        const latest = latestById.get(line.item.id);
        return !latest || !latest.is_active || !latest.is_available;
      })
      .map((line) => line.item.name);
    if (unavailableNames.length) {
      setCart((current) => current.map((line) => {
        const latest = latestById.get(line.item.id);
        return {
          ...line,
          item: {
            ...line.item,
            is_available: Boolean(latest?.is_available && latest?.is_active),
          },
        };
      }));
      setNotice({
        message: `${[...new Set(unavailableNames)].join(", ")} sudah habis atau tidak tersedia. Hapus item tersebut dari keranjang untuk melanjutkan checkout.`,
        type: "error",
      });
      setSaving(false);
      return;
    }

    try {
      await saveOfflineOrder({ ...draft, status: "sending" }, false);
    } catch {
      await keepForSync("Penyimpanan transaksi di perangkat gagal.", false);
      return;
    }
    const { data: orderId, error: orderError } = await supabase.rpc(
      "create_order",
      {
        p_restaurant_id: restaurantId,
        p_service_type: serviceType,
        p_items: orderItemsPayload,
        p_idempotency_key: orderKey,
        p_table_id: serviceType === "dine_in" && tableId ? tableId : null,
        p_customer_name: customerName.trim() || null,
        p_customer_phone: null,
        p_promotion_code: null,
        p_notes: notes.trim() || null,
        p_qr_token: null,
      },
    );
    if (orderError || !orderId) {
      if (orderError?.message.includes("TAKEAWAY_PACKAGING_STOCK_UNAVAILABLE")) {
        const shortageDetails = orderError.message.split("TAKEAWAY_PACKAGING_STOCK_UNAVAILABLE:")[1]?.trim() ?? "periksa stok kemasan";
        const message = `Stok kemasan habis: ${shortageDetails}. Tambah stok untuk melanjutkan.`;
        setTakeawayPackagingCheckError(message);
        setCheckoutError(message);
        await saveOfflineOrder({ ...draft, status: "attention", message }).catch(() => undefined);
        setSaving(false);
        return;
      }
      await keepForSync(
        orderError?.message ?? "Pesanan gagal dibuat.",
        !navigator.onLine || isOfflineNetworkError(orderError),
      );
      return;
    }
    const { data: order, error: orderReadError } = await supabase
      .from("orders")
      .select("order_number, service_order_number, invoice_number, total_amount")
      .eq("id", orderId)
      .single();
    if (orderReadError || !order) {
      await keepForSync(orderReadError?.message ?? "Detail pesanan belum dapat dibaca.", !navigator.onLine || isOfflineNetworkError(orderReadError));
      return;
    }
    if (operationalMode === "conventional" && order) {
      setPrintTicket({
        kind: "kitchen",
        restaurantName,
        restaurantAddress:
          [restaurantAddress, restaurantCity].filter(Boolean).join(", ") ||
          null,
        restaurantPhone,
        orderNumber: order.service_order_number,
        invoiceNumber: order.invoice_number,
        customerName: customerName.trim() || "Pelanggan Umum",
        serviceType,
        tableName:
          serviceType === "dine_in"
            ? (tables.find((table) => table.id === tableId)?.table_name ?? null)
            : null,
        createdAt: new Date().toISOString(),
        notes: notes.trim() || null,
        totalAmount: Number(order.total_amount),
        lines: cart.map((line) => ({
          quantity: line.quantity,
          name: line.item.name,
          details: [
            ...(line.variantName ? [`Varian: ${line.variantName}`] : []),
            ...line.addons.map((addon) => `Add-on: ${addon.name}`),
            ...(serviceType === "takeaway"
              ? takeawayPackaging
                  .filter((row) => row.menu_item_id === line.item.id)
                  .map(
                    (row) =>
                      `Kemasan: ${row.packaging_name} · ${rupiah(Number(row.quantity) * Number(row.unit_price))}/porsi`,
                  )
              : []),
          ],
          notes: line.notes || null,
        })),
      });
    }
    const { error: kitchenError } = await supabase.rpc("confirm_order", {
      p_order_id: orderId,
    });
    if (kitchenError) {
      await keepForSync(
        `Pesanan ${order.service_order_number} sudah dibuat, tetapi belum dapat dikirim ke dapur: ${kitchenError.message}`,
        !navigator.onLine || isOfflineNetworkError(kitchenError),
      );
      return;
    }
    if (payImmediately) {
      const amount = Number(order.total_amount);
      const { data: paymentId, error: paymentError } = await supabase.rpc(
        "create_order_payment",
        {
          p_order_id: orderId,
          p_payment_method: paymentMethod,
          p_amount: amount,
          p_idempotency_key: paymentKey,
          p_payment_provider: null,
          p_notes: null,
        },
      );
      if (paymentError || !paymentId) {
        await keepForSync(
          `Pesanan dibuat, tetapi pembayaran gagal: ${paymentError?.message ?? "coba catat pembayaran dari menu Pesanan."}`,
          !navigator.onLine || isOfflineNetworkError(paymentError),
        );
        return;
      }
      const { error: completeError } = await supabase.rpc(
        "complete_order_payment",
        {
          p_payment_id: paymentId,
          p_cash_received: paymentMethod === "cash" ? Number(cashReceived) : 0,
          p_transaction_reference: null,
        },
      );
      if (completeError) {
        await keepForSync(
          `Pesanan dibuat, tetapi pembayaran belum selesai: ${completeError.message}`,
          !navigator.onLine || isOfflineNetworkError(completeError),
        );
        return;
      }
    }
    try {
      await removeOfflineOrder(draft.id);
    } catch {
      // Keep the durable idempotent attempt; startup recovery can replay it safely.
    }
    clearSubmittedCart();
    setNotice({
      message: `Pesanan ${order.service_order_number} berhasil dibuat${operationalMode === "conventional" ? " dan tiket dicetak" : ""} · total ${rupiah(Number(order.total_amount))}.`,
      type: "success",
    });
    setSaving(false);
  };

  const advanceOrder = async (order: OrderRow) => {
    const status = nextStatus[order.order_status];
    if (!status) return;
    if (status === "completed" && orderDetailsLoading) return;
    if (
      status === "completed" &&
      orderItems.some(
        (item) =>
          item.kitchen_status &&
          !["ready", "served"].includes(item.kitchen_status),
      )
    ) {
      setNotice({
        message: "Masih ada menu tambahan yang belum siap di dapur.",
        type: "error",
      });
      return;
    }
    if (
      status === "completed" &&
      Number(order.paid_amount ?? 0) < Number(order.total_amount)
    ) {
      setNotice({
        message:
          "Pembayaran belum lunas. Catat pembayaran terlebih dahulu sebelum menyelesaikan pesanan.",
        type: "error",
      });
      return;
    }
    const rpcName =
      status === "confirmed"
        ? "confirm_order"
        : status === "preparing"
          ? "start_order_preparation"
          : status === "ready"
            ? "mark_order_ready"
            : "complete_order";
    const { error } = await supabase.rpc(rpcName, { p_order_id: order.id });
    if (error) setNotice({ message: error.message, type: "error" });
    else {
      setNotice({
        message: `Pesanan ${order.service_order_number} diperbarui.`,
        type: "success",
      });
      await loadOrders();
      const { data: refreshedOrder } = await supabase
        .from("orders")
        .select(
          "id, order_number, service_order_number, order_status, service_type, table_id, table_name, customer_name, subtotal, discount_amount, tax_amount, tax_rate_snapshot, service_charge, total_amount, created_at, notes, cancellation_reason, created_by, qr_session_id, invoice_number",
        )
        .eq("id", order.id)
        .eq("restaurant_id", restaurantId)
        .maybeSingle();
      if (refreshedOrder)
        setSelectedOrder((current) =>
          current?.id === order.id
            ? { ...current, ...refreshedOrder }
            : current,
        );
    }
  };

  const submitCancelOrder = async () => {
    if (!cancelTarget || !canCancelOrders) return;
    const reason = cancellationReasons.find(
      (item) => item.id === cancelReasonId,
    );
    if (!reason) return;
    setSaving(true);
    const { error } = await supabase.rpc("cancel_order", {
      p_order_id: cancelTarget.id,
      p_reason: reason.name,
    });
    if (error) setNotice({ message: error.message, type: "error" });
    else
      setNotice({
        message: `Pesanan ${cancelTarget.service_order_number} dibatalkan dengan alasan: ${reason.name}. Invoice dan riwayat pembayarannya tetap tersimpan.`,
        type: "success",
      });
    if (!error) {
      setSelectedOrder(null);
      setDetailPaymentConfirmOpen(false);
    }
    setSaving(false);
    setCancelTarget(null);
    setCancelReasonId("");
    if (!error) await loadOrders();
  };

  const loadOrderDetails = useCallback(
    async (orderId: string, currentOrderStatus?: string) => {
      setOrderDetailsLoading(true);
      const { data: items, error: itemError } = await supabase
        .from("order_items")
        .select(
          "id, menu_item_id, menu_item_name, quantity, unit_price, notes, kitchen_batch_number, created_at",
        )
        .eq("order_id", orderId)
        .eq("restaurant_id", restaurantId)
        .order("created_at", { ascending: true });
      const itemIds = (items ?? []).map((item) => item.id);
      const menuItemIds = [...new Set((items ?? []).map((item) => item.menu_item_id).filter((id): id is string => Boolean(id)))];
      const { data: menuImages } = menuItemIds.length
        ? await supabase
            .from("menu_items")
            .select("id, image_url")
            .eq("restaurant_id", restaurantId)
            .in("id", menuItemIds)
        : { data: [] };
      const menuImageById = new Map(
        (menuImages ?? []).map((menuItem) => [menuItem.id, menuItem.image_url]),
      );
      const [
        { data: variants, error: variantError },
        { data: addons, error: addonError },
        { data: packaging, error: packagingError },
        { data: kitchenStatuses, error: kitchenStatusError },
      ] = itemIds.length
        ? await Promise.all([
            supabase
              .from("order_item_variants")
              .select("order_item_id, variant_name, quantity, unit_price")
              .in("order_item_id", itemIds)
              .eq("restaurant_id", restaurantId),
            supabase
              .from("order_item_addons")
              .select("order_item_id, addon_name, quantity, unit_price, notes")
              .in("order_item_id", itemIds)
              .eq("restaurant_id", restaurantId),
            supabase
              .from("order_item_packaging")
              .select("order_item_id, packaging_name, quantity, unit_price")
              .in("order_item_id", itemIds)
              .eq("restaurant_id", restaurantId),
            supabase.rpc("get_order_item_kitchen_statuses", {
              p_order_id: orderId,
            }),
          ])
        : [
            { data: [], error: null },
            { data: [], error: null },
            { data: [], error: null },
            { data: [], error: null },
          ];
      const error =
        itemError ?? variantError ?? addonError ?? packagingError ?? kitchenStatusError;
      if (error) setNotice({ message: error.message, type: "error" });
      const kitchenStatusByItem = new Map<string, string>(
        (kitchenStatuses ?? []).map(
          (status: { order_item_id: string; event_type: string }) => [
            status.order_item_id,
            status.event_type,
          ],
        ),
      );
      const orderStageStatus: Record<string, string> = {
        confirmed: "accepted",
        preparing: "started",
        ready: "ready",
      };
      const stageRank: Record<string, number> = {
        queued: 0,
        accepted: 1,
        recalled: 1,
        started: 2,
        ready: 3,
        served: 4,
      };
      const orderStage = orderStageStatus[currentOrderStatus ?? ""];
      setOrderItems(
        (items ?? []).map((item) => {
          const itemStage = kitchenStatusByItem.get(item.id) ?? null;
          const orderStageIsAhead =
            item.kitchen_batch_number === 1 &&
            orderStage &&
            (stageRank[itemStage ?? "queued"] ?? 0) < stageRank[orderStage];
          return {
            ...item,
            image_url: item.menu_item_id ? menuImageById.get(item.menu_item_id) ?? null : null,
            kitchen_status: orderStageIsAhead ? orderStage : itemStage,
            variants: (variants ?? []).filter(
              (variant) => variant.order_item_id === item.id,
            ),
            addons: (addons ?? []).filter(
              (addon) => addon.order_item_id === item.id,
            ),
            packaging: (packaging ?? []).filter(
              (component) => component.order_item_id === item.id,
            ),
          };
        }),
      );
      setOrderDetailsLoading(false);
    },
    [restaurantId],
  );

  const openOrder = async (order: OrderRow) => {
    setSelectedOrder(order);
    setOrderPaymentMethod("");
    setCashReceived("");
    setOrderItems([]);
    await loadOrderDetails(order.id, order.order_status);
  };

  const printSelectedOrder = () => {
    if (!selectedOrder) return;
    setPrintTicket({
      kind: "bill",
      restaurantName,
      restaurantAddress:
        [restaurantAddress, restaurantCity].filter(Boolean).join(", ") || null,
      restaurantPhone,
      orderNumber: selectedOrder.service_order_number,
      orderStatusLabel:
        statusLabels[selectedOrder.order_status] ?? selectedOrder.order_status,
      cancellationReason: selectedOrder.cancellation_reason,
      invoiceNumber: selectedOrder.invoice_number ?? null,
      customerName: selectedOrder.customer_name ?? "Pelanggan",
      serviceType: selectedOrder.service_type,
      tableName: selectedOrder.table_id
        ? (orderTableLabelsById[selectedOrder.table_id] ??
          selectedOrder.table_name)
        : selectedOrder.table_name,
      createdAt: selectedOrder.created_at,
      paidAt: selectedOrder.paid_at ?? null,
      createdByName: selectedOrder.created_by_name,
      notes: selectedOrder.notes,
      receiptImageUrl: receiptSettings.receipt_image_url,
      receiptHeader: receiptSettings.receipt_header,
      receiptFooter: receiptSettings.receipt_footer,
      subtotal: Number(selectedOrder.subtotal),
      discountAmount: Number(selectedOrder.discount_amount ?? 0),
      taxLabel:
        Number(selectedOrder.tax_rate_snapshot ?? 0) > 0
          ? `${taxConfig?.name ?? "Pajak"} (${Number(selectedOrder.tax_rate_snapshot)}%)`
          : taxConfig?.name,
      taxAmount: Number(selectedOrder.tax_amount ?? 0),
      serviceLabel: chargeConfig?.name ?? "Biaya layanan",
      serviceAmount: Number(selectedOrder.service_charge ?? 0),
      roundingAmount:
        Number(selectedOrder.total_amount) -
        (Number(selectedOrder.subtotal) -
          Number(selectedOrder.discount_amount ?? 0) +
          Number(selectedOrder.tax_amount ?? 0) +
          Number(selectedOrder.service_charge ?? 0)),
      totalAmount: Number(selectedOrder.total_amount),
      paidAmount: Number(selectedOrder.paid_amount ?? 0),
      paymentSummary:
        selectedOrder.payment_methods
          ?.map(
            (method) =>
              ({
                cash: "Tunai",
                bank_transfer: "Transfer bank",
                qris: "QRIS",
                debit_card: "Kartu debit",
                credit_card: "Kartu kredit",
                e_wallet: "Dompet digital",
                cryptocurrency: "Cryptocurrency",
              })[method] ?? method,
          )
          .join(", ") || null,
      paymentDetails: selectedOrder.payment_details?.map((payment) => ({
        method:
          {
            cash: "Tunai",
            bank_transfer: "Transfer bank",
            qris: "QRIS",
            debit_card: "Kartu debit",
            credit_card: "Kartu kredit",
            e_wallet: "Dompet digital",
            cryptocurrency: "Cryptocurrency",
          }[payment.method] ?? payment.method,
        amount: payment.amount,
      })),
      cashReceived: selectedOrder.has_cash_payment
        ? Number(selectedOrder.cash_received_amount ?? 0)
        : null,
      changeAmount: selectedOrder.has_cash_payment
        ? Number(selectedOrder.change_amount ?? 0)
        : null,
      lines: orderItems.map((item) => ({
        quantity: Number(item.quantity),
        name: item.menu_item_name,
        details: [
          ...item.variants.map((variant) => `Varian: ${variant.variant_name}`),
          ...item.addons.map(
            (addon) =>
              `Add-on: ${addon.addon_name}${Number(addon.unit_price) > 0 ? ` (+${rupiah(Number(addon.unit_price) * Number(addon.quantity))})` : ""}`,
          ),
          ...item.packaging.map(
            (component) =>
              `Kemasan: ${component.packaging_name} · ${rupiah(Number(component.quantity) * Number(component.unit_price))}/porsi`,
          ),
        ],
        notes: item.notes,
        lineTotal:
          Number(item.quantity) *
          (Number(item.unit_price) +
            item.addons.reduce(
              (sum, addon) =>
                sum + Number(addon.unit_price) * Number(addon.quantity),
              0,
            ) +
            item.packaging.reduce(
              (sum, component) =>
                sum + Number(component.quantity) * Number(component.unit_price),
              0,
            )),
      })),
    });
  };

  const printSelectedKitchenTicket = () => {
    if (!selectedOrder || selectedOrder.order_status === "cancelled" || !orderItems.length) return;
    setPrintTicket({
      kind: "kitchen",
      restaurantName,
      restaurantAddress: [restaurantAddress, restaurantCity].filter(Boolean).join(", ") || null,
      restaurantPhone,
      orderNumber: selectedOrder.service_order_number,
      invoiceNumber: null,
      customerName: selectedOrder.customer_name ?? "Pelanggan",
      serviceType: selectedOrder.service_type,
      tableName: selectedOrder.table_id
        ? (orderTableLabelsById[selectedOrder.table_id] ?? selectedOrder.table_name)
        : selectedOrder.table_name,
      createdAt: selectedOrder.created_at,
      notes: selectedOrder.notes,
      totalAmount: Number(selectedOrder.total_amount),
      lines: orderItems.map((item) => ({
        quantity: Number(item.quantity),
        name: item.menu_item_name,
        details: [
          ...item.variants.map((variant) => `Varian: ${variant.variant_name}`),
          ...item.addons.map((addon) => `Add-on: ${addon.addon_name}${Number(addon.quantity) > 1 ? ` × ${Number(addon.quantity)}` : ""}`),
          ...item.packaging.map((component) => `Kemasan: ${component.packaging_name}${Number(component.quantity) > 1 ? ` × ${Number(component.quantity)}` : ""}`),
        ],
        notes: item.notes,
      })),
    });
  };

  useEffect(() => {
    if (
      operationalMode === "conventional" &&
      ["confirmed", "preparing", "ready", "served"].includes(statusFilter)
    )
      setStatusFilter("all");
  }, [mode, operationalMode, statusFilter]);
  useEffect(() => {
    const orderId = selectedOrder?.id;
    if (mode !== "orders" || !orderId) return;
    let refreshTimer: number | undefined;
    const refreshDetails = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        void supabase
          .from("orders")
          .select(
            "id, order_number, service_order_number, order_status, service_type, table_id, table_name, customer_name, subtotal, discount_amount, tax_amount, tax_rate_snapshot, service_charge, total_amount, created_at, notes, cancellation_reason, created_by, qr_session_id, invoice_number",
          )
          .eq("id", orderId)
          .eq("restaurant_id", restaurantId)
          .maybeSingle()
          .then(({ data }) => {
            if (data) {
              setSelectedOrder((current) =>
                current?.id === orderId ? { ...current, ...data } : current,
              );
              void loadOrderDetails(orderId, data.order_status);
            } else {
              void loadOrderDetails(orderId, selectedOrder?.order_status);
            }
          });
      }, 180);
    };
    const channel = supabase
      .channel(`order-progress-${orderId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `id=eq.${orderId}`,
        },
        refreshDetails,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "order_kitchen_events",
          filter: `order_id=eq.${orderId}`,
        },
        refreshDetails,
      )
      .subscribe();
    return () => {
      window.clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [mode, restaurantId, selectedOrder?.id, loadOrderDetails]);

  const appendItemsToOrder = async () => {
    if (!addToOrderTarget || !orderAdditionCart.length) return;
    setSaving(true);
    const key = appendOrderIdempotencyKey.current ?? crypto.randomUUID();
    appendOrderIdempotencyKey.current = key;
    const { error } = await supabase.rpc(
      "append_items_to_unpaid_dine_in_order",
      {
        p_order_id: addToOrderTarget.id,
        p_items: orderAdditionCart.map(
          ({ item, quantity, variantId, addons, notes: itemNotes, excludedIngredientIds: excludedIds }) => ({
            menu_item_id: item.id,
            quantity,
            notes: itemNotes.trim() || null,
            excluded_inventory_item_ids: excludedIds,
            ...(variantId ? { variant_id: variantId } : {}),
            addons: addons.map((addon) => ({
              addon_id: addon.id,
              quantity: 1,
            })),
          }),
        ),
        p_idempotency_key: key,
      },
    );
    if (error) {
      setNotice({ message: error.message, type: "error" });
      setSaving(false);
      return;
    }
    appendOrderIdempotencyKey.current = null;
    setOrderAdditionCart([]);
    setOrderCatalogOpen(false);
    setAddToOrderTarget(null);
    setSaving(false);
    await loadOrders();
    const [{ data: refreshedOrder }, { data: payments }] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "subtotal, discount_amount, tax_amount, service_charge, total_amount, order_status, updated_at",
        )
        .eq("id", addToOrderTarget.id)
        .eq("restaurant_id", restaurantId)
        .single(),
      supabase
        .from("order_payments")
        .select("amount")
        .eq("order_id", addToOrderTarget.id)
        .eq("restaurant_id", restaurantId)
        .eq("payment_status", "completed"),
    ]);
    const updatedOrder = {
      ...addToOrderTarget,
      ...(refreshedOrder ?? {}),
      paid_amount: (payments ?? []).reduce(
        (sum, payment) => sum + Number(payment.amount),
        0,
      ),
    };
    if (operationalMode === "conventional") {
      setPrintTicket({
        kind: "kitchen",
        restaurantName,
        restaurantAddress:
          [restaurantAddress, restaurantCity].filter(Boolean).join(", ") ||
          null,
        restaurantPhone,
        orderNumber: addToOrderTarget.service_order_number,
        invoiceNumber: addToOrderTarget.invoice_number ?? null,
        customerName: addToOrderTarget.customer_name ?? "Pelanggan",
        serviceType: addToOrderTarget.service_type,
        tableName: addToOrderTarget.table_name,
        createdAt: new Date().toISOString(),
        notes: addToOrderTarget.notes,
        totalAmount: Number(
          refreshedOrder?.total_amount ?? addToOrderTarget.total_amount,
        ),
        lines: orderAdditionCart.map((line) => ({
          quantity: line.quantity,
          name: line.item.name,
          details: [
            ...(line.variantName ? [`Varian: ${line.variantName}`] : []),
            ...line.addons.map((addon) => `Add-on: ${addon.name}`),
          ],
          notes: line.notes || null,
        })),
      });
    }
    setOrders((current) =>
      current.map((order) =>
        order.id === updatedOrder.id ? { ...order, ...updatedOrder } : order,
      ),
    );
    await loadOrderDetails(updatedOrder.id, updatedOrder.order_status);
    setSelectedOrder(updatedOrder);
    setNotice({
      message:
        operationalMode === "conventional"
          ? `Tiket tambahan ${addToOrderTarget.service_order_number} berhasil dicetak.`
          : `Item tambahan masuk ke ${addToOrderTarget.service_order_number} dan dikirim ke antrean dapur.`,
      type: "success",
    });
  };

  const recordPayment = async (order: OrderRow) => {
    const outstanding = Math.max(
      0,
      Number(order.total_amount) - Number(order.paid_amount ?? 0),
    );
    if (
      !orderPaymentSettingsLoaded ||
      orderPaymentSettingsError ||
      !enabledPaymentMethods.includes(orderPaymentMethod)
    ) {
      const message =
        "Pilih metode pembayaran yang aktif sebelum mencatat pembayaran.";
      setDetailPaymentError(message);
      setNotice({ message, type: "error" });
      return;
    }
    if (orderPaymentMethod === "cash" && Number(cashReceived) < outstanding) {
      const message =
        "Nominal uang tunai harus sama dengan atau lebih besar dari tagihan.";
      setDetailPaymentError(message);
      setNotice({ message, type: "error" });
      return;
    }
    setSaving(true);
    setDetailPaymentError("");
    const { data: paymentId, error: createError } = await supabase.rpc(
      "create_order_payment",
      {
        p_order_id: order.id,
        p_payment_method: orderPaymentMethod,
        p_amount: outstanding,
        p_idempotency_key: crypto.randomUUID(),
        p_payment_provider: null,
        p_notes: null,
      },
    );
    if (createError || !paymentId) {
      const message = createError?.message ?? "Pembayaran gagal dibuat.";
      setDetailPaymentError(message);
      setNotice({ message, type: "error" });
      setSaving(false);
      return;
    }
    const { error: completeError } = await supabase.rpc(
      "complete_order_payment",
      {
        p_payment_id: paymentId,
        p_cash_received:
          orderPaymentMethod === "cash" ? Number(cashReceived) : 0,
        p_transaction_reference: null,
      },
    );
    if (completeError) {
      const message = `Pembayaran dibuat tetapi belum lunas: ${completeError.message}`;
      setDetailPaymentError(message);
      setNotice({ message, type: "error" });
      setSaving(false);
      return;
    }
    setCashReceived("");
    setOrderPaymentMethod("");
    setDetailPaymentConfirmOpen(false);
    setSelectedOrder(null);
    await loadOrders();
    setSaving(false);
    setNotice({
      message: `Pembayaran ${rupiah(outstanding)} berhasil dicatat.`,
      type: "success",
    });
  };

  if (mode === "pos")
    return (
      <Box>
        {printTicket && <PrintTicketView ticket={printTicket} />}
        {!isOnline && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            Koneksi internet terputus. Pesanan dapat disimpan di perangkat dan
            akan disinkronkan otomatis saat koneksi pulih. Stok dan harga akan
            divalidasi kembali ketika pesanan dikirim.
          </Alert>
        )}
        {offlineOrders.map((queued) => (
          <Alert
            key={queued.id}
            severity={queued.status === "attention" ? "error" : queued.status === "syncing" ? "info" : "warning"}
            onClose={queued.status === "attention" ? () => {
              void removeOfflineOrder(queued.id)
                .then(() => setOfflineOrders((current) => current.filter((row) => row.id !== queued.id)))
                .catch(() => setNotice({ message: "Draft gagal tidak dapat dihapus dari perangkat.", type: "error" }));
            } : undefined}
            sx={{ mb: 1.25 }}
          >
            {queued.status === "attention"
              ? queued.message ?? "Transaksi perlu ditinjau."
              : queued.status === "syncing"
                ? `Menyinkronkan transaksi dari ${new Date(queued.createdAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}…`
                : queued.message ?? "Pesanan tersimpan di perangkat dan menunggu koneksi untuk dikirim otomatis."}
          </Alert>
        ))}
        <FeedbackSnackbar open={Boolean(notice)} severity={notice?.type} message={notice?.message} onClose={() => setNotice(null)} />
        <Box
          ref={posGridRef}
          sx={{
            display: "grid",
            gridTemplateColumns: posWide
              ? "minmax(0, 1fr) 360px"
              : "minmax(0, 1fr)",
            gap: 2,
            alignItems: "start",
            transition: "grid-template-columns 220ms ease",
          }}
        >
          <Box
            sx={{ minWidth: 0, display: "grid", gap: 2, alignContent: "start", pb: posWide ? 0 : 11 }}
          >
            <Card
              elevation={0}
              sx={{
                border: "1px solid #eee7df",
                borderRadius: 3,
                background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)",
              }}
            >
              <CardContent
                sx={{
                  px: { xs: 1.25, sm: 1.5 },
                  py: { xs: 1.1, sm: 1.25 },
                  "&:last-child": { pb: { xs: 1.1, sm: 1.25 } },
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={1.25}
                  sx={{ width: "100%", alignItems: "center" }}
                >
                  <TextField
                    fullWidth
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Cari menu?"
                    slotProps={{
                      input: {
                        startAdornment: (
                          <SearchRoundedIcon sx={{ mr: 1, color: "#8b7764" }} />
                        ),
                      },
                    }}
                    sx={{
                      flex: 1,
                      minWidth: 0,
                      maxWidth: 560,
                      "& .MuiOutlinedInput-root": {
                        minHeight: 42,
                        borderRadius: 2.5,
                        bgcolor: "rgba(255,255,255,.82)",
                      },
                    }}
                  />
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ maxWidth: "100%", overflowX: "auto", pb: 0.25 }}
                  >
                    <Chip
                      clickable
                      label="Semua menu"
                      color={categoryId === "all" ? "primary" : "default"}
                      onClick={() => setCategoryId("all")}
                      sx={{
                        minHeight: 38,
                        fontWeight: 700,
                        px: 0.5,
                        flexShrink: 0,
                      }}
                    />
                    {categories.map((category) => (
                      <Chip
                        key={category.id}
                        clickable
                        icon={
                          /minum|drink|beverage|kopi|coffee|teh|tea|jus|juice|soda|latte|smoothie/i.test(
                            category.name,
                          ) ? (
                            <LocalCafeRoundedIcon />
                          ) : (
                            <RestaurantRoundedIcon />
                          )
                        }
                        label={category.name}
                        color={
                          categoryId === category.id ? "primary" : "default"
                        }
                        onClick={() => setCategoryId(category.id)}
                        sx={{
                          minHeight: 38,
                          fontWeight: 700,
                          px: 0.5,
                          flexShrink: 0,
                          "& .MuiChip-icon": { ml: 1, fontSize: 18 },
                        }}
                      />
                    ))}
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
            <Box sx={{ minWidth: 0 }}>
                {productsLoading ? (
                  <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
                    <CircularProgress />
                  </Box>
                ) : products.length === 0 ? (
                  <Box sx={{ py: 8, textAlign: "center" }}>
                    <Avatar
                      sx={{
                        mx: "auto",
                        mb: 1.5,
                        bgcolor: "#FDF1E7",
                        color: "#B45309",
                        width: 58,
                        height: 58,
                      }}
                    >
                      <ShoppingBagOutlinedIcon />
                    </Avatar>
                    <Typography sx={{ fontWeight: 800 }}>
                      Menu belum siap dijual
                    </Typography>
                    <Typography
                      color="text.secondary"
                      variant="body2"
                      sx={{ mt: 0.5 }}
                    >
                      Aktifkan produk dan ketersediaannya di menu restoran
                      terlebih dahulu.
                    </Typography>
                  </Box>
                ) : filteredProducts.length === 0 ? (
                  <Typography
                    color="text.secondary"
                    sx={{ py: 7, textAlign: "center" }}
                  >
                    Menu tidak ditemukan. Coba kata kunci atau kategori lain.
                  </Typography>
                ) : (
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(150px, 1fr))",
                      gap: 1.5,
                    }}
                  >
                    {filteredProducts.map((product) => {
                      const quantity = cart
                        .filter((line) => line.item.id === product.id)
                        .reduce((total, line) => total + line.quantity, 0);
                      const categoryName =
                        categories.find(
                          (category) => category.id === product.category_id,
                        )?.name ?? "";
                      const isDrink =
                        /minum|drink|beverage|kopi|coffee|teh|tea|jus|juice|soda|latte|smoothie/i.test(
                          categoryName + " " + product.name,
                        );
                      const palette = isDrink
                        ? {
                            background: "#E9F5F1",
                            border: "#CFE7DE",
                            foreground: "#28594F",
                            soft: "#D8EEE7",
                          }
                        : {
                            background: "#FFF3D8",
                            border: "#F0E1BD",
                            foreground: "#674B2D",
                            soft: "#F7E8C6",
                          };
                      return (
                        <Card
                          key={product.id}
                          variant="outlined"
                          sx={{
                            aspectRatio: "0.77",
                            minHeight: 195,
                            borderRadius: 3,
                            overflow: "hidden",
                            borderColor: palette.border,
                            bgcolor: palette.background,
                            transition:
                              "transform 180ms ease, box-shadow 180ms ease",
                            "&:hover": product.is_available
                              ? {
                                  transform: "translateY(-3px)",
                                  boxShadow: "0 12px 26px rgba(56,39,25,.13)",
                                }
                              : {},
                          }}
                        >
                          <CardActionArea
                            component="button"
                            disabled={!product.is_available || saving}
                            onClick={() => void openProduct(product)}
                            sx={{
                              height: "100%",
                              display: "block",
                              textAlign: "left",
                              bgcolor: palette.background,
                              "&.Mui-disabled": { opacity: 1 },
                            }}
                          >
                            <Box
                              sx={{
                                position: "absolute",
                                inset: 0,
                                overflow: "hidden",
                                filter: product.is_available
                                  ? "none"
                                  : "grayscale(1)",
                                background: isDrink
                                  ? "linear-gradient(155deg,#F1FAF7 0%,#E5F2EE 100%)"
                                  : "linear-gradient(155deg,#FFFAEF 0%,#F8EBCF 100%)",
                              }}
                            >
                              <Box
                                sx={{
                                  position: "absolute",
                                  zIndex: 1,
                                  top: 10,
                                  left: 10,
                                  right: 35,
                                }}
                              >
                                <Chip
                                  size="small"
                                  label={product.name}
                                  sx={{
                                    height: "auto",
                                    minHeight: 24,
                                    maxWidth: "100%",
                                    bgcolor: "rgba(255,255,255,.88)",
                                    color: "#25211D",
                                    fontSize: 11,
                                    fontWeight: 800,
                                    "& .MuiChip-label": {
                                      px: 1,
                                      py: 0.45,
                                      whiteSpace: "normal",
                                      display: "-webkit-box",
                                      WebkitLineClamp: 2,
                                      WebkitBoxOrient: "vertical",
                                      overflow: "hidden",
                                    },
                                  }}
                                />
                              </Box>
                              {quantity > 0 && (
                                <Box
                                  sx={{
                                    position: "absolute",
                                    zIndex: 2,
                                    top: 10,
                                    right: 9,
                                    minWidth: 25,
                                    height: 25,
                                    px: 0.5,
                                    borderRadius: "50%",
                                    display: "grid",
                                    placeItems: "center",
                                    bgcolor: "#B45309",
                                    color: "#fff",
                                    fontSize: 11,
                                    fontWeight: 850,
                                  }}
                                >
                                  {quantity}
                                </Box>
                              )}
                              {product.image_url && (
                                <Box
                                  component="img"
                                  src={product.image_url}
                                  alt={product.name}
                                  loading="lazy"
                                  onError={(event) => {
                                    event.currentTarget.style.display = "none";
                                  }}
                                  sx={{
                                    position: "absolute",
                                    zIndex: 1,
                                    left: "5%",
                                    top: "19%",
                                    width: "90%",
                                    height: "63%",
                                    objectFit: "contain",
                                    objectPosition: "center",
                                    transition: "transform 320ms ease",
                                    "&:hover": { transform: "scale(1.05)" },
                                  }}
                                />
                              )}
                              <Box
                                sx={{
                                  position: "absolute",
                                  zIndex: 2,
                                  left: 9,
                                  right: 9,
                                  bottom: 9,
                                  minHeight: 36,
                                  px: 1.15,
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 0.5,
                                  borderRadius: 2,
                                  bgcolor: "rgba(255,255,255,.91)",
                                  boxShadow: "0 2px 9px rgba(69,49,27,.08)",
                                  backdropFilter: "blur(5px)",
                                }}
                              >
                                <Typography
                                  sx={{
                                    color: "#2b2926",
                                    fontSize: 12,
                                    fontWeight: 850,
                                    whiteSpace: "nowrap",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                  }}
                                >
                                  {rupiah(Number(product.base_price))}
                                </Typography>
                                <ShoppingBagOutlinedIcon
                                  sx={{
                                    color: isDrink ? "#37816d" : "#78946c",
                                    fontSize: 17,
                                    flexShrink: 0,
                                  }}
                                />
                              </Box>
                            </Box>
                            {!product.is_available && (
                              <Typography
                                aria-label="Stok habis"
                                sx={{
                                  position: "absolute",
                                  zIndex: 4,
                                  top: "50%",
                                  left: "50%",
                                  width: "120%",
                                  transform:
                                    "translate(-50%,-50%) rotate(-18deg)",
                                  bgcolor: "rgba(255,255,255,.78)",
                                  color: "#c62828",
                                  textAlign: "center",
                                  fontSize: { xs: 18, sm: 21 },
                                  lineHeight: 1.15,
                                  fontWeight: 950,
                                  letterSpacing: ".08em",
                                  py: 0.65,
                                  textShadow: "0 1px 0 rgba(255,255,255,.9)",
                                  pointerEvents: "none",
                                }}
                              >
                                STOK HABIS
                              </Typography>
                            )}
                          </CardActionArea>
                        </Card>
                      );
                    })}
                  </Box>
                )}
            </Box>
          </Box>

          <Portal>
            <Fab
              color="primary"
              variant="extended"
              aria-label={`Buka keranjang, ${cart.reduce((count, line) => count + line.quantity, 0)} item`}
              onClick={() => setCartExpanded(true)}
              sx={{
                display: posWide || cartExpanded ? "none" : "inline-flex",
                position: "fixed",
                right: { xs: 12, sm: 24, md: 32 },
                bottom: "calc(env(safe-area-inset-bottom) + 12px)",
                zIndex: 1200,
                px: 2,
                boxShadow: "0 6px 20px rgba(88, 51, 20, .28)",
              }}
            >
              <Badge
                badgeContent={cart.reduce((count, line) => count + line.quantity, 0)}
                color="error"
                max={99}
                sx={{ mr: 1.25 }}
              >
                <ShoppingBagOutlinedIcon />
              </Badge>
              Keranjang
            </Fab>
          </Portal>
          <Drawer
            anchor="right"
            variant={posWide ? "permanent" : "temporary"}
            open={posWide || cartExpanded}
            onClose={() => setCartExpanded(false)}
            ModalProps={{ keepMounted: true }}
            slots={{ transition: CartDrawerSlide }}
            sx={{
              width: posWide ? 360 : 0,
              flexShrink: 0,
              "& .MuiDrawer-paper": {
                boxSizing: "border-box",
                width: posWide ? 360 : "min(100vw, 480px)",
                maxWidth: "100vw",
                height: posWide ? "calc(100dvh - 128px)" : "100dvh",
                top: posWide ? 104 : 0,
                position: posWide ? "sticky" : "fixed",
                overflow: "hidden",
                border: 0,
                borderRadius: posWide ? 3 : "20px 0 0 20px",
                bgcolor: "transparent",
                boxShadow: posWide ? "none" : "-8px 0 28px rgba(35,28,22,.16)",
              },
            }}
          >
          <Card
            elevation={0}
            role={!posWide ? "dialog" : undefined}
            aria-modal={!posWide ? true : undefined}
            aria-label={!posWide ? "Keranjang pesanan" : undefined}
            sx={{
              height: "100%",
              border: posWide ? "1px solid #e8e3dd" : 0,
              borderRadius: posWide ? 3 : "20px 0 0 20px",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            <CardContent
              sx={{
                p: 0,
                flex: 1,
                minHeight: 0,
                overflowY: "auto",
                pb: posWide ? 0 : "env(safe-area-inset-bottom)",
              }}
            >
              <Box
                sx={{
                  px: 2,
                  pt: posWide ? 1.8 : "calc(env(safe-area-inset-top) + 12px)",
                  pb: 1.8,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  bgcolor: "#fbf8f4",
                  borderBottom: "1px solid #eee6de",
                  position: "sticky",
                  top: 0,
                  zIndex: 2,
                }}
              >
                <Stack
                  direction="row"
                  spacing={1.2}
                  sx={{ alignItems: "center" }}
                >
                  <Avatar
                    sx={{
                      width: 42,
                      height: 42,
                      bgcolor: "#FDF1E7",
                      color: "#B45309",
                    }}
                  >
                    <ShoppingBagOutlinedIcon />
                  </Avatar>
                  <Box>
                    <Typography
                      variant="h6"
                      sx={{ fontWeight: 850, lineHeight: 1.25 }}
                    >
                      Keranjang
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {cart.reduce((count, line) => count + line.quantity, 0)}{" "}
                      item
                    </Typography>
                  </Box>
                </Stack>
              </Box>
              {unavailableCartLines.length > 0 && (
                <Alert
                  severity="error"
                  sx={{ mx: 1.5, mt: 1.25, borderRadius: 2 }}
                >
                  Stok habis:{" "}
                  {[
                    ...new Set(
                      unavailableCartLines.map((line) => line.item.name),
                    ),
                  ].join(", ")}
                  . Hapus item tersebut dari keranjang untuk checkout.
                </Alert>
              )}
              {cart.length === 0 ? (
                <Box sx={{ py: 4, px: 2.5, textAlign: "center" }}>
                  <Avatar
                    sx={{
                      mx: "auto",
                      mb: 1.2,
                      width: 48,
                      height: 48,
                      bgcolor: "#f5f1ec",
                      color: "#967d68",
                    }}
                  >
                    <ShoppingBagOutlinedIcon />
                  </Avatar>
                  <Typography sx={{ fontWeight: 800 }}>
                    Siap menerima pesanan?
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 0.4, maxWidth: 230, mx: "auto" }}
                  >
                    Ketuk menu pilihan pelanggan untuk mulai mengisi keranjang.
                  </Typography>
                </Box>
              ) : (
                <Stack
                  spacing={0}
                  sx={{
                    maxHeight: posWide ? "calc(100vh - 475px)" : "min(42dvh, 420px)",
                    minHeight: 100,
                    overflow: "auto",
                    px: 1.5,
                  }}
                >
                  {cart.map((line) => (
                    <Box
                      key={line.key}
                      sx={{ py: 1.5, borderBottom: "1px solid #f0ebe6" }}
                    >
                      <Stack
                        direction="row"
                        spacing={1.2}
                        sx={{ alignItems: "flex-start" }}
                      >
                        <Box
                          sx={{
                            width: 54,
                            height: 54,
                            flexShrink: 0,
                            borderRadius: 2,
                            overflow: "hidden",
                            bgcolor: "#f3e8dc",
                            display: "grid",
                            placeItems: "center",
                            color: "#9b5b2d",
                            fontWeight: 850,
                            position: "relative",
                          }}
                        >
                          {line.item.name.slice(0, 1).toUpperCase()}
                          {line.item.image_url && (
                            <Box
                              component="img"
                              src={line.item.image_url}
                              alt=""
                              onError={(event) => {
                                event.currentTarget.style.display = "none";
                              }}
                              sx={{
                                position: "absolute",
                                inset: 0,
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                              }}
                            />
                          )}
                        </Box>
                        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: 800, lineHeight: 1.3 }}
                          >
                            {line.item.name}
                          </Typography>
                          {!line.item.is_available && (
                            <Typography
                              variant="caption"
                              color="error.main"
                              sx={{ display: "block", fontWeight: 750 }}
                            >
                              Stok habis — hapus item untuk lanjut
                            </Typography>
                          )}
                          {line.variantName && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ display: "block" }}
                            >
                              <Box
                                component="span"
                                sx={{ fontWeight: 750, color: "#51483f" }}
                              >
                                Varian:
                              </Box>{" "}
                              {line.variantName}
                            </Typography>
                          )}
                          {line.addons.length > 0 && (
                            <Box sx={{ mt: 0.25 }}>
                              <Typography
                                variant="caption"
                                sx={{
                                  display: "block",
                                  fontWeight: 750,
                                  color: "#51483f",
                                }}
                              >
                                Add-on:
                              </Typography>
                              {line.addons.map((addon) => (
                                <Typography
                                  key={addon.id}
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ display: "block", pl: 0.5 }}
                                >
                                  - {addon.name}
                                  {Number(addon.price_delta) > 0 &&
                                    ` (+Rp. ${Number(addon.price_delta).toLocaleString("id-ID")})`}
                                </Typography>
                              ))}
                            </Box>
                          )}
                          {serviceType === "takeaway" && takeawayPackaging.some((row) => row.menu_item_id === line.item.id) && (
                            <Box sx={{ mt: 0.25 }}>
                              <Typography variant="caption" sx={{ display: "block", fontWeight: 750, color: "#51483f" }}>Kemasan takeaway:</Typography>
                              {takeawayPackaging.filter((row) => row.menu_item_id === line.item.id).map((row) => (
                                <Typography key={row.inventory_item_id} variant="caption" color="text.secondary" sx={{ display: "block", pl: 0.5 }}>
                                  - {row.packaging_name} · {rupiah(Number(row.quantity) * Number(row.unit_price))}/porsi
                                </Typography>
                              ))}
                            </Box>
                          )}
                        </Box>
                        <Stack
                          spacing={0.2}
                          sx={{ alignItems: "center", flexShrink: 0 }}
                        >
                          <Stack
                            direction="row"
                            spacing={0.25}
                            sx={{ alignItems: "center" }}
                          >
                            <IconButton
                              size="medium"
                              aria-label={"Kurangi " + line.item.name}
                              onClick={() => changeQuantity(line.key, -1)}
                              sx={{
                                width: 40,
                                height: 40,
                                border: "1px solid #e8e3dd",
                              }}
                            >
                              <RemoveRoundedIcon fontSize="small" />
                            </IconButton>
                            <Typography
                              sx={{
                                minWidth: 26,
                                textAlign: "center",
                                fontWeight: 800,
                              }}
                            >
                              {line.quantity}
                            </Typography>
                            <IconButton
                              size="medium"
                              aria-label={"Tambah " + line.item.name}
                              disabled={line.quantity >= (cartStockCapacities[line.key] ?? 999999)}
                              onClick={() => void increaseCartLineQuantity(line)}
                              sx={{
                                width: 40,
                                height: 40,
                                border: "1px solid #e8e3dd",
                              }}
                            >
                              <AddRoundedIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ whiteSpace: "nowrap", fontWeight: 700 }}
                          >
                            {rupiah(
                              line.unitPrice +
                                line.addons.reduce(
                                  (sum, addon) =>
                                    sum + Number(addon.price_delta),
                                  0,
                                ),
                            )}{" "}
                            / item
                          </Typography>
                        </Stack>
                      </Stack>
                      <TextField
                        size="small"
                        fullWidth
                        value={line.notes}
                        onChange={(event) =>
                          changeLineNote(line.key, event.target.value)
                        }
                        placeholder="Contoh: tanpa pedas, sambal dipisah"
                        slotProps={{ htmlInput: { maxLength: 200 } }}
                        label="Catatan untuk dapur (opsional)"
                        sx={{
                          mt: 1.1,
                          "& .MuiOutlinedInput-root": { borderRadius: 2 },
                        }}
                      />
                    </Box>
                  ))}
                </Stack>
              )}
              <Box
                sx={{
                  px: 2,
                  pt: 1.5,
                  pb: 2,
                  borderTop: cart.length ? "1px solid #eee6de" : "none",
                }}
              >
                <Stack spacing={1.25} sx={{ "& .MuiOutlinedInput-root": { borderRadius: 2.5 } }}>
                  <Typography
                    variant="caption"
                    sx={{
                      color: "#8a7462",
                      fontWeight: 800,
                      letterSpacing: ".05em",
                    }}
                  >
                    JENIS LAYANAN
                  </Typography>
                  <Stack
                    direction="row"
                    sx={{
                      width: "100%",
                      borderRadius: 2.5,
                      overflow: "hidden",
                      border: "1px solid #d9cfc3",
                      bgcolor: "#fff",
                    }}
                  >
                    <Button
                      fullWidth
                      variant={serviceType === "dine_in" ? "contained" : "text"}
                      onClick={() => setServiceType("dine_in")}
                      sx={{
                        minHeight: 46,
                        borderRadius: 0,
                        fontWeight: 800,
                        boxShadow: "none",
                        borderRight: "1px solid #e7dfd7",
                        "&:hover": { boxShadow: "none" },
                      }}
                    >
                      Dine In
                    </Button>
                    <Button
                      fullWidth
                      variant={
                        serviceType === "takeaway" ? "contained" : "text"
                      }
                      onClick={() => setServiceType("takeaway")}
                      sx={{
                        minHeight: 46,
                        borderRadius: 0,
                        fontWeight: 800,
                        boxShadow: "none",
                        "&:hover": { boxShadow: "none" },
                      }}
                    >
                      Takeaway
                    </Button>
                  </Stack>
                  {serviceType === "dine_in" && (
                    <Autocomplete
                      fullWidth
                      size="small"
                      options={tables}
                      value={tables.find((table) => table.id === tableId) ?? null}
                      getOptionLabel={(table) => `${table.table_name}${table.area_name ? ` - ${table.area_name}` : ""}`}
                      isOptionEqualToValue={(option, value) => option.id === value.id}
                      onChange={(_, table) => setTableId(table?.id ?? "")}
                      renderInput={(params) => <TextField {...params} label="Pilih meja" />}
                    />
                  )}
                  <TextField
                    size="small"
                    required
                    label="Nama Pelanggan"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                  />
                  <TextField
                    size="small"
                    label="Catatan pesanan umum (opsional)"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    multiline
                    minRows={1}
                  />
                </Stack>
                <Divider sx={{ my: 1.2 }} />
                <Stack spacing={0.7} sx={{ mb: 1.2 }}>
                  <Stack
                    direction="row"
                    sx={{ justifyContent: "space-between" }}
                  >
                    <Typography variant="body2" color="text.secondary">
                      Subtotal pesanan
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {rupiah(subtotal)}
                    </Typography>
                  </Stack>
                  {taxConfig && (
                    <Stack
                      direction="row"
                      sx={{ justifyContent: "space-between" }}
                    >
                      <Typography variant="body2" color="text.secondary">
                        {taxConfig.name} ({Number(taxConfig.rate)}%)
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {rupiah(taxAmount)}
                      </Typography>
                    </Stack>
                  )}
                  {chargeConfig && (
                    <Stack
                      direction="row"
                      sx={{ justifyContent: "space-between" }}
                    >
                      <Typography variant="body2" color="text.secondary">
                        {chargeConfig.name}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {rupiah(serviceAmount)}
                      </Typography>
                    </Stack>
                  )}
                  <Stack
                    direction="row"
                    sx={{ justifyContent: "space-between" }}
                  >
                    <Typography variant="body2" color="text.secondary">
                      Pembulatan
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {rupiah(
                        checkoutTotal - (subtotal + taxAmount + serviceAmount),
                      )}
                    </Typography>
                  </Stack>
                </Stack>
                <Stack
                  direction="row"
                  sx={{
                    justifyContent: "space-between",
                    alignItems: "center",
                    mb: 1.25,
                  }}
                >
                  <Typography sx={{ fontWeight: 800 }}>Grand Total</Typography>
                  <Typography
                    variant="h5"
                    sx={{ fontWeight: 900, color: "#1F2937" }}
                  >
                    {rupiah(checkoutTotal)}
                  </Typography>
                </Stack>
                {serviceType === "dine_in" && requireTable && !tableId && (
                  <Alert severity="error" sx={{ mb: 1.25, borderRadius: 2 }}>
                    Pilih meja untuk melanjutkan pesanan.
                  </Alert>
                )}
                {serviceType === "takeaway" && (takeawayPackagingChecking || takeawayPackagingMessage) && (
                  <Alert severity={takeawayPackagingChecking ? "info" : "error"} sx={{ mb: 1.25, borderRadius: 2 }}>
                    {takeawayPackagingChecking ? "Memeriksa stok kemasan takeaway…" : takeawayPackagingMessage}
                  </Alert>
                )}
                <Stack spacing={1}>
                  <Button
                    fullWidth
                    size="large"
                    variant="contained"
                    disabled={
                      !cart.length ||
                      unavailableCartLines.length > 0 ||
                      takeawayPackagingBlocked ||
                      saving ||
                      !customerName.trim() ||
                      (serviceType === "dine_in" && requireTable && !tableId)
                    }
                    onClick={() => {
                      setPaymentMethod("cash");
                      setCashReceived("");
                      setCheckoutError("");
                      setCheckoutOpen(true);
                    }}
                    sx={{ borderRadius: 2.25, minHeight: 52, fontWeight: 850 }}
                  >
                    {isOnline ? "Bayar langsung" : "Simpan offline & bayar nanti"} · {rupiah(checkoutTotal)}
                  </Button>
                  {serviceType === "dine_in" && (
                    <Button
                      fullWidth
                      variant="outlined"
                      disabled={
                        !cart.length ||
                        unavailableCartLines.length > 0 ||
                        saving ||
                        !customerName.trim() ||
                        (requireTable && !tableId)
                      }
                      onClick={() => void submitOrder()}
                      sx={{
                        borderRadius: 2.25,
                        minHeight: 46,
                        fontWeight: 750,
                      }}
                    >
                      {operationalMode === "conventional"
                        ? isOnline ? "Buat & cetak pesanan" : "Simpan offline & cetak nanti"
                        : isOnline ? "Kirim pesanan ke dapur" : "Simpan offline & kirim nanti"}
                    </Button>
                  )}
                </Stack>
              </Box>
            </CardContent>
          </Card>
          </Drawer>
        </Box>

        <Dialog
          open={checkoutOpen}
          onClose={() => !saving && setCheckoutOpen(false)}
          fullWidth
          maxWidth="md"
          sx={{
            "& .MuiDialog-paper": {
              borderRadius: { xs: 0, sm: 4 },
              overflow: "hidden",
              width: { xs: "100%", sm: "min(760px, calc(100% - 48px))" },
              maxHeight: { xs: "100dvh", sm: "calc(100dvh - 48px)" },
            },
          }}
        >
          <DialogTitle
            sx={{
              px: { xs: 2, sm: 3 },
              py: 2,
              bgcolor: "#fff",
              borderBottom: "1px solid #e9ebf1",
            }}
          >
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", minWidth: 0 }}>
              <Avatar sx={{ width: 44, height: 44, bgcolor: "#FDF1E7", color: "#B45309" }}>
                <ReceiptLongOutlinedIcon />
              </Avatar>
              <Box sx={{ flex: 1 }}>
                <Typography variant="h5" sx={{ fontWeight: 850, fontSize: { xs: 19, sm: 22 } }}>
                  Pembayaran pesanan
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Periksa rincian lalu pilih metode pembayaran.
                </Typography>
              </Box>
              <Chip
                label={serviceType === "dine_in" ? "Dine In" : "Takeaway"}
                sx={{ fontWeight: 750, bgcolor: "#f5f6fa", display: { xs: "none", sm: "inline-flex" } }}
              />
              <Chip
                size="small"
                label={isOnline ? "Tersinkron" : "Offline · antrekan"}
                color={isOnline ? "success" : "warning"}
                variant="outlined"
                sx={{ fontWeight: 750, maxWidth: { xs: 112, sm: "none" } }}
              />
            </Stack>
          </DialogTitle>
          <DialogContent
            sx={{
              px: { xs: 1.5, sm: 3 },
              pt: { xs: 4, sm: 4.5 },
              pb: { xs: 1.5, sm: 2.5 },
              bgcolor: "#f6f7fa",
            }}
          >
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", md: "minmax(0,1fr)" },
                gap: { xs: 1.5, sm: 2 },
                alignItems: "stretch",
              }}
            >
              <Box sx={{ order: 0, mt: { xs: 1, sm: 1.5 } }}>
                <Typography sx={{ fontWeight: 850, mb: 1.25 }}>Informasi transaksi</Typography>
                <Card variant="outlined" sx={{ p: { xs: 1.75, sm: 2.25 }, borderRadius: 3, borderColor: "#E8E3DD", bgcolor: "#fff", boxShadow: "0 4px 16px rgba(56,39,25,.045)" }}>
                  <Stack spacing={0.65} divider={<Divider flexItem />}>
                    {serviceType === "dine_in" && (
                      <Stack direction="row" spacing={2} sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                        <Typography color="text.secondary">Meja</Typography>
                        <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                          {tables.find((table) => table.id === tableId)?.table_name || "—"}
                        </Typography>
                      </Stack>
                    )}
                    <Stack direction="row" spacing={2} sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <Typography color="text.secondary">Nama Pelanggan</Typography>
                      <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                        {customerName.trim() || "Pelanggan"}
                      </Typography>
                    </Stack>
                    <Stack direction="row" spacing={2} sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <Typography color="text.secondary">Catatan Pesanan</Typography>
                      <Typography sx={{ fontWeight: 750, textAlign: "right", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                        {notes.trim() || "—"}
                      </Typography>
                    </Stack>
                  </Stack>
                </Card>
              </Box>
              <Box sx={{ order: 1, mt: { xs: 2, sm: 2.5 } }}>
              <Stack direction="row" sx={{ alignItems: "baseline", justifyContent: "space-between", mb: 1.25 }}>
                <Typography sx={{ fontWeight: 850 }}>Rincian pesanan</Typography>
                <Typography variant="caption" color="text.secondary">{cart.reduce((sum, line) => sum + Number(line.quantity), 0)} item</Typography>
              </Stack>
              <Card
                variant="outlined"
                sx={{ borderRadius: 3, overflow: "hidden", borderColor: "#E8E3DD", boxShadow: "0 4px 16px rgba(56,39,25,.045)" }}
              >
                <Stack divider={<Divider flexItem />} sx={{ px: { xs: 0.5, sm: 1 } }}>
                  {cart.map((line) => (
                    <Box
                      key={line.key}
                      sx={{
                        py: 1.5,
                        display: "grid",
                        gridTemplateColumns: { xs: "48px minmax(0, 1fr) 28px minmax(76px, auto)", sm: "56px minmax(0, 1fr) 36px 100px" },
                        columnGap: { xs: 1, sm: 1.5 },
                        rowGap: 0,
                        alignItems: "center",
                      }}
                    >
                      <Box
                        sx={{
                          width: "100%",
                          aspectRatio: "1 / 1",
                          flexShrink: 0,
                          position: "relative",
                          overflow: "hidden",
                          borderRadius: 2,
                          bgcolor: "#f1f2f6",
                          display: "grid",
                          placeItems: "center",
                          color: "#687185",
                          fontWeight: 800,
                          gridColumn: 1,
                          gridRow: "1 / span 2",
                        }}
                      >
                        {line.item.name.slice(0, 1).toUpperCase()}
                        {line.item.image_url && (
                          <Box
                            component="img"
                            src={line.item.image_url}
                            alt={line.item.name}
                            loading="lazy"
                            onError={(event) => {
                              event.currentTarget.style.display = "none";
                            }}
                            sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
                          />
                        )}
                      </Box>
                      <Box sx={{ minWidth: 0, gridColumn: 2, gridRow: 1 }}>
                        <Typography sx={{ fontWeight: 750, overflowWrap: "anywhere" }}>
                          {line.item.name}{line.variantName ? ` - ${line.variantName}` : ""}
                        </Typography>
                      </Box>
                      <Box sx={{ minWidth: 0, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", columnGap: 1.5, rowGap: 0.25, alignItems: "start", gridColumn: { xs: "2 / -1", sm: "2 / -1" }, gridRow: 2, alignSelf: "start" }}>
                        {line.addons.length > 0 && (
                          <Box>
                            <Typography variant="caption" sx={{ display: "block", fontWeight: 750, color: "#51483f" }}>Add-on/topping</Typography>
                            {line.addons.map((addon) => (
                              <Typography key={addon.id} variant="caption" color="text.secondary" sx={{ display: "block", overflowWrap: "anywhere" }}>
                                {addon.name}{Number(addon.price_delta) > 0 ? " (+" + rupiah(Number(addon.price_delta)) + ")" : ""}
                              </Typography>
                            ))}
                          </Box>
                        )}
                        {serviceType === "takeaway" && takeawayPackaging.some((row) => row.menu_item_id === line.item.id) && (
                          <Box sx={{ minWidth: 0, alignSelf: "start" }}>
                            <Typography variant="caption" sx={{ display: "block", fontWeight: 750, color: "#51483f" }}>Kemasan</Typography>
                            {takeawayPackaging.filter((row) => row.menu_item_id === line.item.id).map((row) => (
                              <Typography key={row.inventory_item_id} variant="caption" color="text.secondary" sx={{ display: "block", overflowWrap: "anywhere" }}>
                                {row.packaging_name} · {rupiah(Number(row.quantity) * Number(row.unit_price))}/porsi
                              </Typography>
                            ))}
                          </Box>
                        )}
                        {line.notes && (
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5, overflowWrap: "anywhere" }}>
                            Catatan: {line.notes}
                          </Typography>
                        )}
                      </Box>
                      <Typography variant="body2" sx={{ gridColumn: { xs: 3, sm: 3 }, gridRow: "1 / span 2", alignSelf: "center", textAlign: "center", fontWeight: 750 }}>
                        {line.quantity}×
                      </Typography>
                      <Typography sx={{ gridColumn: { xs: 4, sm: 4 }, gridRow: "1 / span 2", alignSelf: "center", textAlign: "right", fontWeight: 750 }}>
                        {rupiah((line.unitPrice + line.addons.reduce((sum, addon) => sum + Number(addon.price_delta), 0) + packagingPriceForLine(line)) * line.quantity)}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              </Card>
              </Box>

              <Stack sx={{ display: "contents" }}>
                <Box sx={{ order: 4 }}>
                  <Typography sx={{ fontWeight: 850, mb: 1.25 }}>Rincian pembayaran</Typography>
                  <Card variant="outlined" sx={{ p: { xs: 1.75, sm: 2.25 }, borderRadius: 3, borderColor: "#E8E3DD", boxShadow: "0 4px 16px rgba(56,39,25,.045)" }}>
                  <Stack spacing={1.1}>
                    <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                      <Typography color="text.secondary">Subtotal pesanan</Typography>
                      <Typography sx={{ fontWeight: 700 }}>{rupiah(subtotal)}</Typography>
                    </Stack>
                    {taxConfig && (
                      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                        <Typography color="text.secondary">{taxConfig.name} ({Number(taxConfig.rate)}%)</Typography>
                        <Typography sx={{ fontWeight: 700 }}>{rupiah(taxAmount)}</Typography>
                      </Stack>
                    )}
                    {chargeConfig && (
                      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                        <Typography color="text.secondary">{chargeConfig.name}</Typography>
                        <Typography sx={{ fontWeight: 700 }}>{rupiah(serviceAmount)}</Typography>
                      </Stack>
                    )}
                    <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                      <Typography color="text.secondary">Pembulatan</Typography>
                      <Typography sx={{ fontWeight: 700 }}>{rupiah(checkoutTotal - (subtotal + taxAmount + serviceAmount))}</Typography>
                    </Stack>
                    <Divider />
                    <Box sx={{ p: 1.5, borderRadius: 2.5, background: "linear-gradient(120deg,#FFF8EF 0%,#FBEFE1 100%)", border: "1px solid #EEDBC5" }}>
                      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 1 }}>
                        <Typography sx={{ fontWeight: 800, color: "#92400E" }}>Grand Total</Typography>
                        <Typography sx={{ fontWeight: 900, color: "#B45309", fontSize: 20, textAlign: "right" }}>{rupiah(checkoutTotal)}</Typography>
                      </Stack>
                    </Box>
                  </Stack>
                  </Card>
                </Box>

                <Box sx={{ order: 2 }}>
                <Typography sx={{ fontWeight: 850, mb: 1.25 }}>Metode pembayaran</Typography>
                <Card variant="outlined" sx={{ p: { xs: 1.75, sm: 2.25 }, borderRadius: 3, borderColor: "#E8E3DD", boxShadow: "0 4px 16px rgba(56,39,25,.045)" }}>
                  {PAYMENT_METHOD_OPTIONS.filter(([value]) => enabledPaymentMethods.includes(value)).length === 0 ? (
                    <Alert severity="error">Metode pembayaran belum tersedia. Periksa pengaturan outlet.</Alert>
                  ) : (
                    <Box role="group" aria-label="Pilih metode pembayaran aktif" sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(2, minmax(0, 1fr))" }, gap: 0.9 }}>
                      {PAYMENT_METHOD_OPTIONS.filter(([value]) => enabledPaymentMethods.includes(value)).map(([value, label]) => (
                        <Button
                          key={value}
                          size="medium"
                          variant="outlined"
                          aria-pressed={paymentMethod === value}
                          onClick={() => {
                            directPaymentIdempotencyKey.current = null;
                            setPaymentMethod(value);
                            setCashReceived("");
                            setCheckoutError("");
                          }}
                          sx={{
                            minHeight: 50,
                            px: 1.25,
                            borderRadius: 2.25,
                            justifyContent: "flex-start",
                            borderColor: paymentMethod === value ? "#B45309" : "#E8E3DD",
                            bgcolor: paymentMethod === value ? "#FFF8EF" : "#fff",
                            color: paymentMethod === value ? "#92400E" : "#1F2937",
                            fontWeight: paymentMethod === value ? 750 : 650,
                            boxShadow: paymentMethod === value ? "0 0 0 1px rgba(180,83,9,.08)" : "none",
                            "&:hover": { bgcolor: paymentMethod === value ? "#FBEFE1" : "#FAF8F5", borderColor: paymentMethod === value ? "#B45309" : "#D8CFC5" },
                          }}
                        >
                          <Stack direction="row" spacing={1} sx={{ alignItems: "center", width: "100%", minWidth: 0 }}>
                            <Box sx={{ width: 19, height: 19, flexShrink: 0, borderRadius: "50%", display: "grid", placeItems: "center", border: paymentMethod === value ? "1px solid #B45309" : "1px solid #CFC7BE", bgcolor: paymentMethod === value ? "#B45309" : "#fff", color: "#fff", fontSize: 12, fontWeight: 850 }}>
                              {paymentMethod === value ? "✓" : ""}
                            </Box>
                            <Typography component="span" sx={{ fontSize: 13, fontWeight: "inherit", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</Typography>
                          </Stack>
                        </Button>
                      ))}
                    </Box>
                  )}
                </Card>
                </Box>

                {paymentMethod === "cash" && enabledPaymentMethods.includes("cash") && (
                  <Card variant="outlined" sx={{ order: 3, p: { xs: 1.75, sm: 2.25 }, borderRadius: 3, bgcolor: "#fff", borderColor: "#E8E3DD", boxShadow: "0 4px 16px rgba(56,39,25,.045)" }}>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mb: 1.25 }}>
                      {[...new Set([checkoutTotal, ...cashReceivedSuggestions])].map((amount) => (
                        <Button
                          key={amount}
                          size="small"
                          variant="outlined"
                          onClick={() => {
                            setCashReceived(String(amount));
                            setCheckoutError("");
                          }}
                          sx={{
                            minHeight: 39,
                            flex: "1 1 110px",
                            minWidth: 0,
                            borderRadius: 2,
                            px: 1,
                            whiteSpace: "nowrap",
                            borderColor: Number(cashReceived) === amount ? "#B45309" : "#E8E3DD",
                            bgcolor: Number(cashReceived) === amount ? "#FFF8EF" : "#fff",
                            color: Number(cashReceived) === amount ? "#92400E" : "#1F2937",
                            fontWeight: Number(cashReceived) === amount ? 750 : 650,
                            "&:hover": { bgcolor: "#FFF8EF", borderColor: "#B45309" },
                          }}
                        >
                          {amount === checkoutTotal ? "Uang pas" : rupiah(amount)}
                        </Button>
                      ))}
                    </Box>
                    <TextField
                      fullWidth
                      label="Atau masukkan nominal lain"
                      value={formatCashInput(cashReceived)}
                      onChange={(event) => {
                        setCashReceived(event.target.value.replace(/\D/g, ""));
                        setCheckoutError("");
                      }}
                      slotProps={{ htmlInput: { inputMode: "numeric", pattern: "[0-9]*" } }}
                      sx={{ "& .MuiOutlinedInput-root": { borderRadius: 2.5 } }}
                    />
                    {checkoutError ? (
                      <Alert severity="error" sx={{ mt: 1.5, borderRadius: 2 }}>{checkoutError}</Alert>
                    ) : Number(cashReceived) >= checkoutTotal && Number(cashReceived) > 0 ? (
                      <Alert severity="success" sx={{ mt: 1.5, borderRadius: 2 }}>
                        Kembalian <strong>{rupiah(Number(cashReceived) - checkoutTotal)}</strong>
                      </Alert>
                    ) : Number(cashReceived) > 0 ? (
                      <Alert severity="warning" sx={{ mt: 1.5, borderRadius: 2 }}>Kurang {rupiah(checkoutTotal - Number(cashReceived))}</Alert>
                    ) : null}
                  </Card>
                )}
              </Stack>
            </Box>
          </DialogContent>
          <DialogActions
              sx={{
              px: { xs: 1.5, sm: 2 },
              py: { xs: 1.25, sm: 1.5 },
              borderTop: "1px solid #e9ebf1",
              bgcolor: "#fff",
              justifyContent: "center",
                flexDirection: "column",
                alignItems: "stretch",
            }}
          >
            {serviceType === "takeaway" && (takeawayPackagingChecking || takeawayPackagingMessage) && (
              <Alert severity={takeawayPackagingChecking ? "info" : "error"} sx={{ width: "100%", borderRadius: 2 }}>
                {takeawayPackagingChecking ? "Memeriksa stok kemasan takeaway…" : takeawayPackagingMessage}
              </Alert>
            )}
            <Button
              variant="contained"
              disabled={
                saving ||
                takeawayPackagingBlocked ||
                !customerName.trim() ||
                !paymentMethod ||
                !enabledPaymentMethods.includes(paymentMethod) ||
                (paymentMethod === "cash" && Number(cashReceived) < checkoutTotal)
              }
              onClick={() => {
                if (!enabledPaymentMethods.includes(paymentMethod)) {
                  setCheckoutError("Metode pembayaran ini tidak aktif untuk outlet.");
                  return;
                }
                if (
                  paymentMethod === "cash" &&
                  Number(cashReceived) < checkoutTotal
                ) {
                  setCheckoutError(
                    "Uang yang dibayar pelanggan kurang dari total pesanan.",
                  );
                  return;
                }
                setCheckoutError("");
                void submitOrder(true);
              }}
              sx={{ minHeight: 54, width: "100%", borderRadius: 2.25, fontWeight: 800, bgcolor: "#B45309", "&:hover": { bgcolor: "#92400E" } }}
            >
              {saving
                ? "Memproses pesanan…"
                : isOnline
                  ? "Konfirmasi & bayar"
                  : "Simpan & antrekan transaksi"}
            </Button>
          </DialogActions>
        </Dialog>
        <Dialog
          open={Boolean(productDialog)}
          onClose={() => setProductDialog(null)}
          fullWidth
          maxWidth="sm"
          aria-labelledby="pos-product-title"
          sx={{
            "& .MuiDialog-paper": {
              width: "min(100% - 32px, 480px)",
              borderRadius: 3.5,
              overflow: "hidden",
              maxHeight: "94vh",
            },
          }}
        >
          <Box>
            <Box
              sx={{
                position: "relative",
                height: { xs: 220, sm: 270 },
                display: "grid",
                placeItems: "center",
                overflow: "visible",
                borderBottomLeftRadius: { xs: "42px", sm: "64px" },
                borderBottomRightRadius: { xs: "42px", sm: "64px" },
                bgcolor: "#f8f2eb",
                background:
                  "radial-gradient(circle at 50% 45%,#fff 0%,#f7efe6 72%)",
              }}
            >
              <Chip
                size="small"
                label={
                  categories.find(
                    (category) => category.id === productDialog?.category_id,
                  )?.name ?? "Menu"
                }
                sx={{
                  position: "absolute",
                  top: 16,
                  left: "50%",
                  transform: "translateX(-50%)",
                  zIndex: 2,
                  bgcolor: "rgba(255,255,255,.82)",
                  color: "#51463d",
                  fontWeight: 750,
                  boxShadow: "0 2px 8px rgba(50,35,22,.08)",
                }}
              />
              {(variants.find((variant) => variant.id === selectedVariantId)?.image_url || productDialog?.image_url) ? (
                <Box
                  component="img"
                  src={variants.find((variant) => variant.id === selectedVariantId)?.image_url || productDialog?.image_url || undefined}
                  alt={productDialog?.name ?? ""}
                  sx={{
                    position: "absolute",
                    top: -10,
                    left: 0,
                    width: "100%",
                    height: "calc(100% + 20px)",
                    objectFit: "contain",
                    objectPosition: "center top",
                  }}
                />
              ) : null}
            </Box>
          </Box>
          <DialogContent
            sx={{ p: { xs: 2, sm: 3 }, borderTop: 0 }}
            onKeyDown={(event) => submitOnEnter(event, () => void addConfiguredProduct())}
          >
            <Stack spacing={2.1}>
              <Stack
                direction="row"
                sx={{
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 2,
                }}
              >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography
                    id="pos-product-title"
                    variant="h5"
                    sx={{ fontWeight: 850, lineHeight: 1.25 }}
                  >
                    {productDialog?.name}
                  </Typography>
                  <Typography
                    sx={{ mt: 0.35, color: "#B45309", fontWeight: 850 }}
                  >
                    {rupiah(
                      Number(
                        variants.find(
                          (variant) => variant.id === selectedVariantId,
                        )?.price ??
                          productDialog?.base_price ??
                          0,
                      ),
                    )}
                  </Typography>
                </Box>
                <Stack
                  direction="row"
                  spacing={0.75}
                  sx={{ alignItems: "center", flexShrink: 0 }}
                >
                  <IconButton
                    aria-label="Kurangi jumlah"
                    onClick={() =>
                      setSelectedQuantity((quantity) =>
                        Math.max(1, quantity - 1),
                      )
                    }
                    sx={{
                      width: 48,
                      height: 48,
                      bgcolor: "#fff",
                      border: "1px solid #e8e3dd",
                    }}
                  >
                    <RemoveRoundedIcon />
                  </IconButton>
                  <Typography
                    sx={{
                      minWidth: 34,
                      textAlign: "center",
                      fontWeight: 850,
                      fontSize: 15,
                    }}
                  >
                    {selectedQuantity.toString().padStart(2, "0")}
                  </Typography>
                  <IconButton
                    aria-label="Tambah jumlah"
                    disabled={selectedStockCapacity !== null && selectedQuantity >= selectedStockCapacity}
                    onClick={() => void increaseSelectedQuantity()}
                    sx={{
                      width: 48,
                      height: 48,
                      bgcolor: "#fff",
                      border: "1px solid #e8e3dd",
                    }}
                  >
                    <AddRoundedIcon />
                  </IconButton>
                </Stack>
              </Stack>
              {selectedStockCapacity !== null && selectedStockCapacity < 999999 && <Typography variant="caption" color="text.secondary">Stok tersedia untuk pilihan ini: {selectedStockCapacity} porsi</Typography>}
              {productDialog?.description && (
                <Box sx={{ pt: 1.5, borderTop: "1px solid #eee9e4" }}>
                  <Typography
                    variant="subtitle1"
                    sx={{ fontWeight: 800, mb: 0.6 }}
                  >
                    Deskripsi
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ lineHeight: 1.65 }}
                  >
                    {productDialog.description}
                  </Typography>
                </Box>
              )}
              {variants.length > 0 && (
                <Box>
                  <Typography sx={{ mb: 0.4, fontWeight: 800 }}>
                    Pilih varian
                  </Typography>
                  <Stack spacing={0.75}>
                    <Button fullWidth variant="outlined" onClick={() => selectProductVariant("")} sx={{ minHeight: 50, px: 1.5, borderRadius: 2.25, justifyContent: "space-between", textAlign: "left", borderColor: selectedVariantId === "" ? "#b45309" : "#e8e1d9", bgcolor: selectedVariantId === "" ? "#fff7ed" : "#fff", color: "#302922" }}><Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Box sx={{ width: 18, height: 18, borderRadius: "50%", border: selectedVariantId === "" ? "5px solid #b45309" : "2px solid #c8beb3", bgcolor: "#fff" }}/><Typography sx={{ fontWeight: 750 }}>Reguler</Typography></Stack><Typography sx={{ fontWeight: 800, color: "#a64b0b" }}>{rupiah(Number(productDialog?.base_price ?? 0))}</Typography></Button>
                    {variants.map((variant) => {
                      const selected = selectedVariantId === variant.id;
                      const outOfStock = optionStockAvailability[`variant:${variant.id}`] === false;
                      return (
                        <Button
                          key={variant.id}
                          fullWidth
                          disabled={outOfStock}
                          variant={selected ? "contained" : "outlined"}
                          onClick={() => selectProductVariant(variant.id)}
                          sx={{
                            minHeight: 50,
                            px: 1.5,
                            borderRadius: 2.25,
                            justifyContent: "space-between",
                            textAlign: "left",
                            borderColor: selected ? "#b45309" : "#e8e1d9",
                            bgcolor: selected ? "#fff7ed" : "#fff",
                            color: "#302922",
                            boxShadow: "none",
                            "&:hover": {
                              bgcolor: selected ? "#fff1df" : "#faf8f5",
                              boxShadow: "none",
                            },
                          }}
                        >
                          <Stack
                            direction="row"
                            spacing={1}
                            sx={{ alignItems: "center", minWidth: 0 }}
                          >
                            <Box
                              sx={{
                                width: 18,
                                height: 18,
                                flexShrink: 0,
                                borderRadius: "50%",
                                border: selected
                                  ? "5px solid #b45309"
                                  : "2px solid #c8beb3",
                                bgcolor: "#fff",
                              }}
                            />
                            <Typography
                              variant="body2"
                              sx={{ fontWeight: selected ? 800 : 650 }}
                            >
                              {variant.name}
                              {outOfStock ? " · Stok habis" : ""}
                              {variant.is_default ? " · Favorit" : ""}
                            </Typography>
                          </Stack>
                          <Typography
                            variant="body2"
                            sx={{
                              flexShrink: 0,
                              fontWeight: 800,
                              color: "#a64b0b",
                            }}
                          >
                            {rupiah(Number(variant.price))}
                          </Typography>
                        </Button>
                      );
                    })}
                  </Stack>
                </Box>
              )}
              {addonGroups.map((group) => {
                const selectedIds = selectedAddonIds[group.id] ?? [];
                return (
                  <Box key={group.id}>
                    <Stack
                      direction="row"
                      sx={{
                        alignItems: "center",
                        justifyContent: "space-between",
                        mb: 0.8,
                      }}
                    >
                      <Box>
                        <Typography sx={{ fontWeight: 800 }}>
                          {group.name}
                        </Typography>
                      </Box>
                    </Stack>
                    <Stack spacing={0.75}>
                      {group.options.map((option) => {
                        const checked = selectedIds.includes(option.id);
                        const outOfStock = optionStockAvailability[`addon:${option.id}`] === false;
                        return (
                          <Button
                            fullWidth
                            disabled={outOfStock}
                            onClick={() => toggleAddonChoice(group, option.id)}
                            key={option.id}
                            variant="outlined"
                            sx={{
                              px: 1.5,
                              minHeight: 50,
                              justifyContent: "space-between",
                              textAlign: "left",
                              borderRadius: 2.25,
                              borderColor: checked ? "#b45309" : "#e8e1d9",
                              bgcolor: checked ? "#fff7ed" : "#fff",
                              color: "#302922",
                              textTransform: "none",
                              boxShadow: "none",
                              cursor: outOfStock ? "not-allowed" : "pointer",
                              "&:hover": { bgcolor: checked ? "#fff1df" : "#faf8f5", boxShadow: "none" },
                            }}
                          >
                              <Stack
                                direction="row"
                                sx={{
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  width: "100%",
                                }}
                              >
                                <Stack
                                  direction="row"
                                  spacing={1}
                                  sx={{ alignItems: "center", minWidth: 0 }}
                                >
                                  <Box sx={{ width: 18, height: 18, flexShrink: 0, borderRadius: "50%", border: checked ? "5px solid #b45309" : "2px solid #c8beb3", bgcolor: "#fff" }} />
                                  <Typography
                                    variant="body2"
                                    sx={{
                                      fontWeight: checked ? 800 : 650,
                                      color: outOfStock
                                        ? "text.disabled"
                                        : "text.primary",
                                    }}
                                  >
                                    {option.name}{outOfStock ? " · Stok habis" : ""}
                                  </Typography>
                                </Stack>
                                <Typography
                                  variant="body2"
                                  sx={{
                                    flexShrink: 0,
                                    fontWeight: 800,
                                    color: "#a64b0b",
                                  }}
                                >
                                  {Number(option.price_delta)
                                    ? "+" + rupiah(Number(option.price_delta))
                                    : "Gratis"}
                                </Typography>
                              </Stack>
                          </Button>
                        );
                      })}
                    </Stack>
                  </Box>
                );
              })}
              {visibleRecipeIngredients.length > 0 && (
                <Box>
                  <Typography sx={{ mb: 0.4, fontWeight: 800 }}>Komposisi</Typography>
                  <Typography variant="caption" color="text.secondary">Semua komponen terpilih. Hilangkan centang jika pelanggan meminta tanpa komponen tersebut.</Typography>
                  <Stack spacing={0.65} sx={{ mt: 0.8 }}>
                    {visibleRecipeIngredients.map((ingredient) => {
                      const included = !excludedIngredientIds.includes(ingredient.inventory_item_id);
                      return <Card component="label" key={ingredient.inventory_item_id} variant="outlined" sx={{ borderRadius: 2.25, borderColor: included ? "#e9e3dc" : "#f3c7b8", bgcolor: included ? "#fff" : "#fff7f4", cursor: "pointer" }}>
                        <Stack direction="row" sx={{ alignItems: "center", minHeight: 44, px: 0.75 }}>
                          <Checkbox checked={included} onChange={() => setExcludedIngredientIds((current) => included ? [...current, ingredient.inventory_item_id] : current.filter((id) => id !== ingredient.inventory_item_id))} sx={{ color: "#a8a098", "&.Mui-checked": { color: "#b45309" } }} />
                          <Typography variant="body2" sx={{ fontWeight: 650 }}>{ingredient.name}</Typography>
                        </Stack>
                      </Card>;
                    })}
                  </Stack>
                </Box>
              )}
              {serviceType === "takeaway" && takeawayPackaging.some((row) => row.menu_item_id === productDialog?.id) && (
                <Box>
                  <Typography sx={{ mb: 0.4, fontWeight: 800 }}>Kemasan <Typography component="span" variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>(takeaway)</Typography></Typography>
                  <Stack spacing={0.65}>
                    {takeawayPackaging.filter((row) => row.menu_item_id === productDialog?.id).map((row) => (
                      <Card key={row.inventory_item_id} variant="outlined" sx={{ borderRadius: 2.25 }}>
                        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1, minHeight: 44, px: 1.25 }}>
                          <Typography variant="body2" sx={{ fontWeight: 650 }}>{row.packaging_name}</Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>{rupiah(Number(row.quantity) * Number(row.unit_price))}/porsi</Typography>
                        </Stack>
                      </Card>
                    ))}
                  </Stack>
                </Box>
              )}
              <TextField
                fullWidth
                label="Catatan untuk dapur (opsional)"
                placeholder="Contoh: tanpa pedas, sambal dipisah"
                value={selectedItemNote}
                onChange={(event) => setSelectedItemNote(event.target.value)}
                multiline
                minRows={2}
                slotProps={{ htmlInput: { maxLength: 200 } }}
              />
            </Stack>
          </DialogContent>
          <DialogActions
            sx={{
              p: { xs: 1.5, sm: 2 },
              justifyContent: "space-between",
              borderTop: "1px solid #eee6de",
              bgcolor: "#fff",
            }}
          >
            <Box>
              <Typography variant="caption" color="text.secondary">
                Total item
              </Typography>
              <Typography
                sx={{ fontWeight: 900, fontSize: 17, color: "#1f2937" }}
              >
                {rupiah(
                  (Number(
                    variants.find((variant) => variant.id === selectedVariantId)
                      ?.price ??
                      productDialog?.base_price ??
                      0,
                  ) +
                    addonGroups.reduce(
                      (sum, group) =>
                        sum +
                        (selectedAddonIds[group.id] ?? []).reduce(
                          (subtotal, id) =>
                            subtotal +
                            Number(
                              group.options.find((option) => option.id === id)
                                ?.price_delta ?? 0,
                            ),
                          0,
                        ),
                      0,
                    ) + (serviceType === "takeaway" ? takeawayPackaging.filter((row) => row.menu_item_id === productDialog?.id).reduce((sum, row) => sum + Number(row.quantity) * Number(row.unit_price), 0) : 0)) *
                    selectedQuantity,
                )}
              </Typography>
            </Box>
            <Button
              variant="contained"
              onClick={addConfiguredProduct}
              sx={{ minHeight: 50, px: 3, borderRadius: 2.5, fontWeight: 850 }}
            >
              Tambah ke keranjang
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
    );

  return (
    <Box>
      {printTicket && <PrintTicketView ticket={printTicket} />}
      <FeedbackSnackbar open={Boolean(notice)} severity={notice?.type} message={notice?.message} onClose={() => setNotice(null)} />
      <Card
        elevation={0}
        sx={{
          mb: 2.25,
          border: "1px solid #eee7df",
          borderRadius: 3,
          background: "linear-gradient(115deg,#fffaf3 0%,#f4e4d2 100%)",
        }}
      >
        <CardContent sx={{ px: { xs: 1.1, sm: 1.5 }, py: { xs: 1.1, sm: 1.25 }, "&:last-child": { pb: { xs: 1.1, sm: 1.25 } } }}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}>
            <TextField
              fullWidth
              value={orderSearch}
              onChange={(event) => setOrderSearch(event.target.value)}
              placeholder="Cari nomor pesanan, meja, atau pelanggan"
              slotProps={{ input: { startAdornment: <SearchRoundedIcon sx={{ mr: 1, color: "#8b7764" }} /> } }}
              sx={{
              maxWidth: { md: 560 },
                "& .MuiOutlinedInput-root": {
                  minHeight: 40,
                  borderRadius: 2.25,
                  bgcolor: "rgba(255,255,255,.88)",
                },
              }}
            />
          </Stack>
        </CardContent>
      </Card>
      <Card
        elevation={0}
        sx={{
          border: "1px solid #eee7df",
          borderRadius: 3,
          overflow: "hidden",
        }}
      >
        <CardContent sx={{ p: { xs: 1, md: 1.5 } }}>
          <Tabs
            value={statusFilter}
            onChange={(_, value: string) => setStatusFilter(value)}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            sx={{
              minHeight: 44,
              borderBottom: "1px solid #eee7df",
              "& .MuiTabs-indicator": {
                height: 3,
                borderRadius: 3,
                bgcolor: "#b45309",
              },
              "& .MuiTab-root": {
                minHeight: 44,
                textTransform: "none",
                fontWeight: 750,
                px: 1.5,
              },
            }}
          >
            {[
              { value: "all", label: "Semua" },
              { value: "awaiting_payment", label: "Menunggu Pembayaran" },
              { value: "completed", label: "Selesai" },
              { value: "cancelled", label: "Dibatalkan" },
              {
                value: "confirmed",
                label: "Siap dimasak",
                dividerBefore: true,
              },
              { value: "preparing", label: "Sedang disiapkan" },
              { value: "ready", label: "Siap disajikan" },
              { value: "served", label: "Sudah disajikan" },
            ]
              .filter(
                (tab) =>
                  operationalMode === "modern" ||
                  !["confirmed", "preparing", "ready", "served"].includes(
                    tab.value,
                  ),
              )
              .map((tab) => (
                <Tab
                  key={tab.value}
                  value={tab.value}
                  sx={
                    tab.dividerBefore
                      ? { borderLeft: "1px solid #ddd5cb", ml: 1, pl: 2.25 }
                      : undefined
                  }
                  label={
                    <Stack
                      direction="row"
                      spacing={1}
                      sx={{ alignItems: "center" }}
                    >
                      <span>{tab.label}</span>
                      <Badge
                        badgeContent={countForStatus(tab.value)}
                        max={99}
                        sx={{
                          "& .MuiBadge-badge": {
                            position: "static",
                            transform: "none",
                            minWidth: 22,
                            height: 22,
                            px: 0.45,
                            borderRadius: 1.5,
                            bgcolor:
                              statusFilter === tab.value
                                ? "#b45309"
                                : "#f2eee9",
                            color:
                              statusFilter === tab.value ? "#fff" : "#74695f",
                            fontSize: 11,
                            fontWeight: 900,
                          },
                        }}
                      />
                    </Stack>
                  }
                />
              ))}
          </Tabs>
          {ordersLoading ? (
            <Box sx={{ py: 8, display: "grid", placeItems: "center" }}>
              <CircularProgress />
            </Box>
          ) : visibleOrders.length === 0 ? (
            <Box sx={{ py: 8, textAlign: "center" }}>
              <Avatar
                sx={{
                  mx: "auto",
                  mb: 1.5,
                  bgcolor: "#FDF1E7",
                  color: "#B45309",
                  width: 54,
                  height: 54,
                }}
              >
                <ReceiptLongOutlinedIcon />
              </Avatar>
              <Typography sx={{ fontWeight: 800 }}>
                {emptyState.title}
              </Typography>
              <Typography
                color="text.secondary"
                variant="body2"
                sx={{ mt: 0.5 }}
              >
                {emptyState.description}
              </Typography>
            </Box>
          ) : (
            <Stack spacing={0.75} sx={{ pt: 1.25 }}>
              {pagedOrders.map((order) => {
                const paymentStatus = orderPaymentDisplay(order);
                const tableLabel = order.table_id
                  ? orderTableLabelsById[order.table_id] || order.table_name
                  : order.table_name;
                const primaryLabel = order.service_type === "dine_in"
                  ? tableLabel
                    ? `Meja ${tableLabel}`
                    : "Dine In · tanpa meja"
                  : order.customer_name?.trim() || "Pesanan takeaway";
                const itemStatuses = itemProgressByOrder[order.id] ?? [];
                const itemStatusByLabel = new Map<string, OrderItemProgress>();
                itemStatuses.forEach((item) => {
                  const label = itemProgressStatus(
                    order,
                    item.kitchen_status,
                  ).label;
                  if (!itemStatusByLabel.has(label))
                    itemStatusByLabel.set(label, item);
                });
                const displayItemStatuses = [...itemStatusByLabel.entries()];
                return (
                  <Card
                    key={order.id}
                    variant="outlined"
                    role="button"
                    tabIndex={0}
                    onClick={() => void openOrder(order)}
                    onKeyDown={(event) => {
                      if (
                        event.target === event.currentTarget &&
                        (event.key === "Enter" || event.key === " ")
                      ) {
                        event.preventDefault();
                        void openOrder(order);
                      }
                    }}
                    sx={{
                      borderRadius: 2.75,
                      borderColor: "#eee7df",
                      bgcolor: "#fff",
                      cursor: "pointer",
                      transition: "box-shadow 160ms ease, transform 160ms ease",
                      "&:hover": {
                        boxShadow: "0 8px 22px rgba(63,45,29,.08)",
                        transform: "translateY(-1px)",
                      },
                      "&:focus-visible": {
                        outline: "3px solid #d97706",
                        outlineOffset: 2,
                      },
                    }}
                  >
                    <CardContent
                      sx={{
                        p: { xs: 1, sm: 1.15 },
                        "&:last-child": { pb: { xs: 1, sm: 1.15 } },
                      }}
                    >
                      <Stack
                        direction={{ xs: "column", md: "row" }}
                        spacing={{ xs: 0.9, md: 1 }}
                        sx={{
                          justifyContent: "space-between",
                          alignItems: { xs: "stretch", md: "center" },
                        }}
                      >
                        <Stack
                          direction="row"
                          spacing={1.1}
                          sx={{ alignItems: "flex-start", minWidth: 0 }}
                        >
                          <Avatar
                            variant="rounded"
                            sx={{
                              width: 34,
                              height: 34,
                              borderRadius: 1.75,
                              bgcolor: order.service_type === "dine_in" ? "#eaf5ef" : "#fff4e5",
                              color: order.service_type === "dine_in" ? "#347653" : "#a64b0b",
                            }}
                          >
                            {order.service_type === "dine_in"
                              ? <RestaurantRoundedIcon fontSize="small" />
                              : <ShoppingBagOutlinedIcon fontSize="small" />}
                          </Avatar>
                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Stack
                              direction="row"
                              spacing={0.75}
                              sx={{ alignItems: "center", flexWrap: "wrap" }}
                            >
                              <Typography
                                sx={{ fontWeight: 900, letterSpacing: ".01em", fontSize: { xs: 15, sm: 16 } }}
                              >
                                {primaryLabel}
                              </Typography>
                              <Chip
                                size="small"
                                icon={order.service_type === "dine_in"
                                  ? <RestaurantRoundedIcon sx={{ "&&": { fontSize: 14, color: "inherit" } }} />
                                  : <ShoppingBagOutlinedIcon sx={{ "&&": { fontSize: 14, color: "inherit" } }} />}
                                label={order.service_type === "dine_in" ? "Dine In" : "Takeaway"}
                                sx={{
                                  height: 22,
                                  fontWeight: 800,
                                  bgcolor: order.service_type === "dine_in" ? "#eaf5ef" : "#fff4e5",
                                  color: order.service_type === "dine_in" ? "#347653" : "#a64b0b",
                                  "& .MuiChip-icon": { ml: 0.75 },
                                }}
                              />
                              <Chip
                                size="small"
                                variant="outlined"
                                label={order.service_order_number}
                                title={order.order_number}
                                sx={{ height: 22, fontWeight: 750, borderColor: "#e7ddd2", color: "#6d5a4a", bgcolor: "#fffdfb" }}
                              />
                              {(operationalMode === "modern" || order.order_status === "cancelled" || orderStatusDisplay(order).label === "Selesai") && (
                                <Chip
                                  size="small"
                                  color={orderStatusDisplay(order).color}
                                  label={orderStatusDisplay(order).label}
                                  sx={{ height: 23, fontWeight: 750 }}
                                />
                              )}
                              {operationalMode === "modern" && order.order_status !== "cancelled" &&
                                displayItemStatuses.map(([label, item]) => (
                                  <OrderItemStatusChip
                                    key={label}
                                    order={order}
                                    kitchenStatus={item.kitchen_status}
                                  />
                                ))}
                            </Stack>
                            <Typography
                              variant="body2"
                              color="text.secondary"
                              sx={{ mt: 0.35, fontSize: 13 }}
                            >
                              {new Date(order.created_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
                              {order.created_by_name ? ` · ${order.order_source === "qr" ? "QR" : order.order_source === "waiter" ? "Waiter" : "Kasir"}: ${order.created_by_name}` : ""}
                            </Typography>
                          </Box>
                        </Stack>
                        <Stack
                          direction="row"
                          spacing={0.75}
                          sx={{
                            justifyContent: { xs: "space-between", md: "flex-end" },
                            alignItems: "center",
                            flexShrink: 0,
                          }}
                        >
                          <Stack
                            direction="row"
                            spacing={0.65}
                            sx={{
                              alignItems: "center",
                              justifyContent: "flex-end",
                            }}
                          >
                            <Chip size="small" label={paymentStatus.label} color={paymentStatus.color} sx={{ fontWeight: 750, height: 22, "& .MuiChip-label": { px: 0.8 } }} />
                            <Box sx={{ textAlign: "right", minWidth: 112 }}>
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ display: "block", lineHeight: 1.1 }}
                              >
                                Total
                              </Typography>
                              <Typography
                                sx={{
                                  fontWeight: 900,
                                  color: "#a64b0b",
                                  fontSize: 15,
                                  lineHeight: 1.2,
                                }}
                              >
                                {rupiah(Number(order.total_amount))}
                              </Typography>
                            </Box>
                          </Stack>
                        </Stack>
                      </Stack>
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          )}
          {orderPagination}
        </CardContent>
      </Card>
      <Dialog
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        fullWidth
        maxWidth="xl"
        slotProps={{ paper: { sx: { borderRadius: { xs: 0, sm: 4 }, overflow: "hidden", maxHeight: "calc(100dvh - 24px)", maxWidth: 960, m: 1.5 } } }}
      >
        <DialogTitle
          component="div"
          sx={{
            px: { xs: 2, sm: 3 },
            py: 2,
            bgcolor: "#fff",
            borderBottom: "1px solid #E8E3DD",
          }}
        >
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Avatar sx={{ width: 44, height: 44, bgcolor: "#FDF1E7", color: "#B45309" }}>
              <ReceiptLongOutlinedIcon />
            </Avatar>
            <Box sx={{ flex: 1, minWidth: { xs: "calc(100% - 52px)", sm: 180 } }}>
              <Typography variant="h5" sx={{ fontWeight: 850, fontSize: { xs: 19, sm: 22 }, lineHeight: 1.15 }}>
                Detail pesanan
              </Typography>
              {selectedOrder && <Typography variant="body2" color="text.secondary">Pesanan {selectedOrder.service_order_number || "—"}{selectedOrder.invoice_number ? ` · Struk ${selectedOrder.invoice_number}` : ""}</Typography>}
              {selectedOrder && <Typography variant="caption" sx={{ display: "block", lineHeight: 1.25, color: "text.secondary" }}>{selectedOrder.customer_name || "Pelanggan"}{selectedOrder.service_type === "dine_in" && (selectedOrder.table_id ? orderTableLabelsById[selectedOrder.table_id] : selectedOrder.table_name) ? ` · ${selectedOrder.table_id ? orderTableLabelsById[selectedOrder.table_id] || selectedOrder.table_name : selectedOrder.table_name}` : ""}</Typography>}
            </Box>
            {selectedOrder && (
              <>
                {(() => {
                  const paymentStatus = orderPaymentDisplay(selectedOrder);
                  return (
                    <Chip
                      size="small"
                      label={paymentStatus.label}
                      color={paymentStatus.color}
                      sx={{ height: 24, fontWeight: 750 }}
                    />
                  );
                })()}
                <Chip
                  size="small"
                  variant="outlined"
                  label={
                    selectedOrder.service_type === "dine_in"
                      ? "Dine In"
                      : "Takeaway"
                  }
                  sx={{
                    fontWeight: 750,
                    height: 24,
                    borderColor: "#E8E3DD",
                    bgcolor: "#f5f6fa",
                    color: "#1F2937",
                  }}
                />
                {(operationalMode === "modern" || selectedOrder.order_status === "cancelled" || orderStatusDisplay(selectedOrder).label === "Selesai") && (
                  <Chip
                    color={orderStatusDisplay(selectedOrder).color}
                    label={orderStatusDisplay(selectedOrder).label}
                    size="small"
                    sx={{ height: 24, fontWeight: 750 }}
                  />
                )}
              </>
            )}
            <IconButton aria-label="Tutup detail pesanan" onClick={() => setSelectedOrder(null)} sx={{ width: 38, height: 38 }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ px: { xs: 1.5, sm: 3 }, pt: { xs: 2.5, sm: 3.5 }, pb: { xs: 1.5, sm: 2.5 }, bgcolor: "#f6f7fa", overflowY: "auto" }}>
          <Box
            sx={{
              mt: 0,
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr)",
              gap: { xs: 1.5, sm: 2 },
              alignItems: "start",
            }}
          >
            {selectedOrder && (selectedOrder.order_status === "cancelled" || (Number(selectedOrder.paid_amount ?? 0) > 0 && Number(selectedOrder.paid_amount ?? 0) >= Number(selectedOrder.total_amount ?? 0))) && (
              <Box sx={{ order: 1, gridColumn: "1 / -1", display: "grid", gap: 1 }}>
                {selectedOrder.order_status === "cancelled" && (
                  <Alert severity="error" sx={{ borderRadius: 2 }}>
                    {selectedOrder.cancellation_reason
                      ? `Pesanan dibatalkan · ${selectedOrder.cancellation_reason}`
                      : "Pesanan dibatalkan."}
                  </Alert>
                )}
                {selectedOrder.order_status === "cancelled" && Number(selectedOrder.paid_amount ?? 0) > 0 ? (
                  <Alert severity="warning" sx={{ borderRadius: 2 }}>
                    Ada pembayaran tercatat pada pesanan yang dibatalkan. Periksa rincian pembayaran untuk tindak lanjut.
                  </Alert>
                ) : selectedOrder.order_status === "cancelled" ? (
                  <Alert severity="info" sx={{ borderRadius: 2 }}>
                    Pesanan dibatalkan sebelum pembayaran; tidak ada tagihan yang perlu ditagih.
                  </Alert>
                ) : selectedOrder && Number(selectedOrder.paid_amount ?? 0) > 0 && Number(selectedOrder.paid_amount ?? 0) >= Number(selectedOrder.total_amount ?? 0) ? (
                  <Alert severity="success" sx={{ borderRadius: 2 }}>
                    Pembayaran sudah lunas.
                  </Alert>
                ) : null}
              </Box>
            )}
            <Box sx={{ order: 1, gridColumn: 1 }}>
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline", mb: 1.25 }}>
                <Typography sx={{ fontWeight: 850 }}>Rincian pesanan</Typography>
                <Typography variant="caption" color="text.secondary">
                  {orderItems.reduce((sum, item) => sum + Number(item.quantity), 0)} item
                </Typography>
              </Stack>
              {orderItemBatches.map(([batchNumber, batchItems]) => (
                <Box key={batchNumber} sx={{ mb: 1.5 }}>
                  <Stack direction="row" sx={{ width: "100%", alignItems: "center", justifyContent: "space-between", mb: 0.75, minHeight: 24 }}>
                    <Stack direction="row" spacing={0.6} sx={{ alignItems: "center", color: "#8b4b19" }}>
                      {batchNumber === 1 ? <ReceiptLongOutlinedIcon sx={{ fontSize: 17 }} /> : <AddRoundedIcon sx={{ fontSize: 18 }} />}
                      <Typography variant="subtitle2" sx={{ fontWeight: 850 }}>
                        {batchNumber === 1 ? "Pesanan awal" : `Tambahan #${batchNumber - 1}`}
                      </Typography>
                    </Stack>
                    {batchNumber > 1 && (
                      <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0, ml: 1, textAlign: "right", whiteSpace: { xs: "normal", sm: "nowrap" } }}>
                        {new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(batchItems[0].created_at))}
                      </Typography>
                    )}
                  </Stack>
                  <Card variant="outlined" sx={{ borderRadius: 3, overflow: "hidden", borderColor: "#E8E3DD", boxShadow: "0 4px 16px rgba(56,39,25,.045)" }}>
                    <Stack divider={<Divider flexItem />} sx={{ px: { xs: 1.25, sm: 1.75 } }}>
                      {batchItems.map((item) => (
                        <Box key={item.id} sx={{ py: 1.5, px: { xs: 1, sm: 1.4 } }}>
                          <Stack
                            direction="row"
                            spacing={1.5}
                            sx={{ alignItems: "center", justifyContent: "space-between" }}
                          >
                            <Box
                              sx={{ width: 56, height: 56, flexShrink: 0, position: "relative", overflow: "hidden", borderRadius: 2, bgcolor: "#f1f2f6", display: "grid", placeItems: "center", color: "#687185", fontWeight: 800 }}
                            >
                              {item.menu_item_name.slice(0, 1).toUpperCase()}
                              {item.image_url && <Box component="img" src={item.image_url} alt={item.menu_item_name} loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }} sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />}
                            </Box>
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Stack
                                direction="row"
                                spacing={1}
                                sx={{
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  flexWrap: "wrap",
                                }}
                              >
                              <Typography sx={{ fontWeight: 850, overflowWrap: "anywhere" }}>
                                  {item.menu_item_name}{item.variants.length > 0 ? ` - ${item.variants.map((variant) => variant.variant_name).join(", ")}` : ""}
                                </Typography>
                              </Stack>
                              {(item.addons.length > 0 ||
                                item.packaging.length > 0) && (
                                <Box sx={{ mt: 0.35, display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, columnGap: 1.5, rowGap: 0.5 }}>
                                  {item.addons.length > 0 && (
                                    <Box>
                                      <Typography
                                        variant="caption"
                                        sx={{
                                          display: "block",
                                          fontWeight: 750,
                                          color: "#51483f",
                                        }}
                                      >
                                        Add-on/topping
                                      </Typography>
                                      {item.addons.map((addon, index) => {
                                        const addonTotal =
                                          Number(addon.unit_price) *
                                          Number(addon.quantity);
                                        return (
                                          <Typography
                                            key={`addon-${index}`}
                                            variant="caption"
                                            color="text.secondary"
                                            sx={{ display: "block" }}
                                          >
                                            {addon.addon_name}
                                            {addonTotal > 0 && ` (+${rupiah(addonTotal)})`}
                                          </Typography>
                                        );
                                      })}
                                    </Box>
                                  )}
                                  {selectedOrder?.service_type === "takeaway" && item.packaging.length > 0 && (
                                    <Box>
                                      <Typography variant="caption" sx={{ display: "block", fontWeight: 750, color: "#51483f" }}>
                                        Kemasan
                                      </Typography>
                                      {item.packaging.map((component, index) => (
                                        <Typography
                                          key={`packaging-${index}`}
                                          variant="caption"
                                          color="text.secondary"
                                          sx={{ display: "block" }}
                                        >
                                          {component.packaging_name} · {rupiah(Number(component.quantity) * Number(component.unit_price))}/porsi
                                        </Typography>
                                      ))}
                                    </Box>
                                  )}
                                </Box>
                              )}
                              {item.notes && (
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ display: "block", mt: 0.25 }}
                                >
                                  <Box
                                    component="span"
                                    sx={{ fontWeight: 750, color: "#51483f" }}
                                  >
                                    Catatan:
                                  </Box>{" "}
                                  {item.notes}
                                </Typography>
                              )}
                            </Box>
                            {selectedOrder && operationalMode === "modern" && selectedOrder.order_status !== "cancelled" && (
                              <Box sx={{ flexShrink: 0, alignSelf: "center" }}>
                                <OrderItemStatusChip
                                  order={selectedOrder}
                                  kitchenStatus={item.kitchen_status}
                                />
                              </Box>
                            )}
                            <Typography variant="body2" sx={{ width: 36, flexShrink: 0, textAlign: "center", fontWeight: 750 }}>
                              {Number(item.quantity)}×
                            </Typography>
                            <Box
                              sx={{
                                minWidth: 100,
                                flexShrink: 0,
                                textAlign: "right",
                              }}
                            >
                              <Typography sx={{ fontWeight: 850 }}>
                                {rupiah(
                                  Number(item.quantity) *
                                    (Number(item.unit_price) +
                                      item.addons.reduce(
                                        (sum, addon) =>
                                          sum +
                                          Number(addon.unit_price) *
                                            Number(addon.quantity),
                                        0,
                                      ) +
                                      item.packaging.reduce(
                                        (sum, component) =>
                                          sum +
                                          Number(component.quantity) *
                                            Number(component.unit_price),
                                        0,
                                      )),
                                )}
                              </Typography>
                            </Box>
                          </Stack>
                        </Box>
                      ))}
                    </Stack>
                  </Card>
                </Box>
              ))}
              {!orderItems.length && (
                <Card variant="outlined" sx={{ p: 2, borderRadius: 3, borderColor: "#E8E3DD" }}>
                  <Typography color="text.secondary">Belum ada rincian item.</Typography>
                </Card>
              )}
              {selectedOrder?.notes && (
              <Alert severity="info" sx={{ mb: 1.25 }}>
                  Catatan pesanan: {selectedOrder.notes}
                </Alert>
              )}
              {selectedOrder?.service_type === "dine_in" &&
                Number(selectedOrder.paid_amount ?? 0) === 0 &&
                !["completed", "cancelled"].includes(selectedOrder.order_status) && (
                  <Box sx={{ display: "flex", justifyContent: "center", mt: 1.5 }}>
                    <Button
                      variant="outlined"
                      startIcon={<AddRoundedIcon />}
                      onClick={() => {
                        setAddToOrderTarget(selectedOrder);
                        setOrderAdditionCart([]);
                        setCategoryId("all");
                        setSearch("");
                        void loadProducts().then(() => setOrderCatalogOpen(true));
                      }}
                      sx={{ minHeight: 44 }}
                    >
                      Tambah order
                    </Button>
                  </Box>
                )}
            </Box>
            <Stack sx={{ display: "contents" }}>
              <Box sx={{ order: 0, gridColumn: "1 / -1", mt: { xs: 1, sm: 1.5 } }}>
                <Typography sx={{ fontWeight: 850, mb: 1.25 }}>Informasi transaksi</Typography>
                <Card variant="outlined" sx={{ p: { xs: 1.75, sm: 2.25 }, borderRadius: 3, borderColor: "#E8E3DD", bgcolor: "#fff", boxShadow: "0 4px 16px rgba(56,39,25,.045)" }}>
                <Stack spacing={0.65} divider={<Divider flexItem />}>
                  <Stack
                    direction="row"
                    spacing={2}
                    sx={{
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                    }}
                  >
                    <Typography color="text.secondary">Dibuat oleh</Typography>
                    <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                      {selectedOrder?.created_by_name || "—"}
                    </Typography>
                  </Stack>
                  <Stack
                    direction="row"
                    spacing={2}
                    sx={{
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                    }}
                  >
                    <Typography color="text.secondary">
                      Nama pelanggan
                    </Typography>
                    <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                      {selectedOrder?.customer_name || "—"}
                    </Typography>
                  </Stack>
                  <Stack
                    direction="row"
                    spacing={2}
                    sx={{
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                    }}
                  >
                    <Typography color="text.secondary">Nomor pesanan</Typography>
                    <Typography
                      sx={{
                        fontWeight: 750,
                        textAlign: "right",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {selectedOrder?.service_order_number || "—"}
                    </Typography>
                  </Stack>
                  <Stack
                    direction="row"
                    spacing={2}
                    sx={{ justifyContent: "space-between", alignItems: "flex-start" }}
                  >
                    <Typography color="text.secondary">Referensi internal</Typography>
                    <Typography sx={{ fontWeight: 650, textAlign: "right", overflowWrap: "anywhere", color: "text.secondary" }}>
                      {selectedOrder?.order_number || "—"}
                    </Typography>
                  </Stack>
                  <Stack
                    direction="row"
                    spacing={2}
                    sx={{
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                    }}
                  >
                    <Typography color="text.secondary">
                      Nomor invoice
                    </Typography>
                    <Typography
                      sx={{
                        fontWeight: 750,
                        textAlign: "right",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {selectedOrder?.invoice_number || "-"}
                    </Typography>
                  </Stack>
                  {selectedOrder?.service_type === "dine_in" && (
                    <Stack
                      direction="row"
                      spacing={2}
                      sx={{
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                      }}
                    >
                      <Typography color="text.secondary">Meja</Typography>
                      <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                        {selectedOrder.table_id
                          ? orderTableLabelsById[selectedOrder.table_id] ||
                            selectedOrder.table_name ||
                            "—"
                          : selectedOrder.table_name || "—"}
                      </Typography>
                    </Stack>
                  )}
                  <Stack
                    direction="row"
                    spacing={2}
                    sx={{
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                    }}
                  >
                    <Typography color="text.secondary">Order dibuat</Typography>
                    <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                      {selectedOrder?.created_at
                        ? new Intl.DateTimeFormat("id-ID", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(selectedOrder.created_at))
                        : "—"}
                    </Typography>
                  </Stack>
                  <Stack
                    direction="row"
                    spacing={2}
                    sx={{
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                    }}
                  >
                    <Typography color="text.secondary">Status pembayaran</Typography>
                    <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                      {selectedOrder ? orderPaymentDisplay(selectedOrder).label : "—"}
                    </Typography>
                  </Stack>
                  {selectedOrder?.order_status === "cancelled" && selectedOrder.cancelled_at && (
                    <Stack direction="row" spacing={2} sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <Typography color="text.secondary">Dibatalkan pada</Typography>
                      <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                        {new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(selectedOrder.cancelled_at))}
                      </Typography>
                    </Stack>
                  )}
                  {selectedOrder?.order_status !== "cancelled" && Number(selectedOrder?.paid_amount ?? 0) > 0 && selectedOrder?.paid_at && (
                    <Stack direction="row" spacing={2} sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <Typography color="text.secondary">Pembayaran terakhir</Typography>
                      <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                        {new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(selectedOrder.paid_at))}
                      </Typography>
                    </Stack>
                  )}
                </Stack>
                </Card>
              </Box>
              <Box sx={{ order: 4, gridColumn: 1 }}>
                <Typography sx={{ fontWeight: 850, mb: 1.25 }}>Rincian pembayaran</Typography>
              <Card variant="outlined" sx={{ p: { xs: 1.75, sm: 2.25 }, borderRadius: 3, mt: "0 !important", borderColor: "#E8E3DD", bgcolor: "#fff", boxShadow: "0 4px 16px rgba(56,39,25,.045)" }}>
                <Stack spacing={0.7}>
                  <Stack
                    direction="row"
                    sx={{ justifyContent: "space-between" }}
                  >
                    <Typography color="text.secondary">
                      Subtotal pesanan
                    </Typography>
                    <Typography sx={{ fontWeight: 700 }}>
                      {rupiah(Number(selectedOrder?.subtotal ?? 0))}
                    </Typography>
                  </Stack>
                  {Number(selectedOrder?.discount_amount ?? 0) > 0 && (
                    <Stack
                      direction="row"
                      sx={{ justifyContent: "space-between" }}
                    >
                      <Typography color="text.secondary">Diskon</Typography>
                      <Typography sx={{ fontWeight: 700 }}>
                        −{rupiah(Number(selectedOrder?.discount_amount ?? 0))}
                      </Typography>
                    </Stack>
                  )}
                  {Number(selectedOrder?.tax_amount ?? 0) > 0 && (
                    <Stack
                      direction="row"
                      sx={{ justifyContent: "space-between" }}
                    >
                      <Typography color="text.secondary">
                        {taxConfig?.name ?? "Pajak"}
                        {selectedOrder?.tax_rate_snapshot != null || taxConfig
                          ? ` (${Number(selectedOrder?.tax_rate_snapshot ?? taxConfig?.rate ?? 0)}%)`
                          : ""}
                      </Typography>
                      <Typography sx={{ fontWeight: 700 }}>
                        {rupiah(Number(selectedOrder?.tax_amount ?? 0))}
                      </Typography>
                    </Stack>
                  )}
                  {Number(selectedOrder?.service_charge ?? 0) > 0 && (
                    <Stack
                      direction="row"
                      sx={{ justifyContent: "space-between" }}
                    >
                      <Typography color="text.secondary">
                        Biaya layanan
                      </Typography>
                      <Typography sx={{ fontWeight: 700 }}>
                        {rupiah(Number(selectedOrder?.service_charge ?? 0))}
                      </Typography>
                    </Stack>
                  )}
                  <Stack
                    direction="row"
                    sx={{ justifyContent: "space-between" }}
                  >
                    <Typography color="text.secondary">Pembulatan</Typography>
                    <Typography sx={{ fontWeight: 700 }}>
                      {rupiah(
                        Number(selectedOrder?.total_amount ?? 0) -
                          (Number(selectedOrder?.subtotal ?? 0) -
                            Number(selectedOrder?.discount_amount ?? 0) +
                            Number(selectedOrder?.tax_amount ?? 0) +
                            Number(selectedOrder?.service_charge ?? 0)),
                      )}
                    </Typography>
                  </Stack>
                  <Divider />
                  <Box sx={{ p: 1.5, borderRadius: 2.5, background: "linear-gradient(120deg,#FFF8EF 0%,#FBEFE1 100%)", border: "1px solid #EEDBC5" }}>
                    <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 1 }}>
                      <Typography sx={{ fontWeight: 800, color: "#92400E" }}>Grand Total</Typography>
                      <Typography sx={{ fontWeight: 900, color: "#B45309", fontSize: 20, textAlign: "right" }}>
                        {rupiah(Number(selectedOrder?.total_amount ?? 0))}
                      </Typography>
                    </Stack>
                  </Box>
                  {Number(selectedOrder?.paid_amount ?? 0) > 0 && Number(selectedOrder?.paid_amount ?? 0) < Number(selectedOrder?.total_amount ?? 0) && (
                    <Stack spacing={0.5} sx={{ pt: 0.5 }}>
                      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                        <Typography color="text.secondary">Sudah dibayar</Typography>
                        <Typography sx={{ fontWeight: 700 }}>{rupiah(Number(selectedOrder?.paid_amount ?? 0))}</Typography>
                      </Stack>
                      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                        <Typography color="text.secondary">Sisa tagihan</Typography>
                        <Typography sx={{ fontWeight: 800, color: "#B45309" }}>{rupiah(Math.max(0, Number(selectedOrder?.total_amount ?? 0) - Number(selectedOrder?.paid_amount ?? 0)))}</Typography>
                      </Stack>
                    </Stack>
                  )}
                  {selectedOrder?.has_cash_payment && (
                    <>
                      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                        <Typography color="text.secondary">Uang diterima</Typography>
                        <Typography sx={{ fontWeight: 700 }}>
                          {rupiah(Number(selectedOrder.cash_received_amount ?? 0))}
                        </Typography>
                      </Stack>
                      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                        <Typography color="text.secondary">Kembalian</Typography>
                        <Typography sx={{ fontWeight: 800 }}>
                          {rupiah(Number(selectedOrder.change_amount ?? 0))}
                        </Typography>
                      </Stack>
                    </>
                  )}
                </Stack>
              </Card>
              </Box>
              {selectedOrder &&
              Number(selectedOrder.paid_amount ?? 0) <
                Number(selectedOrder.total_amount) ? (
                <Box sx={{ display: "contents" }}>
                <Box sx={{ order: 2, gridColumn: 1 }}>
                <Typography sx={{ fontWeight: 850, mb: 1.25 }}>Metode pembayaran</Typography>
                <Card
                  variant="outlined"
                  sx={{ p: { xs: 1.75, sm: 2.25 }, borderRadius: 3, bgcolor: "#fff", borderColor: "#E8E3DD", boxShadow: "0 4px 16px rgba(56,39,25,.045)" }}
                >
                  {!orderPaymentSettingsLoaded ? (
                    <Alert severity="info">Memuat metode pembayaran aktif…</Alert>
                  ) : orderPaymentSettingsError ? (
                    <Alert severity="error">{orderPaymentSettingsError}</Alert>
                  ) : enabledPaymentMethods.length === 0 ? (
                    <Alert severity="error">
                      Tidak ada metode pembayaran aktif untuk outlet ini.
                    </Alert>
                  ) : (
                    <Box
                      role="group"
                      aria-label="Pilih metode pembayaran aktif"
                      sx={{
                        display: "grid",
                        gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(2, minmax(0, 1fr))" },
                        gap: 0.9,
                      }}
                    >
                      {PAYMENT_METHOD_OPTIONS.filter(([value]) => enabledPaymentMethods.includes(value)).map(([value, label]) => (
                        <Button
                          key={value}
                          type="button"
                          size="small"
                          variant="outlined"
                          aria-pressed={orderPaymentMethod === value}
                          onClick={() => {
                            setOrderPaymentMethod(value);
                            setCashReceived("");
                          }}
                          sx={{
                            minHeight: 50,
                            px: 1.25,
                            borderRadius: 2.25,
                            justifyContent: "flex-start",
                            borderColor: orderPaymentMethod === value ? "#B45309" : "#E8E3DD",
                            bgcolor: orderPaymentMethod === value ? "#FFF8EF" : "#fff",
                            color: orderPaymentMethod === value ? "#92400E" : "#1F2937",
                            fontWeight: orderPaymentMethod === value ? 750 : 650,
                            boxShadow: orderPaymentMethod === value ? "0 0 0 1px rgba(180,83,9,.08)" : "none",
                            "&:hover": { bgcolor: orderPaymentMethod === value ? "#FBEFE1" : "#FAF8F5", borderColor: orderPaymentMethod === value ? "#B45309" : "#D8CFC5" },
                          }}
                        >
                          <Stack direction="row" spacing={1} sx={{ alignItems: "center", width: "100%", minWidth: 0 }}>
                            <Box sx={{ width: 19, height: 19, flexShrink: 0, borderRadius: "50%", display: "grid", placeItems: "center", border: orderPaymentMethod === value ? "1px solid #B45309" : "1px solid #CFC7BE", bgcolor: orderPaymentMethod === value ? "#B45309" : "#fff", color: "#fff", fontSize: 12, fontWeight: 850 }}>
                              {orderPaymentMethod === value ? "✓" : ""}
                            </Box>
                            <Typography component="span" sx={{ fontSize: 13, fontWeight: "inherit", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</Typography>
                          </Stack>
                        </Button>
                      ))}
                    </Box>
                  )}
                </Card>
                </Box>
                  {orderPaymentSettingsLoaded &&
                    !orderPaymentSettingsError &&
                    enabledPaymentMethods.includes("cash") &&
                    orderPaymentMethod === "cash" && (
                    <Card variant="outlined" sx={{ order: 3, gridColumn: 1, p: { xs: 1.75, sm: 2.25 }, borderRadius: 3, bgcolor: "#fff", borderColor: "#E8E3DD", boxShadow: "0 4px 16px rgba(56,39,25,.045)" }}>
                      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                        {[...new Set([
                          Math.max(0, Number(selectedOrder.total_amount) - Number(selectedOrder.paid_amount ?? 0)),
                          ...cashReceivedSuggestions,
                        ])].map((amount) => (
                          <Button
                            key={amount}
                            size="small"
                            variant="outlined"
                            onClick={() => setCashReceived(String(amount))}
                            sx={{ minHeight: 39, flex: "1 1 110px", minWidth: 0, borderRadius: 2, px: 1, whiteSpace: "nowrap", borderColor: Number(cashReceived) === amount ? "#B45309" : "#E8E3DD", bgcolor: Number(cashReceived) === amount ? "#FFF8EF" : "#fff", color: Number(cashReceived) === amount ? "#92400E" : "#1F2937", fontWeight: Number(cashReceived) === amount ? 750 : 650, "&:hover": { bgcolor: "#FFF8EF", borderColor: "#B45309" } }}
                          >
                            {amount === Math.max(0, Number(selectedOrder.total_amount) - Number(selectedOrder.paid_amount ?? 0)) ? "Uang pas" : rupiah(amount)}
                          </Button>
                        ))}
                      </Box>
                      <TextField
                        fullWidth
                        label="Atau masukkan nominal lain"
                        value={formatCashInput(cashReceived)}
                        onChange={(event) =>
                          setCashReceived(event.target.value.replace(/\D/g, ""))
                        }
                        slotProps={{
                          htmlInput: {
                            inputMode: "numeric",
                            pattern: "[0-9]*",
                          },
                        }}
                        sx={{
                          mt: 1,
                          "& .MuiOutlinedInput-root": { borderRadius: 2.5 },
                        }}
                      />
                      {Number(cashReceived) >=
                        Math.max(
                          0,
                          Number(selectedOrder.total_amount) -
                            Number(selectedOrder.paid_amount ?? 0),
                        ) && Number(cashReceived) > 0 ? (
                        <Alert
                          severity="success"
                          sx={{ mt: 1.25, borderRadius: 2 }}
                        >
                          Kembalian{" "}
                          <strong>
                            {rupiah(
                              Number(cashReceived) -
                                Math.max(
                                  0,
                                  Number(selectedOrder.total_amount) -
                                    Number(selectedOrder.paid_amount ?? 0),
                                ),
                            )}
                          </strong>
                        </Alert>
                      ) : Number(cashReceived) > 0 ? (
                        <Alert severity="warning" sx={{ mt: 1.25, borderRadius: 2 }}>
                          Kurang {rupiah(Math.max(0, Number(selectedOrder.total_amount) - Number(selectedOrder.paid_amount ?? 0) - Number(cashReceived)))}
                        </Alert>
                      ) : null}
                    </Card>
                  )}
                </Box>
              ) : null}
            </Stack>
          </Box>
        </DialogContent>
        <DialogActions
          sx={{
            px: { xs: 1.5, sm: 2 },
            py: 1,
            borderTop: "1px solid #E8E3DD",
            bgcolor: "#fff",
            flexDirection: "column",
            alignItems: "stretch",
            gap: 1,
          }}
        >
          <Stack
            direction="row"
            spacing={1}
            sx={{ width: "100%", alignItems: "stretch", minWidth: 0, flexWrap: "wrap" }}
          >
            {operationalMode === "modern" &&
              selectedOrder &&
              nextStatus[selectedOrder.order_status] &&
              nextStatus[selectedOrder.order_status] !== "preparing" &&
              (nextStatus[selectedOrder.order_status] !== "completed" ||
                Number(selectedOrder.paid_amount ?? 0) >=
                  Number(selectedOrder.total_amount)) &&
              (selectedOrder.order_status !== "pending" ||
                selectedOrder.order_source === "qr") && (
                <Button
                  variant="contained"
                  onClick={() => void advanceOrder(selectedOrder)}
                  disabled={
                    nextStatus[selectedOrder.order_status] === "completed" &&
                    (orderDetailsLoading ||
                      orderItems.some(
                        (item) =>
                          item.kitchen_status &&
                          !["ready", "served"].includes(item.kitchen_status),
                      ))
                  }
                  sx={{ minHeight: 44 }}
                >
                  {nextStatus[selectedOrder.order_status] === "confirmed" &&
                  selectedOrder.order_source === "qr"
                    ? "Konfirmasi & kirim ke dapur"
                    : nextLabel[selectedOrder.order_status]}
                </Button>
              )}
            {selectedOrder && canCancelOrders && !["completed", "cancelled"].includes(selectedOrder.order_status) && (
              <Button
                variant="outlined"
                color="error"
                startIcon={<CancelRoundedIcon />}
                onClick={() => {
                  setCancelReasonId("");
                  setCancelTarget(selectedOrder);
                }}
                disabled={saving}
                sx={{ width: { xs: 112, sm: 136 }, flexShrink: 0, minHeight: 54, borderRadius: 2.25 }}
              >
                Batalkan
              </Button>
            )}
            {selectedOrder && (
              <Button
                variant="outlined"
                startIcon={<PrintOutlinedIcon />}
                onClick={printSelectedOrder}
                disabled={!receiptSettingsLoaded || orderDetailsLoading || !orderItems.length}
                sx={{ flex: "1 1 96px", minWidth: 96, minHeight: 54, borderRadius: 2.25, borderColor: "#E8E3DD", color: "#1F2937" }}
              >
                Cetak struk
              </Button>
            )}
            {selectedOrder && selectedOrder.order_status !== "cancelled" && (
              <Button
                variant="outlined"
                startIcon={<PrintOutlinedIcon />}
                onClick={printSelectedKitchenTicket}
                disabled={orderDetailsLoading || !orderItems.length}
                sx={{ flex: "1 1 96px", minWidth: 96, minHeight: 54, borderRadius: 2.25, borderColor: "#B8D9C9", color: "#28704D", "&:hover": { borderColor: "#28704D", bgcolor: "#F2FAF5" } }}
              >
                Cetak tiket dapur
              </Button>
            )}
            {selectedOrder &&
              Number(selectedOrder.paid_amount ?? 0) < Number(selectedOrder.total_amount) &&
              selectedOrder.order_status !== "cancelled" && (
                <Button
                  variant="contained"
                  onClick={() => {
                    setDetailPaymentError("");
                    setDetailPaymentConfirmOpen(true);
                  }}
                  disabled={saving || !orderPaymentSettingsLoaded || Boolean(orderPaymentSettingsError) || !enabledPaymentMethods.includes(orderPaymentMethod) || !orderPaymentMethod || (orderPaymentMethod === "cash" && Number(cashReceived) < Math.max(0, Number(selectedOrder.total_amount) - Number(selectedOrder.paid_amount ?? 0)))}
                  sx={{ flex: 1, minWidth: 0, width: "100%", minHeight: 54, borderRadius: 2.25, fontWeight: 800, bgcolor: "#B45309", "&:hover": { bgcolor: "#92400E" } }}
                >
                  Konfirmasi & Bayar
                </Button>
              )}
          </Stack>
        </DialogActions>
      </Dialog>
      <Dialog
        open={detailPaymentConfirmOpen && Boolean(selectedOrder)}
        onClose={() => !saving && setDetailPaymentConfirmOpen(false)}
        fullWidth
        maxWidth="xs"
        sx={{ "& .MuiDialog-paper": { borderRadius: 3.5 } }}
      >
        <DialogTitle sx={{ fontWeight: 900 }}>
          Konfirmasi pembayaran
        </DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Alert severity="info">
              Periksa kembali rincian sebelum pembayaran dicatat.
            </Alert>
            {detailPaymentError && (
              <Alert severity="error">{detailPaymentError}</Alert>
            )}
            <Card
              variant="outlined"
              sx={{ p: 2, borderRadius: 2.5, bgcolor: "#fcfbf9" }}
            >
              <Stack spacing={1.1}>
                <Stack
                  direction="row"
                  sx={{ justifyContent: "space-between", gap: 2 }}
                >
                  <Typography color="text.secondary">Nomor pesanan</Typography>
                  <Typography
                    sx={{
                      fontWeight: 750,
                      textAlign: "right",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {selectedOrder?.service_order_number ?? "—"}
                  </Typography>
                </Stack>
                <Stack
                  direction="row"
                  sx={{ justifyContent: "space-between", gap: 2 }}
                >
                  <Typography color="text.secondary">Nama pelanggan</Typography>
                  <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                    {selectedOrder?.customer_name || "Pelanggan"}
                  </Typography>
                </Stack>
                <Stack
                  direction="row"
                  sx={{ justifyContent: "space-between", gap: 2 }}
                >
                  <Typography color="text.secondary">Grand Total</Typography>
                  <Typography sx={{ fontWeight: 800, textAlign: "right" }}>
                    {rupiah(Number(selectedOrder?.total_amount ?? 0))}
                  </Typography>
                </Stack>
                <Stack
                  direction="row"
                  sx={{ justifyContent: "space-between", gap: 2 }}
                >
                  <Typography color="text.secondary">Sisa tagihan</Typography>
                  <Typography
                    sx={{
                      fontWeight: 850,
                      textAlign: "right",
                      color: "#a64b0b",
                    }}
                  >
                    {rupiah(
                      Math.max(
                        0,
                        Number(selectedOrder?.total_amount ?? 0) -
                          Number(selectedOrder?.paid_amount ?? 0),
                      ),
                    )}
                  </Typography>
                </Stack>
                {orderPaymentSettingsLoaded &&
                  !orderPaymentSettingsError &&
                  enabledPaymentMethods.includes(orderPaymentMethod) ? (
                  <Stack
                    direction="row"
                    sx={{ justifyContent: "space-between", gap: 2 }}
                  >
                    <Typography color="text.secondary">
                      Metode pembayaran
                    </Typography>
                    <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                      {({ cash: "Tunai", bank_transfer: "Transfer bank", qris: "QRIS", e_wallet: "Dompet digital", cryptocurrency: "Cryptocurrency" } as Record<string, string>)[orderPaymentMethod] ?? orderPaymentMethod}
                    </Typography>
                  </Stack>
                ) : (
                  <Alert severity="error">
                    Metode pembayaran tidak aktif. Kembali dan pilih metode yang tersedia.
                  </Alert>
                )}
                {orderPaymentSettingsLoaded &&
                  !orderPaymentSettingsError &&
                  enabledPaymentMethods.includes("cash") &&
                  orderPaymentMethod === "cash" && (
                  <>
                    <Stack
                      direction="row"
                      sx={{ justifyContent: "space-between", gap: 2 }}
                    >
                      <Typography color="text.secondary">
                        Uang diterima
                      </Typography>
                      <Typography sx={{ fontWeight: 750, textAlign: "right" }}>
                        {rupiah(Number(cashReceived))}
                      </Typography>
                    </Stack>
                    <Stack
                      direction="row"
                      sx={{ justifyContent: "space-between", gap: 2 }}
                    >
                      <Typography color="text.secondary">Kembalian</Typography>
                      <Typography sx={{ fontWeight: 850, textAlign: "right" }}>
                        {rupiah(
                          Math.max(
                            0,
                            Number(cashReceived) -
                              Math.max(
                                0,
                                Number(selectedOrder?.total_amount ?? 0) -
                                  Number(selectedOrder?.paid_amount ?? 0),
                              ),
                          ),
                        )}
                      </Typography>
                    </Stack>
                  </>
                )}
              </Stack>
            </Card>
          </Stack>
        </DialogContent>
        <DialogActions
          sx={{ px: 2.5, pb: 2.25, justifyContent: "space-between" }}
        >
          <Button
            onClick={() => setDetailPaymentConfirmOpen(false)}
            disabled={saving}
          >
            Kembali ke detail
          </Button>
          <Button
            variant="contained"
            onClick={() => selectedOrder && void recordPayment(selectedOrder)}
            disabled={
              saving ||
              !orderPaymentSettingsLoaded ||
              Boolean(orderPaymentSettingsError) ||
              !enabledPaymentMethods.includes(orderPaymentMethod) ||
              !orderPaymentMethod ||
              (orderPaymentMethod === "cash" &&
                Number(cashReceived) <
                  Math.max(
                    0,
                    Number(selectedOrder?.total_amount ?? 0) -
                      Number(selectedOrder?.paid_amount ?? 0),
                  ))
            }
            sx={{ minHeight: 54, borderRadius: 2.25, bgcolor: "#B45309", fontWeight: 800, "&:hover": { bgcolor: "#92400E" } }}
          >
            {saving ? "Mencatat pembayaran…" : "Konfirmasi & Bayar"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={orderCatalogOpen}
        onClose={() => !saving && setOrderCatalogOpen(false)}
        fullWidth
        maxWidth="lg"
        sx={{
          "& .MuiDialog-paper": {
            borderRadius: 3.5,
            width: "min(1200px, calc(100% - 32px))",
            height: { xs: "94vh", md: "min(88vh, 860px)" },
            maxHeight: "94vh",
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        <DialogTitle
          sx={{
            bgcolor: "#fbf7f2",
            borderBottom: "1px solid #eee6de",
            fontWeight: 900,
          }}
        >
          Tambah menu · {addToOrderTarget?.service_order_number}
        </DialogTitle>
        <DialogContent
          sx={{
            p: { xs: 1.5, sm: 2.5 },
            pt: { xs: 3.5, sm: 5 },
            pb: { xs: 2.5, sm: 3 },
            flex: "1 1 auto",
            minHeight: 0,
            overflow: "auto",
          }}
        >
          <Box
            sx={{
              display: "grid",
              height: "100%",
              minHeight: 0,
              gridTemplateColumns: {
                xs: "minmax(0, 1fr)",
                lg: "minmax(0, 1fr) 340px",
              },
              gridTemplateRows: {
                xs: "minmax(280px, 1fr) minmax(260px, .9fr)",
                lg: "minmax(0, 1fr)",
              },
              gap: 2,
              alignItems: "stretch",
            }}
          >
            <Box
              sx={{
                minWidth: 0,
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
              }}
            >
              <TextField
                fullWidth
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari menu"
                sx={{ mt: { xs: 1.5, sm: 2 }, mb: 1.5 }}
              />
              <Stack
                direction="row"
                spacing={1}
                sx={{ overflowX: "auto", pb: 1.5, mb: 0.5 }}
              >
                <Chip
                  clickable
                  label="Semua menu"
                  color={categoryId === "all" ? "primary" : "default"}
                  onClick={() => setCategoryId("all")}
                  sx={{ minHeight: 42, fontWeight: 700, px: 0.5 }}
                />
                {categories.map((category) => (
                  <Chip
                    key={category.id}
                    clickable
                    icon={
                      /minum|drink|beverage|kopi|coffee|teh|tea|jus|juice|soda|latte|smoothie/i.test(
                        category.name,
                      ) ? (
                        <LocalCafeRoundedIcon />
                      ) : (
                        <RestaurantRoundedIcon />
                      )
                    }
                    label={category.name}
                    color={categoryId === category.id ? "primary" : "default"}
                    onClick={() => setCategoryId(category.id)}
                    sx={{
                      minHeight: 42,
                      fontWeight: 700,
                      px: 0.5,
                      "& .MuiChip-icon": { ml: 1, fontSize: 18 },
                    }}
                  />
                ))}
              </Stack>
              <Box
                sx={{
                  display: "grid",
                  flex: { xs: "0 0 auto", lg: "1 1 auto" },
                  minHeight: { lg: 0 },
                  overflowY: { lg: "auto" },
                  alignContent: "start",
                  gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
                  gap: 1.5,
                }}
              >
                {filteredProducts.map((item) => {
                  const quantity = orderAdditionCart
                    .filter((line) => line.item.id === item.id)
                    .reduce((total, line) => total + line.quantity, 0);
                  const categoryName =
                    categories.find(
                      (category) => category.id === item.category_id,
                    )?.name ?? "";
                  const isDrink =
                    /minum|drink|beverage|kopi|coffee|teh|tea|jus|juice|soda|latte|smoothie/i.test(
                      categoryName + " " + item.name,
                    );
                  const palette = isDrink
                    ? { background: "#E9F5F1", border: "#CFE7DE" }
                    : { background: "#FFF3D8", border: "#F0E1BD" };
                  return (
                    <Card
                      key={item.id}
                      variant="outlined"
                      sx={{
                        aspectRatio: "0.77",
                        minHeight: 195,
                        borderRadius: 3,
                        overflow: "hidden",
                        borderColor: palette.border,
                        bgcolor: palette.background,
                        transition:
                          "transform 180ms ease, box-shadow 180ms ease",
                        "&:hover": item.is_available
                          ? {
                              transform: "translateY(-3px)",
                              boxShadow: "0 12px 26px rgba(56,39,25,.13)",
                            }
                          : {},
                      }}
                    >
                      <CardActionArea
                        component="button"
                        disabled={!item.is_available || saving}
                        onClick={() => void openProduct(item)}
                        sx={{
                          height: "100%",
                          display: "block",
                          textAlign: "left",
                          bgcolor: palette.background,
                          "&.Mui-disabled": { opacity: 1 },
                        }}
                      >
                        <Box
                          sx={{
                            position: "absolute",
                            inset: 0,
                            overflow: "hidden",
                            filter: item.is_available ? "none" : "grayscale(1)",
                            background: isDrink
                              ? "linear-gradient(155deg,#F1FAF7 0%,#E5F2EE 100%)"
                              : "linear-gradient(155deg,#FFFAEF 0%,#F8EBCF 100%)",
                          }}
                        >
                          <Box
                            sx={{
                              position: "absolute",
                              zIndex: 1,
                              top: 10,
                              left: 10,
                              right: 35,
                            }}
                          >
                            <Chip
                              size="small"
                              label={item.name}
                              sx={{
                                height: "auto",
                                minHeight: 24,
                                maxWidth: "100%",
                                bgcolor: "rgba(255,255,255,.88)",
                                color: "#25211D",
                                fontSize: 11,
                                fontWeight: 800,
                                "& .MuiChip-label": {
                                  px: 1,
                                  py: 0.45,
                                  whiteSpace: "normal",
                                  display: "-webkit-box",
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: "vertical",
                                  overflow: "hidden",
                                },
                              }}
                            />
                          </Box>
                          {quantity > 0 && (
                            <Box
                              sx={{
                                position: "absolute",
                                zIndex: 2,
                                top: 10,
                                right: 9,
                                minWidth: 25,
                                height: 25,
                                px: 0.5,
                                borderRadius: "50%",
                                display: "grid",
                                placeItems: "center",
                                bgcolor: "#B45309",
                                color: "#fff",
                                fontSize: 11,
                                fontWeight: 850,
                              }}
                            >
                              {quantity}
                            </Box>
                          )}
                          {item.image_url && (
                            <Box
                              component="img"
                              src={item.image_url}
                              alt={item.name}
                              loading="lazy"
                              sx={{
                                position: "absolute",
                                zIndex: 1,
                                left: "5%",
                                top: "19%",
                                width: "90%",
                                height: "63%",
                                objectFit: "contain",
                                objectPosition: "center",
                              }}
                            />
                          )}
                          <Box
                            sx={{
                              position: "absolute",
                              zIndex: 2,
                              left: 9,
                              right: 9,
                              bottom: 9,
                              minHeight: 36,
                              px: 1.15,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 0.5,
                              borderRadius: 2,
                              bgcolor: "rgba(255,255,255,.91)",
                              boxShadow: "0 2px 9px rgba(69,49,27,.08)",
                            }}
                          >
                            <Typography
                              sx={{
                                color: "#2b2926",
                                fontSize: 12,
                                fontWeight: 850,
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {rupiah(Number(item.base_price))}
                            </Typography>
                            <ShoppingBagOutlinedIcon
                              sx={{
                                color: isDrink ? "#37816d" : "#78946c",
                                fontSize: 17,
                              }}
                            />
                          </Box>
                        </Box>
                        {!item.is_available && (
                          <Typography
                            sx={{
                              position: "absolute",
                              zIndex: 4,
                              top: "50%",
                              left: "50%",
                              width: "120%",
                              transform: "translate(-50%,-50%) rotate(-18deg)",
                              bgcolor: "rgba(255,255,255,.78)",
                              color: "#c62828",
                              textAlign: "center",
                              fontSize: 20,
                              fontWeight: 950,
                              letterSpacing: ".08em",
                              py: 0.65,
                              pointerEvents: "none",
                            }}
                          >
                            STOK HABIS
                          </Typography>
                        )}
                      </CardActionArea>
                    </Card>
                  );
                })}
              </Box>
            </Box>
            <Card
              elevation={0}
              sx={{
                border: "1px solid #e8e3dd",
                borderRadius: 3,
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                minHeight: { xs: 260, lg: 0 },
                height: { xs: "calc(100% - 24px)", lg: "calc(100% - 28px)" },
                mt: { xs: 1.5, sm: 2 },
                mb: 1.5,
              }}
            >
              <Box
                sx={{
                  px: 2,
                  py: 1.8,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  bgcolor: "#fbf8f4",
                  borderBottom: "1px solid #eee6de",
                }}
              >
                <Stack
                  direction="row"
                  spacing={1.2}
                  sx={{ alignItems: "center" }}
                >
                  <Avatar
                    sx={{
                      width: 42,
                      height: 42,
                      bgcolor: "#FDF1E7",
                      color: "#B45309",
                    }}
                  >
                    <ShoppingBagOutlinedIcon />
                  </Avatar>
                  <Box>
                    <Typography
                      variant="h6"
                      sx={{ fontWeight: 850, lineHeight: 1.25 }}
                    >
                      Keranjang
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {orderAdditionCart.reduce(
                        (count, line) => count + line.quantity,
                        0,
                      )}{" "}
                      item
                    </Typography>
                  </Box>
                </Stack>
              </Box>
              {orderAdditionCart.length === 0 ? (
                <Box
                  sx={{
                    flex: 1,
                    py: 4,
                    px: 2.5,
                    textAlign: "center",
                    display: "grid",
                    placeContent: "center",
                  }}
                >
                  <Avatar
                    sx={{
                      mx: "auto",
                      mb: 1.2,
                      width: 48,
                      height: 48,
                      bgcolor: "#f5f1ec",
                      color: "#967d68",
                    }}
                  >
                    <ShoppingBagOutlinedIcon />
                  </Avatar>
                  <Typography sx={{ fontWeight: 800 }}>
                    Keranjang masih kosong
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 0.4, maxWidth: 230, mx: "auto" }}
                  >
                    Pilih menu di sebelah kiri untuk menambahkan item.
                  </Typography>
                </Box>
              ) : (
                <Stack
                  sx={{ flex: 1, minHeight: 0, overflow: "auto", px: 1.5 }}
                >
                  {orderAdditionCart.map((line) => (
                    <Box
                      key={line.key}
                      sx={{ py: 1.5, borderBottom: "1px solid #f0ebe6" }}
                    >
                      <Stack
                        direction="row"
                        spacing={1.2}
                        sx={{ alignItems: "flex-start" }}
                      >
                        <Box
                          sx={{
                            width: 54,
                            height: 54,
                            flexShrink: 0,
                            borderRadius: 2,
                            overflow: "hidden",
                            bgcolor: "#f3e8dc",
                            display: "grid",
                            placeItems: "center",
                            color: "#9b5b2d",
                            fontWeight: 850,
                            position: "relative",
                          }}
                        >
                          {line.item.name.slice(0, 1).toUpperCase()}
                          {line.item.image_url && (
                            <Box
                              component="img"
                              src={line.item.image_url}
                              alt=""
                              sx={{
                                position: "absolute",
                                inset: 0,
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                              }}
                            />
                          )}
                        </Box>
                        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: 800, lineHeight: 1.3 }}
                          >
                            {line.item.name}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: "block" }}
                          >
                            {rupiah(
                              line.unitPrice +
                                line.addons.reduce(
                                  (sum, addon) =>
                                    sum + Number(addon.price_delta),
                                  0,
                                ),
                            )}{" "}
                            / item
                          </Typography>
                          {line.variantName && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ display: "block" }}
                            >
                              <Box
                                component="span"
                                sx={{ fontWeight: 750, color: "#51483f" }}
                              >
                                Varian:
                              </Box>{" "}
                              {line.variantName}
                            </Typography>
                          )}
                          {line.addons.length > 0 && (
                            <Box sx={{ mt: 0.25 }}>
                              <Typography
                                variant="caption"
                                sx={{
                                  display: "block",
                                  fontWeight: 750,
                                  color: "#51483f",
                                }}
                              >
                                Add-on:
                              </Typography>
                              {line.addons.map((addon) => (
                                <Typography
                                  key={addon.id}
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ display: "block", pl: 0.5 }}
                                >
                                  - {addon.name}
                                  {Number(addon.price_delta) > 0 &&
                                    ` (+Rp. ${Number(addon.price_delta).toLocaleString("id-ID")})`}
                                </Typography>
                              ))}
                            </Box>
                          )}
                          {line.notes && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ display: "block" }}
                            >
                              <Box
                                component="span"
                                sx={{ fontWeight: 750, color: "#51483f" }}
                              >
                                Catatan:
                              </Box>{" "}
                              {line.notes}
                            </Typography>
                          )}
                        </Box>
                        <Stack
                          direction="row"
                          spacing={0.25}
                          sx={{ alignItems: "center", flexShrink: 0 }}
                        >
                          <IconButton
                            aria-label={`Kurangi ${line.item.name}`}
                            onClick={() =>
                              setOrderAdditionCart((current) =>
                                current
                                  .map((entry) =>
                                    entry.key === line.key
                                      ? {
                                          ...entry,
                                          quantity: entry.quantity - 1,
                                        }
                                      : entry,
                                  )
                                  .filter((entry) => entry.quantity > 0),
                              )
                            }
                            sx={{
                              width: 40,
                              height: 40,
                              border: "1px solid #e8e3dd",
                            }}
                          >
                            <RemoveRoundedIcon fontSize="small" />
                          </IconButton>
                          <Typography
                            sx={{
                              minWidth: 24,
                              textAlign: "center",
                              fontWeight: 800,
                            }}
                          >
                            {line.quantity}
                          </Typography>
                          <IconButton
                            aria-label={`Tambah ${line.item.name}`}
                            disabled={line.quantity >= (cartStockCapacities[line.key] ?? 999999)}
                            onClick={() => void increaseCartLineQuantity(line, true)}
                            sx={{
                              width: 40,
                              height: 40,
                              border: "1px solid #e8e3dd",
                            }}
                          >
                            <AddRoundedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              )}
            </Card>
          </Box>
        </DialogContent>
        <DialogActions
          sx={{
            p: 2,
            borderTop: "1px solid #eee6de",
            justifyContent: "flex-end",
          }}
        >
          <Stack direction="row" spacing={1}>
            <Button
              onClick={() => setOrderCatalogOpen(false)}
              disabled={saving}
            >
              Kembali
            </Button>
            <Button
              variant="contained"
              disabled={saving || !orderAdditionCart.length}
              onClick={() => void appendItemsToOrder()}
            >
              {saving ? "Menyimpan…" : "Simpan ke pesanan"}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>
      <Dialog
        open={Boolean(addToOrderTarget && productDialog)}
        onClose={() => !saving && setProductDialog(null)}
        fullWidth
        maxWidth="sm"
        sx={{
          "& .MuiDialog-paper": {
            width: "min(100% - 32px, 480px)",
            borderRadius: 3.5,
            overflow: "hidden",
            maxHeight: "94vh",
          },
        }}
      >
        <Box>
          <Box
            sx={{
              position: "relative",
              height: { xs: 220, sm: 270 },
              display: "grid",
              placeItems: "center",
              overflow: "visible",
              borderBottomLeftRadius: { xs: "42px", sm: "64px" },
              borderBottomRightRadius: { xs: "42px", sm: "64px" },
              bgcolor: "#f8f2eb",
              background:
                "radial-gradient(circle at 50% 45%,#fff 0%,#f7efe6 72%)",
            }}
          >
            <Chip
              size="small"
              label={
                categories.find(
                  (category) => category.id === productDialog?.category_id,
                )?.name ?? "Menu"
              }
              sx={{
                position: "absolute",
                top: 16,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 2,
                bgcolor: "rgba(255,255,255,.82)",
                color: "#51463d",
                fontWeight: 750,
                boxShadow: "0 2px 8px rgba(50,35,22,.08)",
              }}
            />
            {(variants.find((variant) => variant.id === selectedVariantId)?.image_url || productDialog?.image_url) && (
              <Box
                component="img"
                src={variants.find((variant) => variant.id === selectedVariantId)?.image_url || productDialog?.image_url || undefined}
                alt={productDialog?.name ?? ""}
                sx={{
                  position: "absolute",
                  top: -10,
                  left: 0,
                  width: "100%",
                  height: "calc(100% + 20px)",
                  objectFit: "contain",
                  objectPosition: "center top",
                }}
              />
            )}
          </Box>
        </Box>
        <DialogContent
          sx={{ p: { xs: 2, sm: 3 }, borderTop: 0, overflowY: "auto" }}
        >
          <Stack spacing={2.1}>
            <Stack
              direction="row"
              sx={{
                alignItems: "center",
                justifyContent: "space-between",
                gap: 2,
              }}
            >
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography
                  variant="h5"
                  sx={{ fontWeight: 850, lineHeight: 1.25 }}
                >
                  {productDialog?.name}
                </Typography>
                <Typography
                  sx={{ mt: 0.35, color: "#B45309", fontWeight: 850 }}
                >
                  {rupiah(
                    Number(
                      variants.find(
                        (variant) => variant.id === selectedVariantId,
                      )?.price ??
                        productDialog?.base_price ??
                        0,
                    ),
                  )}
                </Typography>
              </Box>
              <Stack
                direction="row"
                spacing={0.75}
                sx={{ alignItems: "center", flexShrink: 0 }}
              >
                <IconButton
                  aria-label="Kurangi jumlah"
                  onClick={() =>
                    setSelectedQuantity((quantity) => Math.max(1, quantity - 1))
                  }
                  sx={{
                    width: 48,
                    height: 48,
                    bgcolor: "#fff",
                    border: "1px solid #e8e3dd",
                  }}
                >
                  <RemoveRoundedIcon />
                </IconButton>
                <Typography
                  sx={{
                    minWidth: 34,
                    textAlign: "center",
                    fontWeight: 850,
                    fontSize: 15,
                  }}
                >
                  {selectedQuantity.toString().padStart(2, "0")}
                </Typography>
                <IconButton
                  aria-label="Tambah jumlah"
                  disabled={selectedStockCapacity !== null && selectedQuantity >= selectedStockCapacity}
                  onClick={() => void increaseSelectedQuantity()}
                  sx={{
                    width: 48,
                    height: 48,
                    bgcolor: "#fff",
                    border: "1px solid #e8e3dd",
                  }}
                >
                  <AddRoundedIcon />
                </IconButton>
              </Stack>
            </Stack>
            {selectedStockCapacity !== null && selectedStockCapacity < 999999 && <Typography variant="caption" color="text.secondary">Stok tersedia untuk pilihan ini: {selectedStockCapacity} porsi</Typography>}
            {productDialog?.description && (
              <Box sx={{ pt: 1.5, borderTop: "1px solid #eee9e4" }}>
                <Typography
                  variant="subtitle1"
                  sx={{ fontWeight: 800, mb: 0.6 }}
                >
                  Deskripsi
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ lineHeight: 1.65 }}
                >
                  {productDialog.description}
                </Typography>
              </Box>
            )}
            {variants.length > 0 && (
              <Box>
                <Typography sx={{ mb: 0.4, fontWeight: 800 }}>
                  Pilih varian
                </Typography>
                <Stack spacing={0.75}>
                  <Button fullWidth variant="outlined" onClick={() => selectProductVariant("")} sx={{ minHeight: 50, px: 1.5, borderRadius: 2.25, justifyContent: "space-between", textAlign: "left", borderColor: selectedVariantId === "" ? "#b45309" : "#e8e1d9", bgcolor: selectedVariantId === "" ? "#fff7ed" : "#fff", color: "#302922" }}><Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Box sx={{ width: 18, height: 18, borderRadius: "50%", border: selectedVariantId === "" ? "5px solid #b45309" : "2px solid #c8beb3", bgcolor: "#fff" }}/><Typography sx={{ fontWeight: 750 }}>Reguler</Typography></Stack><Typography sx={{ fontWeight: 800, color: "#a64b0b" }}>{rupiah(Number(productDialog?.base_price ?? 0))}</Typography></Button>
                  {variants.map((variant) => {
                    const selected = selectedVariantId === variant.id;
                    const outOfStock = optionStockAvailability[`variant:${variant.id}`] === false;
                    return (
                      <Button
                        key={variant.id}
                        fullWidth
                        disabled={outOfStock}
                        variant={selected ? "contained" : "outlined"}
                        onClick={() =>
                          selectProductVariant(selected ? "" : variant.id)
                        }
                        sx={{
                          minHeight: 50,
                          px: 1.5,
                          borderRadius: 2.25,
                          justifyContent: "space-between",
                          textAlign: "left",
                          borderColor: selected ? "#b45309" : "#e8e1d9",
                          bgcolor: selected ? "#fff7ed" : "#fff",
                          color: "#302922",
                          boxShadow: "none",
                          "&:hover": {
                            bgcolor: selected ? "#fff1df" : "#faf8f5",
                            boxShadow: "none",
                          },
                        }}
                      >
                        <Stack
                          direction="row"
                          spacing={1}
                          sx={{ alignItems: "center", minWidth: 0 }}
                        >
                          <Box
                            sx={{
                              width: 18,
                              height: 18,
                              flexShrink: 0,
                              borderRadius: "50%",
                              border: selected
                                ? "5px solid #b45309"
                                : "2px solid #c8beb3",
                              bgcolor: "#fff",
                            }}
                          />
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: selected ? 800 : 650 }}
                          >
                            {variant.name}
                            {outOfStock ? " · Stok habis" : ""}
                            {variant.is_default ? " · Favorit" : ""}
                          </Typography>
                        </Stack>
                        <Typography
                          variant="body2"
                          sx={{
                            flexShrink: 0,
                            fontWeight: 800,
                            color: "#a64b0b",
                          }}
                        >
                          {rupiah(Number(variant.price))}
                        </Typography>
                      </Button>
                    );
                  })}
                </Stack>
              </Box>
            )}
              {addonGroups.map((group) => {
              const selectedIds = selectedAddonIds[group.id] ?? [];
              return (
                <Box key={group.id}>
                  <Stack
                    direction="row"
                    sx={{
                      alignItems: "center",
                      justifyContent: "space-between",
                      mb: 0.8,
                    }}
                  >
                    <Box>
                      <Typography sx={{ fontWeight: 800 }}>
                        {group.name}
                      </Typography>
                    </Box>
                  </Stack>
                  <Stack spacing={0.75}>
                    {group.options.map((option) => {
                      const checked = selectedIds.includes(option.id);
                      const outOfStock = optionStockAvailability[`addon:${option.id}`] === false;
                      return (
                        <Button
                          fullWidth
                          disabled={outOfStock}
                          onClick={() => toggleAddonChoice(group, option.id)}
                          key={option.id}
                          variant="outlined"
                          sx={{
                            px: 1.5,
                            minHeight: 50,
                            justifyContent: "space-between",
                            textAlign: "left",
                            borderRadius: 2.25,
                            borderColor: checked ? "#b45309" : "#e8e1d9",
                            bgcolor: checked ? "#fff7ed" : "#fff",
                            color: "#302922",
                            textTransform: "none",
                            boxShadow: "none",
                            "&:hover": { bgcolor: checked ? "#fff1df" : "#faf8f5", boxShadow: "none" },
                            cursor: outOfStock ? "not-allowed" : "pointer",
                          }}
                        >
                            <Stack
                              direction="row"
                              sx={{
                                alignItems: "center",
                                justifyContent: "space-between",
                                width: "100%",
                              }}
                            >
                              <Stack
                              direction="row"
                              spacing={1}
                                sx={{ alignItems: "center", minWidth: 0 }}
                              >
                                <Box sx={{ width: 18, height: 18, flexShrink: 0, borderRadius: "50%", border: checked ? "5px solid #b45309" : "2px solid #c8beb3", bgcolor: "#fff" }} />
                                <Typography
                                  variant="body2"
                                  sx={{ fontWeight: checked ? 800 : 650, color: outOfStock ? "text.disabled" : "text.primary" }}
                                >
                                  {option.name}{outOfStock ? " · Stok habis" : ""}
                                </Typography>
                              </Stack>
                              <Typography
                                variant="body2"
                                sx={{
                                  flexShrink: 0,
                                  fontWeight: 800,
                                  color: "#a64b0b",
                                }}
                              >
                                {Number(option.price_delta)
                                  ? "+" + rupiah(Number(option.price_delta))
                                  : "Gratis"}
                              </Typography>
                            </Stack>
                        </Button>
                      );
                    })}
                  </Stack>
                </Box>
              );
            })}
            {visibleRecipeIngredients.length > 0 && (
              <Box>
                <Typography sx={{ mb: 0.4, fontWeight: 800 }}>Komposisi</Typography>
                <Typography variant="caption" color="text.secondary">Semua komponen terpilih. Hilangkan centang jika pelanggan meminta tanpa komponen tersebut.</Typography>
                <Stack spacing={0.65} sx={{ mt: 0.8 }}>
                  {visibleRecipeIngredients.map((ingredient) => {
                    const included = !excludedIngredientIds.includes(ingredient.inventory_item_id);
                    return <Card component="label" key={ingredient.inventory_item_id} variant="outlined" sx={{ borderRadius: 2.25, borderColor: included ? "#e9e3dc" : "#f3c7b8", bgcolor: included ? "#fff" : "#fff7f4", cursor: "pointer" }}>
                      <Stack direction="row" sx={{ alignItems: "center", minHeight: 44, px: 0.75 }}>
                        <Checkbox checked={included} onChange={() => setExcludedIngredientIds((current) => included ? [...current, ingredient.inventory_item_id] : current.filter((id) => id !== ingredient.inventory_item_id))} sx={{ color: "#a8a098", "&.Mui-checked": { color: "#b45309" } }} />
                        <Typography variant="body2" sx={{ fontWeight: 650 }}>{ingredient.name}</Typography>
                      </Stack>
                    </Card>;
                  })}
                </Stack>
              </Box>
            )}
              {serviceType === "takeaway" && takeawayPackaging.some((row) => row.menu_item_id === productDialog?.id) && (
                <Box>
                  <Typography sx={{ mb: 0.4, fontWeight: 800 }}>Kemasan <Typography component="span" variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>(takeaway)</Typography></Typography>
                  <Stack spacing={0.65}>
                    {takeawayPackaging.filter((row) => row.menu_item_id === productDialog?.id).map((row) => (
                      <Card key={row.inventory_item_id} variant="outlined" sx={{ borderRadius: 2.25 }}>
                        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1, minHeight: 44, px: 1.25 }}>
                          <Typography variant="body2" sx={{ fontWeight: 650 }}>{row.packaging_name}</Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>{rupiah(Number(row.quantity) * Number(row.unit_price))}/porsi</Typography>
                        </Stack>
                      </Card>
                    ))}
                  </Stack>
                </Box>
              )}
            <TextField
              fullWidth
              label="Catatan untuk dapur (opsional)"
              placeholder="Contoh: tanpa pedas, sambal dipisah"
              value={selectedItemNote}
              onChange={(event) => setSelectedItemNote(event.target.value)}
              multiline
              minRows={2}
              slotProps={{ htmlInput: { maxLength: 200 } }}
            />
          </Stack>
        </DialogContent>
        <DialogActions
          sx={{
            p: { xs: 1.5, sm: 2 },
            justifyContent: "space-between",
            borderTop: "1px solid #eee6de",
            bgcolor: "#fff",
          }}
        >
          <Box>
            <Typography variant="caption" color="text.secondary">
              Total item
            </Typography>
            <Typography
              sx={{ fontWeight: 900, fontSize: 17, color: "#1f2937" }}
            >
              {rupiah(
                (Number(
                  variants.find((variant) => variant.id === selectedVariantId)
                    ?.price ??
                    productDialog?.base_price ??
                    0,
                ) +
                  addonGroups.reduce(
                    (sum, group) =>
                      sum +
                      (selectedAddonIds[group.id] ?? []).reduce(
                        (subtotal, id) =>
                          subtotal +
                          Number(
                            group.options.find((option) => option.id === id)
                              ?.price_delta ?? 0,
                          ),
                        0,
                      ),
                    0,
                  )) *
                  selectedQuantity,
              )}
            </Typography>
          </Box>
          <Button
            variant="contained"
            onClick={addConfiguredProduct}
            sx={{ minHeight: 50, px: 3, borderRadius: 2.5, fontWeight: 850 }}
          >
            Tambah ke keranjang
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={Boolean(cancelTarget)}
        onClose={() => !saving && setCancelTarget(null)}
        fullWidth
        maxWidth="xs"
        sx={{ "& .MuiDialog-paper": { borderRadius: 3.5 } }}
      >
        <DialogTitle
          sx={{
            fontWeight: 900,
            bgcolor: "#fff8f7",
            borderBottom: "1px solid #f2dedb",
          }}
        >
          Batalkan transaksi
        </DialogTitle>
        <DialogContent>
          <Stack spacing={1.75} sx={{ pt: 2 }}>
            <Alert
              severity={
                Number(cancelTarget?.paid_amount ?? 0) > 0 ? "warning" : "info"
              }
            >
              Pesanan {cancelTarget?.service_order_number} akan ditandai dibatalkan. Invoice dan
              riwayat pembayaran tetap tersimpan.
            </Alert>
            <FormControl fullWidth required>
              <InputLabel id="cancel-reason-label">
                Pilih alasan pembatalan
              </InputLabel>
              <Select
                labelId="cancel-reason-label"
                label="Pilih alasan pembatalan"
                value={cancelReasonId}
                onChange={(event) => setCancelReasonId(event.target.value)}
              >
                {cancellationReasons.map((reason) => (
                  <MenuItem key={reason.id} value={reason.id}>
                    {reason.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {!cancellationReasons.length && (
              <Alert severity="error">
                Belum ada alasan aktif. Owner perlu menambahkannya di Finance →
                Alasan Pembatalan.
              </Alert>
            )}
            {Number(cancelTarget?.paid_amount ?? 0) > 0 && (
              <Typography variant="caption" color="text.secondary">
                Pembatalan tidak menghapus transaksi pembayaran yang sudah
                tercatat.
              </Typography>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button onClick={() => setCancelTarget(null)} disabled={saving}>
            Kembali
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => void submitCancelOrder()}
            disabled={saving || !cancelReasonId}
          >
            {saving ? "Membatalkan..." : "Konfirmasi pembatalan"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default RestaurantOperations;
