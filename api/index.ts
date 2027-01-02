import apiClient from './client';

export interface MediaItem {
  _id?: string;
  url: string;
  type: 'image' | 'video' | 'pdf';
  originalName?: string;
}

export interface City {
  _id: string;
  name: string;
  state?: { _id: string; name: string };
  country?: { _id: string; name: string };
}

export interface NewsItem {
  _id: string;
  title?: string;
  titleLink?: string;
  title_link?: string;
  description?: string;
  content?: string;
  category?: { _id: string; name: string; backgroundColor?: string; textColor?: string };
  categories?: Category[];
  cities?: City[];
  hashtags?: string[];
  publishedDate?: string;
  media?: MediaItem[];
  reporter?: { name?: string; avatar?: string };
  hideReporter?: boolean;
  isBreaking?: boolean;
  breakingText?: string;
  titleColor?: string;
  titleFontSize?: number | string;
  descriptionFontSize?: number | string;
  breakingBgColor?: string;
  breakingTextColor?: string;
  isBreakingBlink?: boolean;
  isActive?: boolean;
  isPinned?: boolean;
  pinOrder?: number;
  sortOrder?: number;
  viewCount?: number;
  saveCount?: number;
  shareCount?: number;
  likeCount?: number;
}

export interface Ad {
  cities?: (City | string)[];
  _id: string;
  name: string;
  label: string;
  bannerImage: string;
  redirectUrl: string;
  positionAfterNews: number;
  isEnabled: boolean;
  categories?: any[];
  viewCount?: number;
  clickCount?: number;
}

export interface EmbedQuery {
  enabledOnly?: boolean;
  search?: string;
  category?: string;
}

export interface EmbedItem {
  _id: string;
  title: string;
  embedCode: string;
  renderMode?: "legacy" | "isolated";
  renderUrl?: string | null;
  shareUrl?: string; 
  height: number;
  width?: number | null;
  autoSize?: boolean;
  widthMode?: "fill" | "contain" | "original";
  paddingHorizontal?: number;
  paddingVertical?: number;
  alignment?: "left" | "center" | "right";
  positionAfterNews: number;
  isEnabled: boolean;
  categories?: any[];
  viewCount?: number;
  clickCount?: number;
}

export interface Settings {
  appUpdates?: {
    android?: { latestVersion?: string; minimumVersion?: string; storeUrl?: string };
    ios?: { latestVersion?: string; minimumVersion?: string; storeUrl?: string };
    updateMessage?: string;
  };
  appLogo?: string;
  appIcon?: string;
  defaultNewsImage?: string;
  defaultShareImage?: string;
}

export interface RegisterGuestPayload {
  guestId: string;
  deviceId?: string;
  fcmToken?: string;
  expoPushToken?: string;
  platform?: string;
  deviceName?: string;
  appVersion?: string;
  versionCode?: number;
  notificationsEnabled?: boolean;
  cityPreferences?: string[];
}

export interface Category {
  _id: string;
  name: string;
  backgroundColor?: string;
  textColor?: string;
  isHighlighted?: boolean;
  isVisible?: boolean;
}

export interface NewsQuery {
  category?: string;
  search?: string;
  cityIds?: string[];
  stateId?: string;
  dateFilter?: 'today';
  date?: string;
  startDate?: string;
  endDate?: string;
}

export interface HistoryNotification {
  _id: string;
  title: string;
  body?: string;
  image?: string;
  type: string;
  newsId?: string;
  isBreaking?: boolean;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}
export interface NotificationHistoryResponse {
  success: boolean;
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  notifications: HistoryNotification[];
}
const installationHeaders = (deviceId: string) => ({ Authorization: `Bearer ${deviceId}` });

export const api = {
  getNotificationHistory: async (deviceId: string, page = 1, unread = false) => {
    const response = await apiClient.get<NotificationHistoryResponse>('/api/notifications/', {
      headers: installationHeaders(deviceId), params: { page, limit: 20, ...(unread ? { unread: true } : {}) },
    });
    return response.data;
  },
  getNotificationUnreadCount: async (deviceId: string) => {
    const response = await apiClient.get<{ success: boolean; unreadCount: number }>('/api/notifications/unread-count', { headers: installationHeaders(deviceId) });
    return response.data.unreadCount;
  },
  markNotificationRead: async (deviceId: string, id: string) => {
    await apiClient.patch(`/api/notifications/${encodeURIComponent(id)}/read`, {}, { headers: installationHeaders(deviceId) });
  },
  markAllNotificationsRead: async (deviceId: string) => {
    await apiClient.patch('/api/notifications/read-all', {}, { headers: installationHeaders(deviceId) });
  },
  deleteNotification: async (deviceId: string, id: string) => {
    await apiClient.delete(`/api/notifications/${encodeURIComponent(id)}`, { headers: installationHeaders(deviceId) });
  },

  getNews: async (params?: NewsQuery) => {
    const response = await apiClient.get('/api/news', {
      params: {
        ...params,
        cityIds: params?.cityIds?.length ? JSON.stringify(params.cityIds) : undefined,
      },
    });
    return response.data.data as NewsItem[];
  },

  getNewsById: async (id: string) => {
    const response = await apiClient.get(`/api/news/${id}`);
    return response.data.data as NewsItem;
  },

  getAdvertisements: async (cityIds?: string[]) => {
    const response = await apiClient.get('/api/advertisements', {
      params: { enabledOnly: true, cityIds: cityIds?.length ? JSON.stringify(cityIds) : undefined },
    });
    return response.data.data as Ad[];
  },

  getEmbeds: async (params?: EmbedQuery) => {
    const response = await apiClient.get('/api/embeds', {
      params: {
        enabledOnly: params?.enabledOnly ?? true,
        search: params?.search,
        category: params?.category,
      },
    });
    return response.data.data as EmbedItem[];
  },

  getCategories: async () => {
    const response = await apiClient.get('/api/categories');
    return response.data.data as Category[];
  },

  getCities: async () => {
    const response = await apiClient.get('/api/locations/cities');
    return response.data.data as City[];
  },

  getSettings: async () => {
    const response = await apiClient.get('/api/settings');
    return response.data.settings as Settings;
  },

registerGuestUser: async (payload: RegisterGuestPayload) => {

  const response = await apiClient.post('/api/guest-users', payload);


  return response.data.data;
},

  updateGuestNotificationPreference: async (guestId: string, notificationsEnabled: boolean, deviceId?: string) => {
    const response = await apiClient.patch(`/api/guest-users/${guestId}/notifications`, {
      notificationsEnabled,
      ...(deviceId ? { deviceId } : {}),
    });
    return response.data.data;
  },

  updateGuestCityPreferences: async (guestId: string, cityPreferences: string[]) => {
    const response = await apiClient.patch(`/api/guest-users/${guestId}/cities`, {
      cityPreferences,
    });
    return response.data.data;
  },

  trackNewsInteraction: async (
    newsId: string,
    payload: { guestId: string; action: 'view' | 'save' | 'unsave' | 'share' | 'like' | 'unlike'; metadata?: Record<string, unknown> }
  ) => {
    const response = await apiClient.post(`/api/news/${newsId}/track`, payload);
    return response.data.data as {
      newsId: string;
      action: string;
      changed: boolean;
      viewCount: number;
      saveCount: number;
      shareCount: number;
      likeCount: number;
    };
  },

  trackAdInteraction: async (
    adId: string,
    action: 'view' | 'click'
  ) => {
    const response = await apiClient.post(`/api/advertisements/${adId}/track`, { action });
    return response.data.data as {
      advertisementId: string;
      action: 'view' | 'click';
      viewCount: number;
      clickCount: number;
    };
  },

  trackEmbedInteraction: async (
    embedId: string,
    action: 'view' | 'click'
  ) => {
    const response = await apiClient.post(`/api/embeds/${embedId}/track`, { action });
    return response.data.data as {
      embedId: string;
      action: 'view' | 'click';
      viewCount: number;
      clickCount: number;
    };
  },
};
