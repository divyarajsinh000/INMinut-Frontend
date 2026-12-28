import { useEmbedFeed } from "@/hooks/useEmbedScroll";
import {
  AccessibilityInfo,
  Animated,
  View,
  FlatList,
  StyleSheet,
  RefreshControl,
  Text,
  Pressable,
  Image,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCallback, useEffect, useRef, useState, memo } from "react";
import { Image as ExpoImage } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import NewsCard from "@/components/NewsCard";
import AdCard from "@/components/AdCard";
import EmbedCard from "@/components/EmbedCard";
import NewsFilterSheet, {
  type NewsDateFilter,
} from "@/components/NewsFilterSheet";
import CityPreferenceModal from "@/components/CityPreferenceModal";
import OnboardingSlider, {
  hasCompletedOnboarding,
} from "@/components/OnboardingSlider";
import AppGuideOverlay, {
  hasCompletedAppGuide,
} from "@/components/AppGuideOverlay";
import { useAppStore } from "@/store";
import { useNotificationStore } from "@/store/notificationHistory";
import { Ad, NewsItem, EmbedItem, Category, api } from "@/api";
import { AppPalette } from "@/constants/theme";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "@/utils/storage";
import { getImageMedia, getMediaUrl } from "@/utils/media";
import {
  ALL_FEED_CITIES,
  allFeedLocation,
  categoryTabLocation,
  resolveFeedCityIds,
} from "@/utils/feedFilters";

const CITY_PREFERENCE_SETUP_KEY = "city_preference_setup_done";

type CategoryTab = Omit<Category, "_id"> & { _id: string | null };
const ALL_NEWS_TAB: CategoryTab = { _id: null, name: "All News" };
const validCategoryColor = (value: string | undefined, fallback: string) =>
  typeof value === "string" &&
  /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim())
    ? value.trim()
    : fallback;

type FeedItem =
  | { type: "news"; data: NewsItem }
  | { type: "ad"; data: Ad; key: string }
  | { type: "embed"; data: EmbedItem; key: string }
  | { type: "section"; title: string; key: string };

const hasRenderableNews = (item: NewsItem) => {
  if (item.isActive === false) return false;
  const hasText =
    !!item.title?.trim() ||
    !!item.description?.trim() ||
    !!item.content?.trim();
  const hasMedia = (item.media || []).some((media) => !!media?.url);
  return hasText || hasMedia;
};

const FeedNewsCard = memo(function FeedNewsCard({ item }: { item: NewsItem }) {
  const open = useCallback(() => router.push({ pathname: "/news/reader", params: { id: item._id } }), [item._id]);
  return <NewsCard item={item} onOpen={open} />;
});

export default function HomeScreen() {
  const params = useLocalSearchParams<{
    newsId?: string | string[];
    newsSource?: string | string[];
    openFilters?: string | string[];
  }>();

  const incomingNewsId = Array.isArray(params.newsId)
    ? params.newsId[0]
    : params.newsId;

  const incomingNewsSource = Array.isArray(params.newsSource)
    ? params.newsSource[0]
    : params.newsSource;
  const {
    news,
    categories,
    advertisements,
    embeds,
    cities,
    selectedCityPreferences,
    selectedCategory,
    fetchNews,
    fetchCategories,
    fetchAdvertisements,
    fetchEmbeds,
    fetchCities,
    fetchSettings,
    loadCityPreferences,
    saveCityPreferences,
    loadSavedNews,
    loadLikedNews,
    trackNewsView,
    setSelectedCategory,
    isLoading,
    error,
    theme,
    settings,
  } = useAppStore();

  const isDark = theme === "dark";
  const themeStyles = {
    bg: isDark ? "#111111" : "#FFF5F5",
    card: isDark ? "#1E293B" : "#FFFFFF",
    text: isDark ? "#F8FAFC" : "#111111",
    border: isDark ? "#334155" : "#FECACA",
    textSecondary: isDark ? "#94A3B8" : "#475569",
  };

  const [showFilters, setShowFilters] = useState(false);
  const [modalCategory, setModalCategory] = useState(false);
  const [modalLocation, setModalLocation] = useState(false);
  const [dateFilter, setDateFilter] = useState<NewsDateFilter>({ mode: "all" });
  useEffect(() => {
    if (!params.openFilters) return;
    setShowFilters(true);
    router.setParams({ openFilters: undefined });
  }, [params.openFilters]);
  const [showCityModal, setShowCityModal] = useState(false);
  // Start with all locations, even when saved city preferences exist.
  // Preferences only filter the feed when the user explicitly chooses them.
  const [feedLocation, setFeedLocation] = useState(allFeedLocation);
  const { cityId: selectedFeedCityId, stateId } = feedLocation;
  const isFocused = useIsFocused();
  const unreadCount = useNotificationStore(s => s.unreadCount);
  const refreshUnread = useNotificationStore(s => s.refreshUnread);
  useEffect(() => { if (isFocused) void refreshUnread(); }, [isFocused, refreshUnread]);
  const [fetchVersion, setFetchVersion] = useState(0);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showAppGuide, setShowAppGuide] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const [notificationNews, setNotificationNews] = useState<NewsItem | null>(
    null,
  );
  const [isLoadingNotificationNews, setIsLoadingNotificationNews] =
    useState(false);
  const [notificationNewsError, setNotificationNewsError] = useState<
    string | null
  >(null);
  const [openedNewsId, setOpenedNewsId] = useState<string | null>(null);
  const [openedNewsSource, setOpenedNewsSource] = useState<
    "share" | "notification" | null
  >(null);
  const [activeEmbedKey, setActiveEmbedKey] = useState<string | null>(null);
  const handleEmbedInteraction = useCallback((key: string, active: boolean) => {
    setActiveEmbedKey(previous => active ? key : previous === key ? null : previous);
  }, []);
  useEffect(() => { setActiveEmbedKey(null); }, [selectedCategory, feedLocation, isFocused]);
  useEffect(() => {
    if (!activeEmbedKey) return;
    // Recover category swipes and refresh if a native view consumed finger-up.
    const timer = setTimeout(() => setActiveEmbedKey(null), 5000);
    return () => clearTimeout(timer);
  }, [activeEmbedKey]);
  const { list: newsListRef, onScroll: onFeedScroll, scrollBy } = useEmbedFeed<FeedItem>();
  const categoryScrollRef = useRef<ScrollView>(null);
  const categoryLayouts = useRef<Record<string, { x: number; width: number }>>(
    {},
  );
  const categoryViewport = useRef(0);
  const visibleCategories = categories.filter(
    (category) => category.isVisible !== false,
  );
  const categoryTabs: CategoryTab[] = [ALL_NEWS_TAB, ...visibleCategories];
  const hasHighlightedCategories = visibleCategories.some(
    (category) => category.isHighlighted === true,
  );
  const categoryPulse = useRef(new Animated.Value(1)).current;
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (mounted) setReduceMotion(value);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  useEffect(() => {
    categoryPulse.setValue(1);
    if (!isFocused || reduceMotion || !hasHighlightedCategories) return;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(categoryPulse, {
          toValue: 0.55,
          duration: 850,
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(categoryPulse, {
          toValue: 1,
          duration: 850,
          useNativeDriver: true,
          isInteraction: false,
        }),
      ]),
    );
    animation.start();
    return () => {
      animation.stop();
      categoryPulse.setValue(1);
    };
  }, [categoryPulse, hasHighlightedCategories, isFocused, reduceMotion]);

  const selectedCategoryRef = useRef(selectedCategory);
  selectedCategoryRef.current = selectedCategory;
  const centerCategory = useCallback((id: string | null) => {
    const layout = categoryLayouts.current[id || "__all__"];
    if (!layout || !categoryViewport.current) return;
    categoryScrollRef.current?.scrollTo({
      x: Math.max(
        0,
        layout.x + layout.width / 2 - categoryViewport.current / 2,
      ),
      animated: true,
    });
  }, []);
  useEffect(() => {
    centerCategory(selectedCategory);
  }, [selectedCategory, centerCategory]);
  const refreshInProgressRef = useRef(false);

  const viewedNewsIdsRef = useRef<Set<string>>(new Set());
  const feedForPrefetch = useRef<FeedItem[]>([]);
  const prefetchedUrls = useRef(new Set<string>());
  const prefetchBusy = useRef(false);
  const prefetchNearbyImages = useCallback((start: number) => {
    if (prefetchBusy.current) return;
    const urls = feedForPrefetch.current.slice(Math.max(0, start), Math.max(0, start) + 6)
      .flatMap((entry) => entry.type === "news"
        ? getImageMedia(entry.data.media || []).slice(0, 1).map((media) => getMediaUrl(media.url))
        : [])
      .filter((url) => !!url && !prefetchedUrls.current.has(url));
    const unique = [...new Set(urls)];
    if (!unique.length) return;
    prefetchBusy.current = true;
    void ExpoImage.prefetch(unique, "memory-disk").then((ok) => {
      if (ok) {
        if (prefetchedUrls.current.size > 250) prefetchedUrls.current.clear();
        unique.forEach((url) => prefetchedUrls.current.add(url));
      }
    }).catch(() => undefined).finally(() => { prefetchBusy.current = false; });
  }, []);
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;
  const onViewableItemsChanged = useRef(
    ({
      viewableItems,
    }: {
      viewableItems: Array<{ item: FeedItem; isViewable: boolean; index: number | null }>;
    }) => {
      const indices = viewableItems.filter((entry) => entry.isViewable && entry.index !== null).map((entry) => entry.index as number);
      if (indices.length) prefetchNearbyImages(Math.min(...indices));
      viewableItems.forEach(({ item, isViewable }) => {
        if (!isViewable || item.type !== "news") return;
        const newsId = item.data._id;
        if (viewedNewsIdsRef.current.has(newsId)) return;
        viewedNewsIdsRef.current.add(newsId);
        trackNewsView(newsId);
      });
    },
  ).current;

  const loadData = useCallback(async () => {
    if (refreshInProgressRef.current) return;

    refreshInProgressRef.current = true;
    setIsRefreshingAll(true);

    try {
      const [, onboardingDone, cityPreferenceSetupDone, appGuideDone] =
        await Promise.all([
          loadCityPreferences(),
          hasCompletedOnboarding(),
          SecureStore.getItemAsync(CITY_PREFERENCE_SETUP_KEY),
          hasCompletedAppGuide(),
        ]);

      await Promise.all([
        fetchCategories(),
        fetchCities(),
        fetchSettings(),
        loadSavedNews(),
        loadLikedNews(),
      ]);

      if (!onboardingDone) {
        setShowOnboarding(true);
      } else if (!cityPreferenceSetupDone) {
        setShowCityModal(true);
      } else if (!appGuideDone) {
        setShowAppGuide(true);
      }

      setFetchVersion((v) => v + 1);
      viewedNewsIdsRef.current.clear();
      setPreferencesLoaded(true);
    } finally {
      refreshInProgressRef.current = false;
      setIsRefreshingAll(false);
    }
  }, [
    fetchCategories,
    fetchCities,
    fetchSettings,
    loadCityPreferences,
    loadLikedNews,
    loadSavedNews,
  ]);

  const handleLogoPress = useCallback(() => {
    newsListRef.current?.scrollToOffset({
      offset: 0,
      animated: true,
    });

    loadData();
  }, [loadData]);

  const closeNotificationNews = useCallback(() => {
    setNotificationNews(null);
    setNotificationNewsError(null);
    setOpenedNewsId(null);
    setOpenedNewsSource(null);

    router.setParams({
      newsId: undefined,
      newsSource: undefined,
    });
  }, []);

  const handleCategorySelect = useCallback(
    (categoryId: string | null, resetLocation = true) => {
      setModalCategory(false);
      if (resetLocation && categoryId === null) {
        setModalLocation(false);
        setFeedLocation(previous => categoryTabLocation(previous, categoryId));
      }
      setSelectedCategory(categoryId);
      if (openedNewsId) closeNotificationNews();
      newsListRef.current?.scrollToOffset({ offset: 0, animated: true });
    },
    [setSelectedCategory, openedNewsId, closeNotificationNews],
  );

  const changeCategoryBySwipe = useCallback(
    (direction: "next" | "previous") => {
      const categoryIds = [
        null,
        ...categories
          .filter((category) => category.isVisible !== false)
          .map((category) => category._id),
      ];
      const currentIndex = categoryIds.indexOf(selectedCategory);
      const nextIndex = currentIndex + (direction === "next" ? 1 : -1);
      if (nextIndex < 0 || nextIndex >= categoryIds.length) return;
      handleCategorySelect(categoryIds[nextIndex]);
    },
    [categories, selectedCategory, handleCategorySelect],
  );

  const handleFeedCitySelect = useCallback(
    (cityId: string | null) => {
      setModalLocation(false);
      setFeedLocation({ cityId, stateId: null });
      if (openedNewsId) closeNotificationNews();
      viewedNewsIdsRef.current.clear();
      newsListRef.current?.scrollToOffset({ offset: 0, animated: true });
    },
    [openedNewsId, closeNotificationNews],
  );

  const appliedLocationLabel = stateId
    ? cities.find(c => c.state?._id === stateId)?.state?.name || "Selected state"
    : selectedFeedCityId
      ? cities.find(c => c._id === selectedFeedCityId)?.name || "Selected city"
      : selectedFeedCityId === null && selectedCityPreferences.length
        ? "My preferred cities"
        : null;

  const appliedFilters = [
    ...(modalLocation && appliedLocationLabel ? [{ key: "location", label: appliedLocationLabel, clear: () => handleFeedCitySelect(ALL_FEED_CITIES) }] : []),
    ...(modalCategory && selectedCategory ? [{ key: "category", label: categories.find(c => c._id === selectedCategory)?.name || "Selected category", clear: () => handleCategorySelect(null, false) }] : []),
    ...(dateFilter.mode !== "all" ? [{ key: "date", label: dateFilter.mode === "today" ? "Today" : dateFilter.date, clear: () => { setDateFilter({ mode: "all" }); newsListRef.current?.scrollToOffset({ offset: 0, animated: false }); } }] : []),
  ];

  const selectedPreferenceCities = cities.filter((city) =>
    selectedCityPreferences.includes(city._id),
  );
  const allCitiesSelected = !stateId && (
    selectedFeedCityId === ALL_FEED_CITIES ||
    (selectedFeedCityId === null && !selectedCityPreferences.length)
  );
  const handleRemovePreferredCity = useCallback(
    async (cityId: string) => {
      setFeedLocation(previous =>
        previous.cityId === cityId ? allFeedLocation() : previous,
      );
      await saveCityPreferences(
        selectedCityPreferences.filter((id) => id !== cityId),
      );
      viewedNewsIdsRef.current.clear();
      newsListRef.current?.scrollToOffset({ offset: 0, animated: true });
    },
    [selectedCityPreferences, saveCityPreferences],
  );

  const categorySwipeGesture = Gesture.Pan().enabled(!activeEmbedKey)
    // Let the news feed keep handling normal vertical scrolling.
    .activeOffsetX([-24, 24])
    .failOffsetY([-8, 8])
    .onEnd((event) => {
      const isSwipeLeft = event.translationX < -60 || event.velocityX < -650;
      const isSwipeRight = event.translationX > 60 || event.velocityX > 650;

      if (isSwipeLeft) {
        changeCategoryBySwipe("next");
      } else if (isSwipeRight) {
        changeCategoryBySwipe("previous");
      }
    })
    .runOnJS(true);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Use a primitive key: changing saved preferences while viewing all cities
  // does not alter the query or trigger a duplicate feed request.
  const cityKey = JSON.stringify(
    resolveFeedCityIds(feedLocation, selectedCityPreferences, cities),
  );
  const dateMode = dateFilter.mode;
  const selectedDate = dateFilter.mode === "date" ? dateFilter.date : undefined;
  useEffect(() => {
    if (!preferencesLoaded || !isFocused || isRefreshingAll) return;
    const ids: string[] = JSON.parse(cityKey);
    void fetchNews({
      category: selectedCategory || undefined,
      cityIds: !stateId && ids.length ? ids : undefined,
      stateId: stateId || undefined,
      dateFilter: dateMode === "today" ? "today" : undefined,
      date: selectedDate,
    });
    void fetchAdvertisements(ids);
  }, [
    selectedCategory,
    cityKey,
    stateId,
    dateMode,
    selectedDate,
    preferencesLoaded,
    isFocused,
    isRefreshingAll,
    fetchVersion,
    fetchNews,
    fetchAdvertisements,
  ]);

  useEffect(() => {
    if (!preferencesLoaded || !isFocused || isRefreshingAll) return;
    void fetchEmbeds({ category: selectedCategory || "all" });
  }, [
    selectedCategory,
    preferencesLoaded,
    isFocused,
    isRefreshingAll,
    fetchVersion,
    fetchEmbeds,
  ]);

  useEffect(() => {
    if (!incomingNewsId) return;

    setOpenedNewsId(incomingNewsId);
    setOpenedNewsSource(
      incomingNewsSource === "notification" ? "notification" : "share",
    );
  }, [incomingNewsId, incomingNewsSource]);

  useEffect(() => {
    let cancelled = false;

    const loadNotificationNews = async () => {
      if (!openedNewsId) {
        setIsLoadingNotificationNews(false);
        setNotificationNewsError(null);
        return;
      }

      setIsLoadingNotificationNews(true);
      setNotificationNewsError(null);

      try {
        const selectedNews = await api.getNewsById(openedNewsId);
        if (!cancelled) {
          setNotificationNews(selectedNews);
          viewedNewsIdsRef.current.delete(selectedNews._id);

          // Keep Home mounted. Only clear the query params after the selected
          // news has loaded successfully, so app restart returns to normal Home.
          router.setParams({
            newsId: undefined,
            newsSource: undefined,
          });
        }
      } catch (notificationError) {
        console.error("Fetch notification news error:", notificationError);
        if (!cancelled) {
          setNotificationNews(null);
          setNotificationNewsError(
            "This news could not be opened. It may have been removed.",
          );
        }
      } finally {
        if (!cancelled) setIsLoadingNotificationNews(false);
      }
    };

    loadNotificationNews();

    return () => {
      cancelled = true;
    };
  }, [openedNewsId]);
  const feedItems: FeedItem[] = [];

  // 1. Inject ads/embeds that should appear before any news items (position === 0)
  advertisements.forEach((ad) => {
    const position =
      ad.positionAfterNews !== undefined ? Number(ad.positionAfterNews) : 4;
    const adCategories =
      ad.categories
        ?.map((c) => (typeof c === "string" ? c : c?._id))
        .filter(Boolean) || [];
    const isTargetingAll = adCategories.length === 0;
    const matchesCategory = selectedCategory
      ? isTargetingAll || adCategories.includes(selectedCategory)
      : isTargetingAll;

    if (ad.isEnabled && position === 0 && matchesCategory) {
      feedItems.push({ type: "ad", data: ad, key: `${ad._id}-top` });
    }
  });
  embeds.forEach((emb) => {
    const position =
      emb.positionAfterNews !== undefined ? Number(emb.positionAfterNews) : 5;
    const embCategories =
      emb.categories
        ?.map((c) => (typeof c === "string" ? c : c?._id))
        .filter(Boolean) || [];
    const isTargetingAll =
      Array.isArray(emb.categories) && emb.categories.length === 0;
    const matchesCategory = selectedCategory
      ? isTargetingAll || embCategories.includes(selectedCategory)
      : isTargetingAll;

    if (emb.isEnabled && position === 0 && matchesCategory) {
      feedItems.push({ type: "embed", data: emb, key: `${emb._id}-top` });
    }
  });

  // 2. Iterate news items and inject subsequent ads/embeds (position > 0)
  news.filter(hasRenderableNews).forEach((item, index) => {
    feedItems.push({ type: "news", data: item });
    advertisements.forEach((ad) => {
      const position =
        ad.positionAfterNews !== undefined ? Number(ad.positionAfterNews) : 4;
      const adCategories =
        ad.categories
          ?.map((c) => (typeof c === "string" ? c : c?._id))
          .filter(Boolean) || [];
      const isTargetingAll = adCategories.length === 0;
      const matchesCategory = selectedCategory
        ? isTargetingAll || adCategories.includes(selectedCategory)
        : isTargetingAll;

      if (
        ad.isEnabled &&
        position > 0 &&
        index + 1 === position &&
        matchesCategory
      ) {
        feedItems.push({ type: "ad", data: ad, key: `${ad._id}-${index}` });
      }
    });
    embeds.forEach((emb) => {
      const position =
        emb.positionAfterNews !== undefined ? Number(emb.positionAfterNews) : 5;
      const embCategories =
        emb.categories
          ?.map((c) => (typeof c === "string" ? c : c?._id))
          .filter(Boolean) || [];
      const isTargetingAll =
        Array.isArray(emb.categories) && emb.categories.length === 0;
      const matchesCategory = selectedCategory
        ? isTargetingAll || embCategories.includes(selectedCategory)
        : isTargetingAll;

      if (
        emb.isEnabled &&
        position > 0 &&
        index + 1 === position &&
        matchesCategory
      ) {
        feedItems.push({
          type: "embed",
          data: emb,
          key: `${emb._id}-${index}`,
        });
      }
    });
  });

  const regularFeedItems = notificationNews
    ? feedItems.filter(
        (feedItem) =>
          feedItem.type !== "news" ||
          feedItem.data._id !== notificationNews._id,
      )
    : feedItems;

  const displayedFeedItems: FeedItem[] = notificationNews
    ? [
        { type: "news", data: notificationNews },
        { type: "section", title: "All News", key: "all-news-section" },
        ...regularFeedItems,
      ]
    : regularFeedItems;

  useEffect(() => {
    feedForPrefetch.current = displayedFeedItems;
  }, [displayedFeedItems]);

  const renderItem = ({ item, index }: { item: FeedItem; index: number }) => {
    if (item.type === "section") {
      return (
        <View style={styles.allNewsSection}>
          <View style={styles.allNewsLine} />
          <Text style={[styles.allNewsTitle, { color: themeStyles.text }]}>
            {item.title}
          </Text>
          <View style={styles.allNewsLine} />
        </View>
      );
    }
    if (item.type === "ad") return <AdCard item={item.data} />;
    if (item.type === "embed") return <EmbedCard item={item.data} interactionKey={item.key} onInteractionChange={handleEmbedInteraction} onScrollFeed={scrollBy} />;
    return (
      <FeedNewsCard item={item.data} />
    );
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: themeStyles.bg }]}
    >
      <View style={[styles.container, { backgroundColor: themeStyles.bg }]}>
        <View style={[styles.hero, { backgroundColor: themeStyles.bg }]}>
          <View style={styles.heroTopRow}>
            <Pressable
              style={({ pressed }) => [
                styles.logoBox,
                pressed && styles.logoPressed,
              ]}
              onPress={handleLogoPress}
              disabled={isRefreshingAll}
              accessibilityRole="button"
              accessibilityLabel="Refresh all app data"
              accessibilityHint="Reloads news, categories, advertisements, embeds, cities and settings"
              hitSlop={6}
            >
              <View style={styles.logoImageWrap}>
                <ExpoImage
                  source={
                    settings?.appLogo
                      ? { uri: getMediaUrl(settings.appLogo) }
                      : require("../../assets/images/logo.png")
                  }
                  style={styles.logo}
                  contentFit="contain"
                  contentPosition="left center"
                  transition={200}
                />
              </View>
            </Pressable>

            <View style={styles.headerActions}>
              <Pressable style={[styles.headerIconButton, { width: 34, height: 44 }]}
                onPress={() => router.push('/notification-history' as const)}
                accessibilityRole="button" accessibilityLabel={`Notifications, ${unreadCount} unread`}>
                <Ionicons name="notifications-outline" size={25} color={AppPalette.brightOrange} />
                {unreadCount > 0 && <View style={styles.notificationBadge}><Text style={styles.notificationBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text></View>}
              </Pressable>
              <Pressable
                style={styles.headerIconButton}
                onPress={() => setShowAppGuide(true)}
                hitSlop={12}
              >
                <Ionicons
                  name="help-circle-outline"
                  size={25}
                  color={AppPalette.brightOrange}
                />
              </Pressable>

              <Pressable
                style={styles.headerIconButton}
                onPress={() => setShowCityModal(true)}
                hitSlop={12}
              >
                <Ionicons
                  name="location-outline"
                  size={25}
                  color={AppPalette.brightOrange}
                />
              </Pressable>
            </View>
          </View>
        </View>

        {(
          <View style={styles.selectedCitiesSection}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.selectedCitiesContent}
            >
              <Pressable onPress={() => handleFeedCitySelect(ALL_FEED_CITIES)} accessibilityRole="button"
                accessibilityState={{ selected: allCitiesSelected }}
                style={[styles.selectedCityPill, { paddingRight: 12, backgroundColor: allCitiesSelected ? AppPalette.brightOrange : themeStyles.card, borderColor: themeStyles.border }]}>
                <Text style={[styles.selectedCityPillText, { color: allCitiesSelected ? "#FFFFFF" : themeStyles.text }]}>All Cities</Text>
              </Pressable>
              {selectedPreferenceCities.map((city) => (
                <View
                  key={city._id}
                  style={[
                    styles.selectedCityPill,
                    {
                      backgroundColor: !stateId && (selectedFeedCityId === city._id || selectedFeedCityId === null) ? (isDark ? "#35251D" : "#FFEDD5") : themeStyles.card,
                      borderColor: !stateId && (selectedFeedCityId === city._id || selectedFeedCityId === null) ? AppPalette.brightOrange : themeStyles.border,
                    },
                  ]}
                >
                  <Pressable onPress={() => handleFeedCitySelect(city._id)} accessibilityRole="button" accessibilityState={{ selected: !stateId && (selectedFeedCityId === city._id || selectedFeedCityId === null) }} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Ionicons
                    name="location"
                    size={13}
                    color={AppPalette.brightOrange}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.selectedCityPillText,
                      { color: themeStyles.text },
                    ]}
                  >
                    {city.name}
                  </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleRemovePreferredCity(city._id)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${city.name} city preference`}
                    style={styles.selectedCityRemove}
                  >
                    <Ionicons
                      name="close-circle"
                      size={18}
                      color={AppPalette.brightOrange}
                    />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        <View
          style={[
            styles.categoryBar,
            {
              backgroundColor: themeStyles.card,
              borderBottomColor: themeStyles.border,
            },
          ]}
        >
          <ScrollView
            ref={categoryScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            directionalLockEnabled
            keyboardShouldPersistTaps="handled"
            onLayout={(event) => {
              categoryViewport.current = event.nativeEvent.layout.width;
              centerCategory(selectedCategoryRef.current);
            }}
            contentContainerStyle={styles.categoryBarContent}
          >
            {categoryTabs.map((category) => {
              const active = selectedCategory === category._id;
              const key = category._id || "__all__";
              const highlighted = category.isHighlighted === true;
              const highlightBg = validCategoryColor(
                category.backgroundColor,
                AppPalette.brightOrange,
              );
              const tabColor = highlighted
                ? validCategoryColor(category.textColor, "#FFFFFF")
                : active
                  ? AppPalette.brightOrange
                  : themeStyles.textSecondary;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => handleCategorySelect(category._id)}
                  onLayout={(event) => {
                    const { x, width } = event.nativeEvent.layout;
                    categoryLayouts.current[key] = { x, width };
                    if (selectedCategoryRef.current === category._id)
                      centerCategory(category._id);
                  }}
                  style={({ pressed }) => [
                    styles.categoryTab,
                    pressed && { opacity: 0.65 },
                  ]}
                >
                  <View
                    style={[
                      styles.categoryTabBody,
                      highlighted && { backgroundColor: highlightBg },
                    ]}
                  >
                    {highlighted && (
                      <Animated.View style={{ opacity: categoryPulse }}>
                        <Ionicons name="flash" size={14} color={tabColor} />
                      </Animated.View>
                    )}
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.categoryTabText,
                        {
                          color: tabColor,
                          fontWeight: active || highlighted ? "900" : "700",
                        },
                      ]}
                    >
                      {category.name}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.categoryUnderline,
                      {
                        backgroundColor: active
                          ? highlighted
                            ? highlightBg
                            : AppPalette.brightOrange
                          : "transparent",
                      },
                    ]}
                  />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {appliedFilters.length > 0 && (
          <View style={{ paddingHorizontal: 12, paddingVertical: 8, backgroundColor: themeStyles.card, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: themeStyles.border }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <Pressable onPress={() => setShowFilters(true)} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Ionicons name="options-outline" size={17} color={AppPalette.brightOrange} />
                <Text style={{ color: themeStyles.text, fontWeight: "800", fontSize: 12 }}>Filters applied ({appliedFilters.length})</Text>
              </Pressable>
              <Pressable onPress={() => {
                if (modalCategory) handleCategorySelect(null, false);
                if (modalLocation) handleFeedCitySelect(ALL_FEED_CITIES);
                setDateFilter({ mode: "all" });
                newsListRef.current?.scrollToOffset({ offset: 0, animated: false });
              }}>
                <Text style={{ color: AppPalette.brightOrange, fontWeight: "800", fontSize: 12 }}>Clear all</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {appliedFilters.map(filter => (
                <Pressable key={filter.key} onPress={filter.clear} accessibilityLabel={`Remove ${filter.label} filter`} style={{ flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "100%", borderRadius: 20, borderWidth: 1, borderColor: AppPalette.brightOrange, paddingHorizontal: 9, paddingVertical: 5 }}>
                  <Text style={{ color: themeStyles.text, fontSize: 12, flexShrink: 1 }}>{filter.label}</Text>
                  <Ionicons name="close-circle" size={16} color={AppPalette.brightOrange} />
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {!!openedNewsId && (
          <View
            style={[
              styles.notificationNewsBar,
              {
                backgroundColor: themeStyles.card,
                borderColor: themeStyles.border,
              },
            ]}
          >
            <View style={styles.notificationNewsBarTextWrap}>
              <Ionicons
                name="notifications"
                size={17}
                color={AppPalette.brightOrange}
              />
              <Text
                style={[
                  styles.notificationNewsBarText,
                  { color: themeStyles.text },
                ]}
                numberOfLines={1}
              >
                {openedNewsSource === "notification"
                  ? "News opened from notification"
                  : "News opened from shared link"}
              </Text>
            </View>
            <Pressable
              onPress={() => handleCategorySelect(null)}
              hitSlop={8}
              style={styles.showAllButton}
            >
              <Text style={styles.showAllButtonText}>Show all</Text>
            </Pressable>
          </View>
        )}

        <GestureDetector gesture={categorySwipeGesture}>
          <View style={styles.feedGestureArea}>
            {isLoadingNotificationNews ? (
              <Text
                style={[styles.stateText, { color: themeStyles.textSecondary }]}
              >
                Opening selected news...
              </Text>
            ) : notificationNewsError ? (
              <View style={styles.notificationErrorWrap}>
                <Text style={styles.errorText}>{notificationNewsError}</Text>
                <Pressable
                  style={styles.backToFeedButton}
                  onPress={() => handleCategorySelect(null)}
                >
                  <Text style={styles.backToFeedButtonText}>
                    Back to all news
                  </Text>
                </Pressable>
              </View>
            ) : (
              <FlatList
                keyboardShouldPersistTaps="always"
                disableScrollViewPanResponder
                ref={newsListRef}
                data={error ? [] : displayedFeedItems}
                renderItem={renderItem}
                keyExtractor={(item) =>
                  item.type === "news" ? `news-${item.data._id}` : item.key
                }
                contentContainerStyle={[styles.listContainer, { flexGrow: 1 }]}
                style={styles.newsList}
                scrollIndicatorInsets={{ bottom: 96 }}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled={true}
                directionalLockEnabled={true}
                onScroll={onFeedScroll}
                scrollEventThrottle={16}
                onTouchEnd={e => { if (!e.nativeEvent.touches.length) setActiveEmbedKey(null); }}
                onTouchCancel={() => setActiveEmbedKey(null)}
                removeClippedSubviews={false}
                initialNumToRender={5}
                maxToRenderPerBatch={6}
                windowSize={9}
                ListEmptyComponent={
                  <View>
                    <Text
                      style={[
                        styles.stateText,
                        {
                          color: error
                            ? AppPalette.danger
                            : themeStyles.textSecondary,
                        },
                      ]}
                    >
                      {error ||
                        (isLoading || isRefreshingAll || !preferencesLoaded
                          ? "Loading fresh stories..."
                          : "No news found for selected filters.")}
                    </Text>
                    {!!error && (
                      <Pressable
                        onPress={loadData}
                        style={{ alignSelf: "center", padding: 16 }}
                      >
                        <Text
                          style={{
                            color: AppPalette.brightOrange,
                            fontWeight: "800",
                          }}
                        >
                          Retry
                        </Text>
                      </Pressable>
                    )}
                  </View>
                }
                onViewableItemsChanged={onViewableItemsChanged}
                viewabilityConfig={viewabilityConfig}
                refreshControl={
                  <RefreshControl
                    enabled={!activeEmbedKey}
                    refreshing={isRefreshingAll || isLoading}
                    onRefresh={loadData}
                    tintColor={AppPalette.brightOrange}
                  />
                }
              />
            )}
          </View>
        </GestureDetector>

        <NewsFilterSheet
          visible={showFilters}
          cities={cities}
          categories={categories}
          preferredCityIds={selectedCityPreferences}
          cityId={selectedFeedCityId}
          stateId={stateId}
          categoryId={selectedCategory}
          dateFilter={dateFilter}
          onClose={() => setShowFilters(false)}
          onApply={(filters) => {
            // The sheet can deliberately combine All categories with a city or
            // state. Only the main All News tab resets geographic filters.
            handleCategorySelect(filters.categoryId, false);
            setFeedLocation({ cityId: filters.cityId, stateId: filters.stateId });
            setModalCategory(!!filters.categoryId && (modalCategory || filters.categoryId !== selectedCategory));
            setModalLocation(
              (!!filters.stateId || filters.cityId !== ALL_FEED_CITIES) &&
              (modalLocation || filters.stateId !== stateId || filters.cityId !== selectedFeedCityId),
            );
            setDateFilter(filters.dateFilter);
            setFetchVersion((v) => v + 1);
            if (openedNewsId) closeNotificationNews();
            viewedNewsIdsRef.current.clear();
            newsListRef.current?.scrollToOffset({ offset: 0, animated: false });
            setShowFilters(false);
          }}
        />
        <OnboardingSlider
          visible={showOnboarding}
          onDone={() => {
            setShowOnboarding(false);
            SecureStore.getItemAsync(CITY_PREFERENCE_SETUP_KEY).then((done) => {
              if (!done) {
                setShowCityModal(true);
              } else {
                hasCompletedAppGuide().then((guideDone) => {
                  if (!guideDone) setShowAppGuide(true);
                });
              }
            });
          }}
        />

        <CityPreferenceModal
          visible={showCityModal}
          cities={cities}
          selectedCityIds={selectedCityPreferences}
          required={false}
          onClose={async () => {
            await SecureStore.setItemAsync(CITY_PREFERENCE_SETUP_KEY, "true");
            setShowCityModal(false);
            const guideDone = await hasCompletedAppGuide();
            if (!guideDone) setShowAppGuide(true);
          }}
          onSave={async (cityIds) => {
            await SecureStore.setItemAsync(CITY_PREFERENCE_SETUP_KEY, "true");
            await saveCityPreferences(cityIds);
            setShowCityModal(false);
            const guideDone = await hasCompletedAppGuide();
            if (!guideDone) setShowAppGuide(true);
          }}
        />

        <AppGuideOverlay
          visible={showAppGuide}
          onFinish={() => setShowAppGuide(false)}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#FFF5F5" },
  container: { flex: 1, backgroundColor: "#FFF5F5" },
  hero: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 0,
    backgroundColor: "#FFF5F5",
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  notificationBadge: { position: 'absolute', top: 0, right: -3, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 3, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center' },
  notificationBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  headerActions: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
  },
  logoBox: {
    flex: 1,
    height: 56,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "flex-start",
  },

  logoPressed: {
    opacity: 0.65,
  },

  logoImageWrap: {
    flex: 1,
    height: "100%",
    width: "100%",
    alignItems: "flex-start",
    justifyContent: "center",
  },

  logo: {
    width: "100%",
    height: "100%",
  },

  logoTextWrap: {
    flex: 1,
    minWidth: 0,
    marginLeft: 10,
  },

  logoTitle: {
    color: "#111111",
    fontSize: 22,
    lineHeight: 27,
    fontWeight: "900",
    letterSpacing: -0.3,
  },

  logoSub: {
    marginTop: 1,
    color: AppPalette.slate,
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: "800",
  },
  headerIconButton: {
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    fontSize: 13,
    fontWeight: "800",
    color: AppPalette.brightOrange,
    marginBottom: 3,
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: AppPalette.ink,
    letterSpacing: -0.6,
  },
  selectedCitiesSection: {
    minHeight: 42,
    paddingTop: 3,
    paddingBottom: 5,
  },
  selectedCitiesContent: {
    paddingHorizontal: 16,
    alignItems: "center",
    gap: 8,
  },
  selectedCityPill: {
    maxWidth: 190,
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingLeft: 10,
    paddingRight: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  selectedCityPillText: {
    maxWidth: 125,
    fontSize: 12,
    fontWeight: "900",
  },
  selectedCityRemove: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  categoryBar: { borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 6 },
  categoryBarContent: { paddingHorizontal: 8, alignItems: "stretch" },
 categoryTab: {
  minHeight: 38,
  paddingBottom: 3,
  paddingTop: 1,
  justifyContent: 'center',
},

categoryTabBody: {
  minHeight: 34,
  paddingHorizontal: 12,
  flexDirection: 'row',
  gap: 4,
  alignItems: 'center',
  justifyContent: 'center',
},
  categoryTabText: { fontSize: 15, letterSpacing: 0.1 },
  categoryUnderline: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 0,
    height: 3,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  filterWrapper: { height: 42 },
  feedGestureArea: { flex: 1 },
  newsList: { flex: 1 },
  listContainer: { padding: 16, paddingTop: 6, paddingBottom: 120 },
  allNewsSection: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 12,
    marginBottom: 16,
    paddingHorizontal: 2,
  },
  allNewsLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#FECACA",
  },
  allNewsTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "900",
    letterSpacing: -0.2,
  },
  notificationNewsBar: {
    minHeight: 42,
    marginHorizontal: 16,
    marginTop: 4,
    marginBottom: 4,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  notificationNewsBarTextWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  notificationNewsBarText: { flex: 1, fontSize: 12, fontWeight: "800" },
  showAllButton: { paddingVertical: 8, paddingLeft: 8 },
  showAllButtonText: {
    color: AppPalette.brightOrange,
    fontSize: 12,
    fontWeight: "900",
  },
  notificationErrorWrap: { alignItems: "center", paddingHorizontal: 20 },
  backToFeedButton: {
    marginTop: 16,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
    backgroundColor: AppPalette.brightOrange,
  },
  backToFeedButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  stateText: {
    textAlign: "center",
    marginTop: 50,
    color: AppPalette.slate,
    fontWeight: "800",
  },
  errorText: {
    textAlign: "center",
    marginTop: 50,
    color: AppPalette.danger,
    fontWeight: "800",
  },
});
