import { create } from 'zustand';
import { api } from '@/api';
import { getOrCreateDeviceId } from '@/utils/installationIdentity';

interface NotificationState {
  unreadCount: number;
  refreshUnread: () => Promise<void>;
  markPushRead: (id: string) => Promise<void>;
  retryPendingReads: () => Promise<void>;
}
let countRequest = 0;
const pendingReads = new Set<string>();
let flushing: Promise<void> | null = null;
export const useNotificationStore = create<NotificationState>((set, get) => ({
  unreadCount: 0,
  refreshUnread: async () => {
    const request = ++countRequest;
    try {
      const unreadCount = await api.getNotificationUnreadCount(await getOrCreateDeviceId());
      if (request === countRequest) set({ unreadCount: Math.max(0, unreadCount || 0) });
    } catch { /* Backend may not be deployed or installation may not be registered yet. */ }
  },
  markPushRead: async (id) => {
    pendingReads.add(id);
    await get().retryPendingReads();
  },
  retryPendingReads: async () => {
    if (flushing) return flushing;
    flushing = (async () => {
      try {
        const deviceId = await getOrCreateDeviceId();
        for (const id of [...pendingReads]) {
          try { await api.markNotificationRead(deviceId, id); pendingReads.delete(id); }
          catch (error: any) { if (error?.response?.status === 404) pendingReads.delete(id); }
        }
      } finally { await get().refreshUnread(); }
    })().catch(() => undefined).finally(() => { flushing = null; });
    return flushing;
  },
}));
