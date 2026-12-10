export type OfflineSyncStatus = {
  pendingCount: number;
  syncing: boolean;
  attentionCount: number;
  lastSyncedAt: string | null;
};

export const OFFLINE_SYNC_STATUS_EVENT = "restoku:offline-sync-status";

export const emptyOfflineSyncStatus: OfflineSyncStatus = {
  pendingCount: 0,
  syncing: false,
  attentionCount: 0,
  lastSyncedAt: null,
};

export function publishOfflineSyncStatus(status: OfflineSyncStatus) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<OfflineSyncStatus>(OFFLINE_SYNC_STATUS_EVENT, {
      detail: status,
    }),
  );
}
