import { supabase } from "./supabase";
import {
  publishOfflineSyncStatus,
} from "./offlineStatus";

export type OfflineOrderStatus = "sending" | "pending" | "syncing" | "attention";

export type OfflineOrderDraft = {
  id: string;
  userId: string;
  restaurantId: string;
  serviceType: "dine_in" | "takeaway";
  items: Array<Record<string, unknown>>;
  orderKey: string;
  paymentKey: string | null;
  payImmediately: boolean;
  paymentMethod: string | null;
  cashReceived: number;
  expectedTotal: number;
  tableId: string | null;
  customerName: string | null;
  notes: string | null;
  createdAt: string;
  status: OfflineOrderStatus;
  message: string | null;
  orderNumber: string | null;
};

const databaseName = "restoku-offline";
const storeName = "orders";
const catalogStoreName = "catalogs";
const queueChangedEvent = "restoku:offline-queue-changed";
export const OFFLINE_ORDER_SYNCED_EVENT = "restoku:offline-order-synced";
let syncInProgress = false;
const lastSyncedAtByUser = new Map<string, string>();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(catalogStoreName)) {
        db.createObjectStore(catalogStoreName, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Penyimpanan offline tidak tersedia."));
  });
}

async function withCatalogStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(catalogStoreName, mode);
    const request = action(transaction.objectStore(catalogStoreName));
    let result: T;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => reject(request.error ?? new Error("Cache katalog offline gagal."));
    transaction.oncomplete = () => { db.close(); resolve(result); };
    transaction.onerror = () => reject(transaction.error ?? new Error("Cache katalog offline gagal."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Cache katalog offline gagal."));
  });
}

export async function saveOfflineCatalog<T>(userId: string, restaurantId: string, data: T) {
  await withCatalogStore("readwrite", (store) => store.put({
    id: `${userId}:${restaurantId}`,
    userId,
    restaurantId,
    data,
    savedAt: new Date().toISOString(),
  }));
}

export async function updateOfflineCatalog<T>(userId: string, restaurantId: string, update: (current: T | undefined) => T) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(catalogStoreName, "readwrite");
    const store = transaction.objectStore(catalogStoreName);
    const request = store.get(`${userId}:${restaurantId}`);
    request.onsuccess = () => {
      const current = request.result as { data: T } | undefined;
      store.put({
        id: `${userId}:${restaurantId}`,
        userId,
        restaurantId,
        data: update(current?.data),
        savedAt: new Date().toISOString(),
      });
    };
    request.onerror = () => reject(request.error ?? new Error("Cache katalog offline gagal."));
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error("Cache katalog offline gagal.")); };
    transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error("Cache katalog offline gagal.")); };
  });
}

export async function getOfflineCatalog<T>(userId: string, restaurantId: string): Promise<{ data: T; savedAt: string } | null> {
  const result = await withCatalogStore("readonly", (store) => store.get(`${userId}:${restaurantId}`)) as { data: T; savedAt: string } | undefined;
  return result ? { data: result.data, savedAt: result.savedAt } : null;
}

async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = action(transaction.objectStore(storeName));
    let result: T;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => reject(request.error ?? new Error("Penyimpanan offline gagal."));
    transaction.oncomplete = () => { db.close(); resolve(result); };
    transaction.onerror = () => reject(transaction.error ?? new Error("Penyimpanan offline gagal."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Penyimpanan offline gagal."));
  });
}

function notifyQueueChanged(shouldSync = false) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(queueChangedEvent, { detail: { shouldSync } }));
  }
}

export async function saveOfflineOrder(draft: OfflineOrderDraft, notify = true) {
  await withStore("readwrite", (store) => store.put(draft));
  if (notify) notifyQueueChanged(draft.status === "pending");
}

export async function getOfflineOrders(userId: string, restaurantId?: string): Promise<OfflineOrderDraft[]> {
  const rows = await withStore("readonly", (store) => store.getAll()) as OfflineOrderDraft[];
  return rows
    .filter((row) => row.userId === userId && (!restaurantId || row.restaurantId === restaurantId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function updateOfflineOrder(id: string, patch: Partial<OfflineOrderDraft>) {
  const rows = await withStore("readonly", (store) => store.getAll()) as OfflineOrderDraft[];
  const current = rows.find((row) => row.id === id);
  if (!current) return;
  await withStore("readwrite", (store) => store.put({ ...current, ...patch }));
  notifyQueueChanged();
}

export async function removeOfflineOrder(id: string) {
  await withStore("readwrite", (store) => store.delete(id));
  notifyQueueChanged();
}

export function isOfflineNetworkError(error: { code?: string | null; message?: string } | null) {
  return Boolean(error && !error.code && /fetch|network|offline|connection|load failed/i.test(error.message ?? ""));
}

async function publishQueueStatus(userId: string, syncing: boolean) {
  const rows = await getOfflineOrders(userId);
  const pending = rows.filter((row) => row.status !== "attention");
  const attentionCount = rows.filter((row) => row.status === "attention").length;
  publishOfflineSyncStatus({
    pendingCount: pending.length,
    syncing,
    attentionCount,
    lastSyncedAt: lastSyncedAtByUser.get(userId) ?? null,
  });
}

export async function publishCurrentOfflineQueue(userId: string) {
  await publishQueueStatus(userId, false);
}

export async function recoverInFlightOfflineOrders(userId: string) {
  const rows = await getOfflineOrders(userId);
  for (const row of rows) {
    if (row.status === "sending" || row.status === "syncing") {
      await updateOfflineOrder(row.id, { status: "pending", message: "Melanjutkan sinkronisasi yang tertunda." });
    }
  }
}

export async function syncOfflineOrders(userId: string) {
  if (syncInProgress || !navigator.onLine) return;
  syncInProgress = true;
  try {
    const { data: session } = await supabase.auth.getSession();
    if (session.session?.user.id !== userId) return;

    let rows = await getOfflineOrders(userId);
    for (const row of rows) {
      if (row.status === "attention" || row.status === "sending") continue;
      if (!navigator.onLine) break;
      await updateOfflineOrder(row.id, { status: "syncing", message: null });
      await publishQueueStatus(userId, true);

      const { data: orderId, error: createError } = await supabase.rpc("create_order", {
        p_restaurant_id: row.restaurantId,
        p_service_type: row.serviceType,
        p_items: row.items,
        p_idempotency_key: row.orderKey,
        p_table_id: row.tableId,
        p_customer_name: row.customerName,
        p_customer_phone: null,
        p_promotion_code: null,
        p_notes: row.notes,
        p_qr_token: null,
      });
      if (createError || !orderId) {
        if (isOfflineNetworkError(createError)) {
          await updateOfflineOrder(row.id, { status: "pending", message: "Koneksi belum stabil; sinkronisasi akan dicoba lagi." });
          break;
        }
        await updateOfflineOrder(row.id, { status: "attention", message: createError?.message ?? "Pesanan belum dapat dibuat." });
        continue;
      }

      const { data: order, error: orderReadError } = await supabase
        .from("orders")
        .select("order_number, total_amount")
        .eq("id", orderId)
        .single();
      if (orderReadError || !order) {
        await updateOfflineOrder(row.id, {
          status: isOfflineNetworkError(orderReadError) ? "pending" : "attention",
          message: orderReadError?.message ?? "Detail pesanan belum dapat dibaca.",
        });
        if (isOfflineNetworkError(orderReadError)) break;
        continue;
      }

      const { error: confirmError } = await supabase.rpc("confirm_order", { p_order_id: orderId });
      if (confirmError) {
        if (isOfflineNetworkError(confirmError)) {
          await updateOfflineOrder(row.id, { status: "pending", orderNumber: order.order_number, message: "Pesanan tersimpan; pengiriman ke dapur akan dicoba kembali." });
          break;
        }
        await updateOfflineOrder(row.id, { status: "attention", orderNumber: order.order_number, message: `Pesanan ${order.order_number} tersimpan, tetapi perlu dikirim ke dapur: ${confirmError.message}` });
        continue;
      }

      if (row.payImmediately && row.paymentMethod) {
        if (Math.abs(Number(order.total_amount) - row.expectedTotal) > 0.01) {
          await updateOfflineOrder(row.id, {
            status: "attention",
            orderNumber: order.order_number,
            message: `Pesanan ${order.order_number} terkirim, tetapi total berubah dari ${row.expectedTotal} menjadi ${Number(order.total_amount)}. Pembayaran belum dicatat; periksa pesanan sebelum menagih.`,
          });
          continue;
        }
        const { data: paymentId, error: paymentError } = await supabase.rpc("create_order_payment", {
          p_order_id: orderId,
          p_payment_method: row.paymentMethod,
          p_amount: Number(order.total_amount),
          p_idempotency_key: row.paymentKey,
          p_payment_provider: null,
          p_notes: null,
        });
        if (paymentError || !paymentId) {
          if (isOfflineNetworkError(paymentError)) {
            await updateOfflineOrder(row.id, { status: "pending", orderNumber: order.order_number, message: "Pesanan terkirim; sinkronisasi pembayaran akan dicoba kembali." });
            break;
          }
          await updateOfflineOrder(row.id, { status: "attention", orderNumber: order.order_number, message: `Pesanan ${order.order_number} terkirim, tetapi pembayaran perlu ditinjau: ${paymentError?.message ?? "gagal dibuat"}` });
          continue;
        }
        const { error: completeError } = await supabase.rpc("complete_order_payment", {
          p_payment_id: paymentId,
          p_cash_received: row.paymentMethod === "cash" ? row.cashReceived : 0,
          p_transaction_reference: null,
        });
        if (completeError) {
          if (isOfflineNetworkError(completeError)) {
            await updateOfflineOrder(row.id, { status: "pending", orderNumber: order.order_number, message: "Pesanan dan pembayaran tersimpan; penyelesaian pembayaran akan dicoba kembali." });
            break;
          }
          await updateOfflineOrder(row.id, { status: "attention", orderNumber: order.order_number, message: `Pesanan ${order.order_number} tersimpan, tetapi pembayaran perlu ditinjau: ${completeError.message}` });
          continue;
        }
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(OFFLINE_ORDER_SYNCED_EVENT, {
          detail: { restaurantId: row.restaurantId, orderNumber: order.order_number },
        }));
      }
      await removeOfflineOrder(row.id);
    }
    rows = await getOfflineOrders(userId);
  } finally {
    syncInProgress = false;
    lastSyncedAtByUser.set(userId, new Date().toISOString());
    await publishQueueStatus(userId, false);
  }
}

export const OFFLINE_QUEUE_CHANGED_EVENT = queueChangedEvent;
