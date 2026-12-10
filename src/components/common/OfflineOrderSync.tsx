import { useEffect } from "react";
import { useAuth } from "../../contexts/AuthContext";
import {
  OFFLINE_QUEUE_CHANGED_EVENT,
  publishCurrentOfflineQueue,
  recoverInFlightOfflineOrders,
  syncOfflineOrders,
} from "../../lib/offlineOrders";

const OfflineOrderSync = () => {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return;
    let active = true;
    const synchronize = () => {
      if (navigator.onLine) void syncOfflineOrders(user.id);
    };
    const onQueueChanged = (event: Event) => {
      const shouldSync = (event as CustomEvent<{ shouldSync?: boolean }>).detail?.shouldSync;
      void publishCurrentOfflineQueue(user.id);
      if (shouldSync) synchronize();
    };
    const initialize = async () => {
      try {
        await recoverInFlightOfflineOrders(user.id);
        if (!active) return;
        await publishCurrentOfflineQueue(user.id);
        synchronize();
      } catch {
        // The app can still operate online if this browser does not support IndexedDB.
      }
    };
    void initialize();
    window.addEventListener("online", synchronize);
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, onQueueChanged);
    const retryTimer = window.setInterval(synchronize, 20_000);
    return () => {
      active = false;
      window.removeEventListener("online", synchronize);
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, onQueueChanged);
      window.clearInterval(retryTimer);
    };
  }, [user?.id]);

  return null;
};

export default OfflineOrderSync;
