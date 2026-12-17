import { create } from 'zustand';
import { NewsItem, Category, City, Ad, EmbedItem, Settings, NewsQuery, EmbedQuery, api } from '@/api';
import * as SecureStore from '@/utils/storage';
import { getOrCreateGuestId } from '@/utils/notifications';
import { logger } from '@/utils/logger';
const SAVED_NEWS_KEY = 'saved_news';
const LIKED_NEWS_KEY = 'liked_news';
const CITY_PREFERENCES_KEY = 'city_preferences';

interface AppState {
  news: NewsItem[];
  advertisements: Ad[];
  embeds: EmbedItem[];
  categories: Category[];
  cities: City[];
  selectedCityPreferences: string[];
  savedNews: string[];
  likedNews: string[];
  selectedCategory: string | null;
  searchQuery: string;
  settings: Settings | null;
  isLoading: boolean;
  error: string | null;
  theme: 'light' | 'dark';

  fetchNews: (params?: NewsQuery) => Promise<void>;
  fetchAdvertisements: (cityIds?: string[]) => Promise<void>;
  fetchEmbeds: (params?: EmbedQuery) => Promise<void>;
  fetchCategories: () => Promise<void>;
  fetchCities: () => Promise<void>;
  fetchSettings: () => Promise<void>;
  loadCityPreferences: () => Promise<string[]>;
  saveCityPreferences: (cityIds: string[]) => Promise<void>;
  toggleSavedNews: (newsId: string) => Promise<void>;
  trackNewsView: (newsId: string) => Promise<void>;
  trackNewsShare: (newsId: string) => Promise<void>;
  loadSavedNews: () => Promise<void>;
  loadLikedNews: () => Promise<void>;
  toggleLikedNews: (newsId: string) => Promise<void>;
  setSelectedCategory: (categoryId: string | null) => void;
  setSearchQuery: (query: string) => void;
  resetFilters: () => void;
  setTheme: (theme: 'light' | 'dark') => Promise<void>;
  loadTheme: () => Promise<void>;
  trackAdInteraction: (adId: string, action: 'view' | 'click') => Promise<void>;
  trackEmbedInteraction: (embedId: string, action: 'view' | 'click') => Promise<void>;
}

let newsRequest = 0;
let adRequest = 0;
let embedRequest = 0;

export const useAppStore = create<AppState>((set, get) => ({
  news: [],
  advertisements: [],
  embeds: [],
  categories: [],
  cities: [],
  selectedCityPreferences: [],
  savedNews: [],
  likedNews: [],
  selectedCategory: null,
  searchQuery: '',
  settings: null,
  isLoading: false,
  error: null,
  theme: 'light',

  fetchNews: async (params) => {
    const request = ++newsRequest;
    try {
      set({ isLoading: true, error: null });
      // Saved notification/city preferences are not an implicit news filter.
      // The requesting screen supplies cityIds only for an explicit selection.
      const news = await api.getNews(params);
      if (request === newsRequest) set({ news, isLoading: false });
    } catch (err) {
      if (request !== newsRequest) return;
      console.error('Fetch news error:', err);
      const msg = (err as any)?.response?.data?.message || 'Failed to load news';
      set({ error: msg, isLoading: false });
    }
  },

  fetchAdvertisements: async (cityIds) => {
    const request = ++adRequest;
    try {
      const advertisements = await api.getAdvertisements(cityIds);
      if (request === adRequest) set({ advertisements });
    } catch (err) {
      console.error('Fetch advertisements error:', err);
      if (request === adRequest) set({ advertisements: [] });
    }
  },

  fetchEmbeds: async (params) => {
    const request = ++embedRequest;
    try {
      const embeds = await api.getEmbeds(params);
      if (request === embedRequest) set({ embeds });
    } catch (err) {
      console.error('Fetch embeds error:', err);
      if (request === embedRequest) set({ embeds: [] });
    }
  },

  fetchCategories: async () => {
    try {
      set({ isLoading: true, error: null });
      const categories = await api.getCategories();
      set({ categories, isLoading: false });
    } catch (err) {
      console.error('Fetch categories error:', err);
      const msg = (err as any)?.response?.data?.message || 'Failed to load categories';
      set({ error: msg, isLoading: false });
    }
  },

  fetchCities: async () => {
    try {
      const cities = await api.getCities();
      set({ cities });
    } catch (err) {
      console.error('Fetch cities error:', err);
      const msg = (err as any)?.response?.data?.message || 'Failed to load cities';
      set({ error: msg });
    }
  },

  fetchSettings: async () => {
    try {
      const settings = await api.getSettings();
      set({ settings });
    } catch (err) {
      console.error('Fetch settings error:', err);
    }
  },

  loadCityPreferences: async () => {
    try {
      const saved = await SecureStore.getItemAsync(CITY_PREFERENCES_KEY);
      const cityIds = saved ? JSON.parse(saved) : [];
      const normalized = Array.isArray(cityIds) ? cityIds : [];
      set({ selectedCityPreferences: normalized });
      return normalized;
    } catch (err) {
      console.error('Load city preferences error:', err);
      return [];
    }
  },

  saveCityPreferences: async (cityIds) => {
    const uniqueCityIds = [...new Set(cityIds.filter(Boolean))];
    set({ selectedCityPreferences: uniqueCityIds });
    await SecureStore.setItemAsync(CITY_PREFERENCES_KEY, JSON.stringify(uniqueCityIds));

    try {
      const guestId = await getOrCreateGuestId();
      await api.updateGuestCityPreferences(guestId, uniqueCityIds);
    } catch (err) {
      logger('Guest city preference sync skipped until guest registration exists:', err);
    }

    // Home refetches only if an explicitly selected feed filter changes.
    // Do not fetch news here; preferences are also used for notifications.
  },

  loadSavedNews: async () => {
    try {
      const saved = await SecureStore.getItemAsync(SAVED_NEWS_KEY);
      if (saved) {
        set({ savedNews: JSON.parse(saved) });
      }
    } catch (err) {
      console.error('Load saved news error:', err);
    }
  },

  loadLikedNews: async () => {
    try {
      const liked = await SecureStore.getItemAsync(LIKED_NEWS_KEY);
      if (liked) {
        set({ likedNews: JSON.parse(liked) });
      }
    } catch (err) {
      console.error('Load liked news error:', err);
    }
  },

  toggleSavedNews: async (newsId) => {
    const wasSaved = get().savedNews.includes(newsId);
    const newSavedNews = wasSaved
      ? get().savedNews.filter((id) => id !== newsId)
      : [...get().savedNews, newsId];

    set({ savedNews: newSavedNews });

    try {
      await SecureStore.setItemAsync(SAVED_NEWS_KEY, JSON.stringify(newSavedNews));
    } catch (err) {
      console.error('Save news error:', err);
    }

    try {
      const guestId = await getOrCreateGuestId();
      const result = await api.trackNewsInteraction(newsId, {
        guestId,
        action: wasSaved ? 'unsave' : 'save',
        metadata: { cityPreferences: get().selectedCityPreferences },
      });
      set({
        news: get().news.map((item) =>
          item._id === newsId
            ? { ...item, saveCount: result.saveCount, shareCount: result.shareCount, viewCount: result.viewCount, likeCount: result.likeCount }
            : item
        ),
      });
    } catch (err) {
      logger('News save tracking skipped:', err);
    }
  },

  toggleLikedNews: async (newsId) => {
    const wasLiked = get().likedNews.includes(newsId);
    const newLikedNews = wasLiked
      ? get().likedNews.filter((id) => id !== newsId)
      : [...get().likedNews, newsId];

    set({ likedNews: newLikedNews });

    try {
      await SecureStore.setItemAsync(LIKED_NEWS_KEY, JSON.stringify(newLikedNews));
    } catch (err) {
      console.error('Like news error:', err);
    }

    try {
      const guestId = await getOrCreateGuestId();
      const result = await api.trackNewsInteraction(newsId, {
        guestId,
        action: wasLiked ? 'unlike' : 'like',
        metadata: { cityPreferences: get().selectedCityPreferences },
      });
      set({
        news: get().news.map((item) =>
          item._id === newsId
            ? { ...item, likeCount: result.likeCount, saveCount: result.saveCount, shareCount: result.shareCount, viewCount: result.viewCount }
            : item
        ),
      });
    } catch (err) {
      logger('News like tracking skipped:', err);
    }
  },

  trackNewsView: async (newsId) => {
    try {
      const guestId = await getOrCreateGuestId();
      const result = await api.trackNewsInteraction(newsId, {
        guestId,
        action: 'view',
        metadata: { cityPreferences: get().selectedCityPreferences },
      });
      if (result.changed) {
        set({
          news: get().news.map((item) =>
            item._id === newsId
              ? { ...item, viewCount: result.viewCount, saveCount: result.saveCount, shareCount: result.shareCount }
              : item
          ),
        });
      }
    } catch (err) {
      logger('News view tracking skipped:', err);
    }
  },

  trackNewsShare: async (newsId) => {
    try {
      const guestId = await getOrCreateGuestId();
      const result = await api.trackNewsInteraction(newsId, {
        guestId,
        action: 'share',
        metadata: { cityPreferences: get().selectedCityPreferences },
      });
      set({
        news: get().news.map((item) =>
          item._id === newsId
            ? { ...item, shareCount: result.shareCount, saveCount: result.saveCount, viewCount: result.viewCount }
            : item
        ),
      });
    } catch (err) {
      logger('News share tracking skipped:', err);
    }
  },

  trackAdInteraction: async (adId, action) => {
    try {
      const result = await api.trackAdInteraction(adId, action);
      set({
        advertisements: get().advertisements.map((item) =>
          item._id === adId
            ? { ...item, viewCount: result.viewCount, clickCount: result.clickCount }
            : item
        ),
      });
    } catch (err) {
      logger('Ad interaction tracking skipped:', err);
    }
  },

  trackEmbedInteraction: async (embedId, action) => {
    try {
      const result = await api.trackEmbedInteraction(embedId, action);
      set({
        embeds: get().embeds.map((item) =>
          item._id === embedId
            ? { ...item, viewCount: result.viewCount, clickCount: result.clickCount }
            : item
        ),
      });
    } catch (err) {
      logger('Embed interaction tracking skipped:', err);
    }
  },

  setSelectedCategory: (categoryId) => set({ selectedCategory: categoryId }),
  setSearchQuery: (query) => set({ searchQuery: query }),
  resetFilters: () =>
    set({
      selectedCategory: null,
      searchQuery: '',
    }),

  setTheme: async (theme) => {
    set({ theme });
    await SecureStore.setItemAsync('theme_preference', theme);
  },

  loadTheme: async () => {
    try {
      const saved = await SecureStore.getItemAsync('theme_preference');
      if (saved === 'light' || saved === 'dark') {
        set({ theme: saved });
      }
    } catch (err) {
      console.error('Load theme error:', err);
    }
  },
}));
