import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  ScrollView,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Dimensions,
  Pressable,
  Alert,
  ActivityIndicator,
  Animated,
  Linking,
} from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState, useEffect, memo } from "react";
import { AppPalette, Colors } from "@/constants/theme";
import { MediaItem, NewsItem } from "@/api";
import { formatDate } from "@/utils";
import { useAppStore } from "@/store";
import RenderHTML from "react-native-render-html";
import { router } from "expo-router";
import FullScreenImageViewer from "@/components/FullScreenImageViewer";
import MediaDisplay from "@/components/MediaDisplay";
import { shareNewsDirect } from "@/utils/share";
import { getImageMedia, getMediaUrl } from "@/utils/media";
import { captureRef } from "react-native-view-shot";
let Share: any;
if (Platform.OS !== "web") {
  try {
    Share =
      require("react-native-share").default || require("react-native-share");
  } catch {
    // react-native-share is not available in Expo Go; use a development build.
    Share = null;
  }
}
import BrandedShareImage from "@/components/BrandedShareImage";
import { getShareImageCandidates } from "@/utils/newsImages";
import { useColorScheme } from "@/hooks/use-color-scheme";

const INITIAL_CARD_WIDTH = Dimensions.get("window").width - 32;
const DEFAULT_TITLE_FONT_SIZE = 20;
const DEFAULT_DESCRIPTION_FONT_SIZE = 14;

const NEWS_BASE_URL = "https://inminut.com/news";
const PLAY_STORE_LINK =
  "https://play.google.com/store/apps/details?id=com.inminut";

interface NewsCardProps {
  item: NewsItem;
  onOpen?: () => void;
  onMediaLayout?: (layout: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => void;
  onActionsLayout?: (layout: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => void;
}

const normalizeFontSize = (
  value: unknown,
  fallback: number,
  min: number,
  max: number,
) => {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
};

const normalizeHexColor = (value: unknown, fallback: string) => {
  if (typeof value !== "string") return fallback;
  const color = value.trim();
  return /^#([0-9A-F]{3}|[0-9A-F]{6}|[0-9A-F]{8})$/i.test(color)
    ? color
    : fallback;
};

const normalizeExternalUrl = (value: unknown) => {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

function NewsCard({
  item,
  onOpen: onOpenProp,
  onMediaLayout,
  onActionsLayout,
}: NewsCardProps) {
  const [failedAvatar, setFailedAvatar] = useState("");
  const avatarUri = getMediaUrl(item.reporter?.avatar);
  const onOpen =
    onOpenProp ||
    (() => router.push({ pathname: "/news/reader", params: { id: item._id } }));
  const toggleSavedNews = useAppStore((s) => s.toggleSavedNews);
  const toggleLikedNews = useAppStore((s) => s.toggleLikedNews);
  const trackNewsShare = useAppStore((s) => s.trackNewsShare);
  const settings = useAppStore((s) => s.settings);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const mediaRef = useRef<View>(null);
  const imageScrollRef = useRef<ScrollView>(null);
  const actionsRef = useRef<View>(null);

  const handleMediaLayout = () => {
    if (onMediaLayout) {
      setTimeout(() => {
        mediaRef.current?.measureInWindow((x, y, width, height) => {
          if (width > 0) {
            onMediaLayout({ x, y, width, height });
          }
        });
      }, 350);
    }
  };

  const handleActionsLayout = () => {
    if (onActionsLayout) {
      setTimeout(() => {
        actionsRef.current?.measureInWindow((x, y, width, height) => {
          if (width > 0) {
            onActionsLayout({ x, y, width, height });
          }
        });
      }, 350);
    }
  };
  const isSaved = useAppStore((s) => s.savedNews.includes(item._id));
  const isLiked = useAppStore((s) => s.likedNews.includes(item._id));
  const allCategories = useAppStore((s) => s.categories);

  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [loadedImages, setLoadedImages] = useState<string[]>([]);
  const [imageRetryKey, setImageRetryKey] = useState(0);

  const originalImages = getImageMedia(item.media || []);

  const images = originalImages.filter(
    (image) => !failedImages.includes(getMediaUrl(image.url)),
  );

  const allImagesFailed = originalImages.length > 0 && images.length === 0;
  const nonImageMedia = (item.media || []).filter(
    (m) => !!m.url && m.type !== "image",
  );
  const shareCandidates = getShareImageCandidates(item.media, settings);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [whatsappSharing, setWhatsappSharing] = useState(false);
  const [shareImageUri, setShareImageUri] = useState<string | null>(null);
  const [captureFallbacks, setCaptureFallbacks] = useState<string[]>([]);
  const brandedShareRef = useRef<View>(null);
  const shareCaptureReadyRef = useRef(false);
  const shareCaptureResolverRef = useRef<(() => void) | null>(null);
  const [imageRatios, setImageRatios] = useState<Record<string, number>>({});
  const [cardWidth, setCardWidth] = useState(INITIAL_CARD_WIDTH);
  const [mediaWidth, setMediaWidth] = useState(
    Math.max(1, INITIAL_CARD_WIDTH - 2),
  );
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [renderedLines, setRenderedLines] = useState<any[]>([]);
  const blinkAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    setRenderedLines([]);
    setDescriptionExpanded(false);
    setActiveImageIndex(0);
    setImageRatios({});
    setFailedImages([]);
    setLoadedImages([]);
    setImageRetryKey(0);
    setPreviewVisible(false);
    setPreviewIndex(0);

    imageScrollRef.current?.scrollTo({
      x: 0,
      animated: false,
    });
  }, [item._id]);

  useEffect(() => {
    if (item.isBreaking && item.isBreakingBlink) {
      const animation = Animated.loop(
        Animated.sequence([
          Animated.timing(blinkAnim, {
            toValue: 0.3,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(blinkAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ]),
      );
      animation.start();
      return () => animation.stop();
    } else {
      blinkAnim.setValue(1);
    }
  }, [item.isBreaking, item.isBreakingBlink]);

  const handleTextLayout = (e: any) => {
    if (renderedLines.length === 0) {
      setRenderedLines(e.nativeEvent.lines);
    }
  };

  const stripHtml = (html?: string) => {
    return (html || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&nbsp;|&#160;|&#xA0;|\u00A0/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  };
  const plainDescription = stripHtml(item.description || "");
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";

  const shouldShowDescriptionMore = renderedLines.length > 5;
  const titleColor = isDark
    ? "#FFFFFF"
    : normalizeHexColor(item.titleColor, AppPalette.navyBlue);
  const titleFontSize = normalizeFontSize(
    item.titleFontSize,
    DEFAULT_TITLE_FONT_SIZE,
    14,
    34,
  );
  const descriptionFontSize = normalizeFontSize(
    item.descriptionFontSize,
    DEFAULT_DESCRIPTION_FONT_SIZE,
    12,
    28,
  );
  const breakingLabel = item.breakingText?.trim() || "Breaking";
  const hasOnlyMedia = !item.title?.trim() && !plainDescription.trim();
  const hashtags = item.hashtags || [];
  const titleLink = normalizeExternalUrl(item.titleLink || item.title_link);

  const handleOpenTitleLink = async () => {
    if (!titleLink) return;

    try {
      const supported = await Linking.canOpenURL(titleLink);
      if (!supported) {
        Alert.alert(
          "Unable to open link",
          "This news title link is not supported on this device.",
        );
        return;
      }
      await Linking.openURL(titleLink);
    } catch (error) {
      console.error("Open title link failed:", error);
      Alert.alert("Unable to open link", "Please try again later.");
    }
  };

  const displayText = (() => {
    if (descriptionExpanded || renderedLines.length <= 5) {
      return plainDescription;
    }
    const lineTexts = renderedLines.slice(0, 4).map((l) => l.text);
    const fifthLineText = renderedLines[4].text;
    const truncatedFifth = fifthLineText.substring(
      0,
      Math.max(0, fifthLineText.length - 22),
    );
    return lineTexts.join("") + truncatedFifth;
  })();

  const collapsedDescriptionSegments = (() => {
    const html = item.description || "";
    const linkMatches = [...html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)];
    if (!linkMatches.length) {
      return [{ text: displayText, isLink: false, href: undefined }];
    }

    const visibleText = displayText.replace(/\s+/g, " ").trim();
    const segments: Array<{ text: string; isLink: boolean; href?: string }> =
      [];
    let cursor = 0;

    for (const match of linkMatches) {
      const linkText = stripHtml(match[1]).replace(/\s+/g, " ").trim();
      if (!linkText) continue;

      const index = visibleText.indexOf(linkText, cursor);
      if (index === -1) continue;

      const before = visibleText.slice(cursor, index);
      if (before) segments.push({ text: before, isLink: false });

      const href = match[0].match(
        /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i,
      );
      segments.push({
        text: linkText,
        isLink: true,
        href: href?.[1] || href?.[2] || href?.[3],
      });
      cursor = index + linkText.length;
    }

    const trailing = visibleText.slice(cursor).trim();
    if (trailing) segments.push({ text: trailing, isLink: false });

    return segments.length > 0
      ? segments
      : [{ text: visibleText, isLink: false, href: undefined }];
  })();

  const getImageHeight = (media?: MediaItem) => {
    const url = media?.url || "";
    const ratio = imageRatios[url];

    // Stable initial height while the remote image dimensions are loading.
    if (!ratio || !Number.isFinite(ratio) || ratio <= 0) {
      return Math.round(mediaWidth * 0.9);
    }

    const naturalHeight = mediaWidth / ratio;

    // Always preserve the complete image. Landscape images stay readable,
    // while portrait images can grow taller without being clipped.
    const minHeight = 210;
    const maxHeight = Math.round(mediaWidth * 2.15);

    return Math.round(Math.min(maxHeight, Math.max(minHeight, naturalHeight)));
  };

  const activeImageHeight =
    images.length > 0
      ? getImageHeight(images[Math.min(activeImageIndex, images.length - 1)])
      : 0;
  const handleImageError = (media: MediaItem, error: unknown) => {
    const imageUrl = getMediaUrl(media.url);

    if (__DEV__) {
      console.warn("News image failed:", {
        newsId: item._id,
        imageUrl,
        error,
      });
    }

    setFailedImages((prev) =>
      prev.includes(imageUrl) ? prev : [...prev, imageUrl],
    );

    setLoadedImages((prev) => prev.filter((url) => url !== imageUrl));

    setActiveImageIndex(0);
    setPreviewVisible(false);
    setPreviewIndex(0);
  };

  const retryNewsImages = () => {
    setFailedImages([]);
    setLoadedImages([]);
    setActiveImageIndex(0);
    setImageRetryKey((prev) => prev + 1);
  };

  const handleImageLoad = (media: MediaItem, event: any) => {
    const width =
      event?.source?.width ||
      event?.nativeEvent?.source?.width ||
      event?.nativeEvent?.width;
    const height =
      event?.source?.height ||
      event?.nativeEvent?.source?.height ||
      event?.nativeEvent?.height;
    if (!media.url || !width || !height) return;

    const ratio = Number(width) / Number(height);
    if (!Number.isFinite(ratio) || ratio <= 0) return;

    setImageRatios((prev) => {
      if (Math.abs((prev[media.url] || 0) - ratio) < 0.01) return prev;
      return { ...prev, [media.url]: ratio };
    });
  };

  const waitForShareCaptureReady = async (timeoutMs = 10000) => {
    shareCaptureReadyRef.current = false;

    await new Promise<void>((resolve, reject) => {
      let settled = false;

      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        shareCaptureResolverRef.current = null;
        resolve();
      };

      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        shareCaptureResolverRef.current = null;
        reject(new Error("Share image took too long to load."));
      }, timeoutMs);

      shareCaptureResolverRef.current = finish;
    });

    // Wait for the completed layout to be committed before view-shot runs.
    await new Promise<void>((resolve) => setTimeout(resolve, 120));
  };

  const handleShareCaptureReady = () => {
    shareCaptureReadyRef.current = true;
    shareCaptureResolverRef.current?.();
  };

  const shareFirstImageAsBrandedPng = async () => {
    if (Platform.OS === "web") {
      Alert.alert("Share", "Image sharing is not supported on web preview.");
      return false;
    }
    const firstImageUrl = shareCandidates[0];
    setCaptureFallbacks(shareCandidates.slice(1));
    const ready = waitForShareCaptureReady();
    setShareImageUri(firstImageUrl);
    await ready;

    if (!brandedShareRef.current) {
      throw new Error("Branded share image is not ready.");
    }

    const capturedUri = await captureRef(brandedShareRef, {
      format: "jpg",
      quality: 0.95,
      result: "tmpfile",
      width: 1080,
    });

    const imageUrl = capturedUri.startsWith("file://")
      ? capturedUri
      : `file://${capturedUri}`;

    if (!Share) {
      Alert.alert(
        "Share",
        "Sharing is not available in Expo Go. Please use a development build.",
      );
      return false;
    }
    const result = await Share.open({
      url: imageUrl,
      type: "image/jpeg",
      message: buildShareMessage(),
      title: item.title || "Share INMinut news",
      failOnCancel: false,
    });
    return result?.success !== false;
  };

  const buildShareMessage = () => {
    const newsLink = `${NEWS_BASE_URL}/${item._id}`;
    const lines: string[] = [];
    lines.push(`View Post : ${newsLink}`);
    lines.push(``);
    lines.push(`Download App : ${PLAY_STORE_LINK}`);
    return lines.join("\n");
  };

  const buildWhatsAppMessage = () => buildShareMessage();

  const handleWhatsAppShare = async () => {
    if (Platform.OS === "web") {
      Alert.alert("Share", "WhatsApp sharing is not supported on web preview.");
      return;
    }
    if (sharing || whatsappSharing) return;

    try {
      setWhatsappSharing(true);

      const firstImageUrl = shareCandidates[0];
      setCaptureFallbacks(shareCandidates.slice(1));
      const ready = waitForShareCaptureReady();
      setShareImageUri(firstImageUrl);
      await ready;

      if (!brandedShareRef.current) {
        throw new Error("Branded share image is not ready.");
      }

      const capturedUri = await captureRef(brandedShareRef, {
        format: "jpg",
        quality: 0.95,
        result: "tmpfile",
        width: 1080,
      });

      const imageUrl = capturedUri.startsWith("file://")
        ? capturedUri
        : `file://${capturedUri}`;

      const message = buildWhatsAppMessage();

      if (!Share) {
        Alert.alert(
          "Share",
          "WhatsApp sharing is not available in Expo Go. Please use a development build.",
        );
        return;
      }
      const result = await Share.shareSingle({
        social: Share.Social.WHATSAPP,
        url: imageUrl,
        type: "image/jpeg",
        message: message || item.title || "Shared from INMinut",
        failOnCancel: false,
      });

      if (result?.success !== false) await trackNewsShare(item._id);
    } catch (error: any) {
      console.error("WhatsApp image share failed:", error);

      const errorText = String(error?.message || error || "").toLowerCase();
      const isCancelled =
        errorText.includes("cancel") || errorText.includes("dismiss");

      if (!isCancelled) {
        const whatsappUnavailable =
          errorText.includes("not installed") ||
          errorText.includes("package") ||
          errorText.includes("whatsapp");

        Alert.alert(
          whatsappUnavailable ? "WhatsApp unavailable" : "Share failed",
          whatsappUnavailable
            ? "Please install WhatsApp and try again."
            : "Unable to share this branded image to WhatsApp. Please try again.",
        );
      }
    } finally {
      setShareImageUri(null);
      setWhatsappSharing(false);
    }
  };

  const handleShare = async () => {
    if (sharing || whatsappSharing) return;

    try {
      setSharing(true);
      const hasPdf = (item.media || []).some(
        (media) => media.type === "pdf" && !!media.url,
      );
      const hasVideo = (item.media || []).some(
        (media) => media.type === "video" && !!media.url,
      );
      const shared =
        !hasPdf && !hasVideo
          ? await shareFirstImageAsBrandedPng()
          : await shareNewsDirect({
              title: item.title,
              description: item.description,
              content: item.content,
              media: item.media || [],
              hashtags: item.hashtags || [],
              cities: item.cities || [],
              publishedDate: item.publishedDate,
              link: `${NEWS_BASE_URL}/${item._id}`,
            });

      if (shared !== false) {
        await trackNewsShare(item._id);
      }
    } catch (error) {
      console.error("Share news failed:", error);
      Alert.alert(
        "Share failed",
        "Unable to share this news right now. Please try again.",
      );
    } finally {
      setShareImageUri(null);
      setSharing(false);
    }
  };

  const handleImageScroll = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    const width = event.nativeEvent.layoutMeasurement.width;
    const index = Math.round(
      event.nativeEvent.contentOffset.x / Math.max(width, 1),
    );
    setActiveImageIndex(index);
  };

  const openImagePreview = (index: number) => {
    setPreviewIndex(index);
    setPreviewVisible(true);
  };
  const rawCategories = item.categories?.length
    ? item.categories
    : item.category
      ? [item.category]
      : [];

  const displayCategories = rawCategories
    .map((category) => {
      if (!category) return null;

      const categoryId = typeof category === "string" ? category : category._id;

      const storeCategory = allCategories.find((cat) => cat._id === categoryId);

      const resolvedCategory =
        typeof category === "string"
          ? storeCategory
          : {
              ...storeCategory,
              ...category,
              name: category.name?.trim() || storeCategory?.name,
            };

      if (!resolvedCategory?.name?.trim()) {
        return null;
      }

      return resolvedCategory;
    })
    .filter(
      (category): category is NonNullable<typeof category> => category !== null,
    );
  return (
    <Pressable
      onPress={onOpen}
      accessible={false}
      onLayout={(event) => {
        const nextWidth = Math.round(event.nativeEvent.layout.width);
        if (nextWidth > 0 && Math.abs(nextWidth - cardWidth) > 1) {
          setCardWidth(nextWidth);
        }
      }}
      style={[
        styles.container,
        isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
      ]}
    >
      {images.length > 0 ? (
        <View
          ref={mediaRef}
          onLayout={(event) => {
            const nextWidth = Math.round(event.nativeEvent.layout.width);
            if (nextWidth > 0 && Math.abs(nextWidth - mediaWidth) > 1) {
              setMediaWidth(nextWidth);
            }
            handleMediaLayout();
          }}
          style={[
            styles.imageWrap,
            {
              height: activeImageHeight,
              backgroundColor: isDark ? "#1E293B" : "#F1F5F9",
            },
          ]}
        >
          <ScrollView
            key={JSON.stringify([
              item._id,
              imageRetryKey,
              images.map((image) => image.url),
            ])}
            ref={imageScrollRef}
            horizontal
            bounces={false}
            overScrollMode="never"
            nestedScrollEnabled
            directionalLockEnabled
            decelerationRate="fast"
            snapToOffsets={images.map((_, index) => index * mediaWidth)}
            snapToAlignment="start"
            disableIntervalMomentum
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={handleImageScroll}
            onScrollEndDrag={handleImageScroll}
            scrollEventThrottle={16}
            style={{
              width: mediaWidth,
              height: activeImageHeight,
              overflow: "hidden",
            }}
            contentContainerStyle={{
              width: mediaWidth * images.length,
              height: activeImageHeight,
            }}
          >
            {images.map((media: MediaItem, index) => (
              <TouchableOpacity
                key={`${media.url}-${index}`}
                activeOpacity={0.92}
                onPress={() => openImagePreview(index)}
                style={[
                  styles.imageSlide,
                  {
                    width: mediaWidth,
                    minWidth: mediaWidth,
                    maxWidth: mediaWidth,
                    height: activeImageHeight,
                    backgroundColor: isDark ? "#1E293B" : "#F1F5F9",
                  },
                ]}
              >
                <Image
                  source={{ uri: getMediaUrl(media.url) }}
                  style={[
                    styles.image,
                    {
                      width: mediaWidth,
                      height: activeImageHeight,
                    },
                  ]}
                  contentFit="cover"
                  contentPosition="center"
                  transition={0}
                  cachePolicy="memory-disk"
                  priority={index === activeImageIndex ? "high" : "normal"}
                  onLoad={(event) => {
                    handleImageLoad(media, event);
                    const url = getMediaUrl(media.url);

                    setLoadedImages((prev) =>
                      prev.includes(url) ? prev : [...prev, url],
                    );
                  }}
                  onError={(event) => {
                    handleImageError(media, event.error);
                  }}
                />

                {!loadedImages.includes(getMediaUrl(media.url)) && (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.imageLoadingOverlay,
                      {
                        backgroundColor: "transparent",
                      },
                    ]}
                  >
                    <ActivityIndicator
                      size="small"
                      color={AppPalette.brightOrange}
                    />
                  </View>
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>

          {item.isBreaking && (
            <Animated.View
              style={[
                styles.breakingBadge,
                {
                  backgroundColor: item.breakingBgColor || "#EF4444",
                  opacity: blinkAnim,
                },
              ]}
            >
              <Ionicons
                name="flash"
                size={13}
                color={item.breakingTextColor || "#FFFFFF"}
              />
              <Text
                style={[
                  styles.breakingText,
                  { color: item.breakingTextColor || "#FFFFFF" },
                ]}
              >
                {breakingLabel}
              </Text>
            </Animated.View>
          )}

          {images.length > 1 && (
            <View style={styles.imageDots}>
              {images.map((_, index) => (
                <Pressable
                  key={index}
                  onPress={() => {
                    setActiveImageIndex(index);
                    imageScrollRef.current?.scrollTo({
                      x: index * mediaWidth,
                      animated: true,
                    });
                  }}
                  style={[
                    styles.imageDot,
                    index === activeImageIndex && styles.imageDotActive,
                  ]}
                />
              ))}
            </View>
          )}
        </View>
      ) : null}

      {allImagesFailed && (
        <TouchableOpacity
          onPress={retryNewsImages}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Retry loading news images"
          style={[
            styles.imageRetryBar,
            {
              backgroundColor: "transparent",
              borderBottomColor: isDark ? "#334155" : "#E2E8F0",
            },
          ]}
        >
          <Ionicons
            name="image-outline"
            size={16}
            color={isDark ? "#94A3B8" : "#64748B"}
          />

          <Text
            style={[
              styles.imageRetryText,
              {
                color: isDark ? "#94A3B8" : "#64748B",
              },
            ]}
          >
            Image unavailable
          </Text>

          <View style={styles.imageRetryAction}>
            <Ionicons
              name="refresh-outline"
              size={15}
              color={AppPalette.brightOrange}
            />

            <Text
              style={{
                fontSize: 12,
                fontWeight: "700",
                color: AppPalette.brightOrange,
              }}
            >
              Retry
            </Text>
          </View>
        </TouchableOpacity>
      )}
      <View style={styles.content}>
        <Pressable
          onPress={onOpen}
          disabled={!onOpen}
          style={styles.metaHeader}
        >
          <View style={styles.categoryCityWrap}>
            {displayCategories.map((cat, idx) => (
              <View
                key={cat._id || `cat-${idx}`}
                style={[
                  styles.categoryBadge,
                  {
                    backgroundColor: cat.backgroundColor || Colors.brightOrange,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.categoryText,
                    {
                      color: cat.textColor || Colors.white,
                    },
                  ]}
                >
                  {cat.name}
                </Text>
              </View>
            ))}

            {displayCategories.length === 0 && (
              <View
                style={[
                  styles.categoryBadge,
                  {
                    backgroundColor: Colors.brightOrange,
                  },
                ]}
              >
                <Text style={[styles.categoryText, { color: Colors.white }]}>
                  News
                </Text>
              </View>
            )}

            {!!item.cities?.length && (
              <View style={styles.cityChipsWrap}>
                {(item.cities || []).map((city) => (
                  <View
                    key={city._id || city.name}
                    style={[
                      styles.cityChip,
                      isDark && {
                        backgroundColor: "#111111",
                        borderColor: "#334155",
                      },
                    ]}
                  >
                    <Ionicons
                      name="location-outline"
                      size={11}
                      color={AppPalette.brightOrange}
                    />
                    <Text
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      maxFontSizeMultiplier={1.3}
                      style={[
                        styles.cityChipText,
                        isDark && { color: "#CBD5E1" },
                      ]}
                    >
                      {city.name}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {!!item.publishedDate && (
            <View style={styles.dateRow}>
              <Ionicons
                name="calendar-outline"
                size={13}
                color={isDark ? "#94A3B8" : AppPalette.muted}
              />
              <Text style={[styles.date, isDark && { color: "#94A3B8" }]}>
                {formatDate(item.publishedDate)}
              </Text>
            </View>
          )}
        </Pressable>

        {item.isBreaking && images.length === 0 && (
          <Pressable onPress={onOpen} disabled={!onOpen}>
            <Animated.View
              style={[
                styles.inlineBreakingBadge,
                {
                  backgroundColor: item.breakingBgColor || "#EF4444",
                  opacity: blinkAnim,
                },
              ]}
            >
              <Ionicons
                name="flash"
                size={13}
                color={item.breakingTextColor || "#FFFFFF"}
              />
              <Text
                style={[
                  styles.breakingText,
                  { color: item.breakingTextColor || "#FFFFFF" },
                ]}
              >
                {breakingLabel}
              </Text>
            </Animated.View>
          </Pressable>
        )}

        {!!item.title && (
          <View style={styles.titleRow}>
            <Pressable
              onPress={onOpen}
              disabled={!onOpen && !titleLink}
              style={styles.titleTextButton}
              accessibilityRole={onOpen || titleLink ? "button" : undefined}
            >
              <Text
                style={[
                  styles.title,
                  {
                    color: titleColor,
                    fontSize: titleFontSize,
                    lineHeight: Math.round(titleFontSize * 1.28),
                    marginBottom: 0,
                  },
                ]}
              >
                {item.title}
              </Text>
            </Pressable>
            {!!titleLink && (
              <TouchableOpacity
                onPress={handleOpenTitleLink}
                style={styles.titleLinkIconButton}
                accessibilityRole="link"
                accessibilityLabel="Open original news link"
                hitSlop={6}
              >
                <Ionicons
                  name="link"
                  size={Math.round(titleFontSize * 0.88)}
                  color={titleColor}
                />
              </TouchableOpacity>
            )}
          </View>
        )}
        {!!item.description && (
          <View style={styles.descriptionWrap}>
            {descriptionExpanded ? (
              <>
                <RenderHTML
                  contentWidth={Math.max(1, cardWidth - 32)}
                  source={{ html: item.description }}
                  tagsStyles={{
                    body: {
                      color: isDark ? "#FFFFFF" : AppPalette.slate,
                      fontSize: descriptionFontSize,
                      lineHeight: Math.round(descriptionFontSize * 1.45),
                      fontWeight: "600",
                    },
                    p: {
                      color: isDark ? "#FFFFFF" : AppPalette.slate,
                      fontSize: descriptionFontSize,
                      lineHeight: Math.round(descriptionFontSize * 1.45),
                      fontWeight: "600",
                      marginTop: 0,
                      marginBottom: 4,
                    },
                    a: {
                      color: AppPalette.brightOrange,
                      textDecorationLine: "underline",
                      textDecorationColor: AppPalette.brightOrange,
                      fontWeight: "700",
                    },
                  }}
                />
                <TouchableOpacity
                  onPress={() => setDescriptionExpanded(false)}
                  style={styles.descriptionMoreButton}
                  activeOpacity={0.8}
                >
                  <Text style={styles.descriptionMoreText}>Read less</Text>
                  <Ionicons
                    name="chevron-up"
                    size={15}
                    color={AppPalette.brightOrange}
                  />
                </TouchableOpacity>
              </>
            ) : (
              <View>
                <Text
                  style={[
                    styles.description,
                    {
                      fontSize: descriptionFontSize,
                      lineHeight: Math.round(descriptionFontSize * 1.45),
                    },
                    isDark && { color: "#FFFFFF" },
                  ]}
                  onTextLayout={handleTextLayout}
                >
                  {collapsedDescriptionSegments.map((segment, index) => (
                    <Text
                      key={`${segment.text}-${index}`}
                      onPress={() => {
                        if (segment.isLink && segment.href) {
                          const url = normalizeExternalUrl(segment.href);
                          if (url)
                            void Linking.openURL(url).catch(() =>
                              Alert.alert("Unable to open link"),
                            );
                        } else if (onOpen) onOpen();
                        else if (renderedLines.length > 5)
                          setDescriptionExpanded(true);
                      }}
                      style={
                        segment.isLink
                          ? [
                              styles.descriptionInlineLink,
                              isDark && { color: AppPalette.brightOrange },
                            ]
                          : undefined
                      }
                    >
                      {segment.text}
                    </Text>
                  ))}
                  {renderedLines.length > 5 && (
                    <Text
                      style={styles.inlineReadMore}
                      onPress={() =>
                        onOpen ? onOpen() : setDescriptionExpanded(true)
                      }
                    >
                      {" "}
                      ... Read more
                    </Text>
                  )}
                </Text>
              </View>
            )}
          </View>
        )}

        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel="Open reader mode"
          style={{
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "flex-end",
            gap: 7,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 10,
            backgroundColor: isDark ? "#35251D" : "#FFF7ED",
            marginVertical: 8,
          }}
        >
          <Ionicons
            name="book-outline"
            size={17}
            color={AppPalette.brightOrange}
          />
          <Text style={styles.descriptionMoreText}>Reader Mode</Text>
          <Ionicons
            name="chevron-forward"
            size={15}
            color={AppPalette.brightOrange}
          />
        </Pressable>

        {!!nonImageMedia.length && (
          <View style={styles.inlineMediaWrap}>
            <MediaDisplay media={nonImageMedia} />
          </View>
        )}

        {hashtags.length > 0 && (
          <View style={styles.hashtagsContainer}>
            {hashtags
              .slice(0, descriptionExpanded ? hashtags.length : 3)
              .map((tag, index) => (
                <Text
                  key={index}
                  style={styles.hashtag}
                  onPress={() => {
                    setSearchQuery(tag);
                    router.push("/(tabs)/explore");
                  }}
                >
                  #{tag}
                </Text>
              ))}
          </View>
        )}

        <View style={styles.footer}>
          {!item.hideReporter &&
            !!(
              item.reporter?.name?.trim() ||
              (avatarUri && failedAvatar !== avatarUri)
            ) && (
              <Pressable
                onPress={onOpen}
                disabled={!onOpen}
                style={styles.reporterContainer}
              >
                {!!avatarUri && failedAvatar !== avatarUri && (
                  <Image
                    source={{ uri: avatarUri }}
                    onError={() => setFailedAvatar(avatarUri)}
                    style={styles.reporterAvatar}
                    contentFit="cover"
                  />
                )}
                {!!item.reporter?.name?.trim() && (
                  <Text
                    style={[
                      styles.reporterName,
                      isDark && { color: "#F8FAFC" },
                    ]}
                    numberOfLines={1}
                  >
                    {item.reporter.name}
                  </Text>
                )}
              </Pressable>
            )}

          <View
            ref={actionsRef}
            onLayout={handleActionsLayout}
            style={styles.actionsContainer}
          >
            <TouchableOpacity
              onPress={() => toggleLikedNews(item._id)}
              style={[
                styles.actionButton,
                isDark && {
                  backgroundColor: "#334155",
                  borderColor: "#475569",
                },
              ]}
              activeOpacity={0.8}
            >
              <Ionicons
                name={isLiked ? "heart" : "heart-outline"}
                size={19}
                color={
                  isLiked ? "#EF4444" : isDark ? "#F8FAFC" : AppPalette.ink
                }
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => toggleSavedNews(item._id)}
              style={[
                styles.actionButton,
                isDark && {
                  backgroundColor: "#334155",
                  borderColor: "#475569",
                },
              ]}
              activeOpacity={0.8}
            >
              <Ionicons
                name={isSaved ? "bookmark" : "bookmark-outline"}
                size={19}
                color={
                  isSaved
                    ? Colors.brightOrange
                    : isDark
                      ? "#F8FAFC"
                      : AppPalette.ink
                }
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleWhatsAppShare}
              style={[styles.actionButton, styles.whatsappButton]}
              activeOpacity={0.8}
              disabled={sharing || whatsappSharing}
              accessibilityRole="button"
              accessibilityLabel="Share on WhatsApp"
            >
              {whatsappSharing ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="logo-whatsapp" size={21} color="#FFFFFF" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleShare}
              style={[
                styles.actionButton,
                isDark && {
                  backgroundColor: "#334155",
                  borderColor: "#475569",
                },
              ]}
              activeOpacity={0.8}
              disabled={sharing || whatsappSharing}
              accessibilityRole="button"
              accessibilityLabel="Share news"
            >
              {sharing ? (
                <ActivityIndicator
                  size="small"
                  color={isDark ? "#F8FAFC" : AppPalette.ink}
                />
              ) : (
                <Ionicons
                  name="share-social-outline"
                  size={19}
                  color={isDark ? "#F8FAFC" : AppPalette.ink}
                />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {shareImageUri && (
        <View pointerEvents="none" style={styles.hiddenShareCapture}>
          <View
            ref={brandedShareRef}
            collapsable={false}
            style={{ alignSelf: "flex-start" }}
          >
            <BrandedShareImage
              imageUri={shareImageUri}
              fallbackImageUris={captureFallbacks}
              title={item.title}
              description={plainDescription}
              titleColor={item.titleColor || "#111111"}
              titleFontSize={titleFontSize}
              descriptionFontSize={descriptionFontSize}
              publishedDate={item.publishedDate}
              reporterName={item.hideReporter ? undefined : item.reporter?.name}
              isBreaking={item.isBreaking}
              breakingText={item.breakingText}
              breakingTextColor={
                item.breakingTextColor &&
                item.breakingTextColor.toLowerCase() !== "#ffffff" &&
                item.breakingTextColor.toLowerCase() !== "#fff"
                  ? item.breakingTextColor
                  : "#EF4444"
              }
              logoUrl={
                settings?.appLogo ? getMediaUrl(settings.appLogo) : undefined
              }
              onReady={handleShareCaptureReady}
            />
          </View>
        </View>
      )}

      <FullScreenImageViewer
        visible={previewVisible}
        media={images}
        initialIndex={previewIndex}
        onClose={() => setPreviewVisible(false)}
      />
    </Pressable>
  );
}

export default memo(NewsCard);

const styles = StyleSheet.create({
  container: {
    marginBottom: 10,
    borderRadius: 24,
    overflow: "hidden",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: AppPalette.border,
    ...Platform.select({
      ios: {
        shadowColor: AppPalette.deepBlue,
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.12,
        shadowRadius: 22,
      },
      android: { elevation: 4 },
      web: { boxShadow: "0 12px 28px rgba(14,165,233,0.14)" },
    }),
  },
  imageWrap: {
    position: "relative",
    width: "100%",
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    alignSelf: "stretch",
  },
  imageSlide: {
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  image: {
    backgroundColor: "transparent",
  },
  imageDots: {
    position: "absolute",
    bottom: 14,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  imageDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.7)",
  },
  imageDotActive: { width: 20, backgroundColor: AppPalette.brightOrange },
  emptyImage: {
    height: 150,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: AppPalette.blueSurface,
  },
  breakingBadge: {
    position: "absolute",
    top: 0,
    left: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderTopLeftRadius: 23,
    borderBottomRightRadius: 18,
    backgroundColor: "#EF4444",
  },
  breakingText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  inlineBreakingBadge: {
    alignSelf: "flex-start",
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderTopLeftRadius: 16,
    borderBottomRightRadius: 16,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 6,
    backgroundColor: "#EF4444",
  },
  mediaBadge: {
    position: "absolute",
    right: 12,
    bottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(15,61,142,0.82)",
  },
  mediaBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  content: { padding: 16 },
  metaHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    gap: 8,
  },

  imageLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },

  imageRetryBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },

  imageRetryText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },

  imageRetryAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  categoryCityWrap: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "auto",
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },

  categoryBadge: {
    flexShrink: 0,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },

  categoryText: {
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  cityChipsWrap: {
    flexGrow: 0,
    flexShrink: 0,
    maxWidth: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 5,
  },

  cityChip: {
    flexShrink: 0,
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: AppPalette.blueSurface,
    borderWidth: 1,
    borderColor: "#DBEAFE",
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },

  cityChipText: {
    flexShrink: 1,
    color: AppPalette.deepBlue,
    fontSize: 10,
    fontWeight: "800",
  },

  dateRow: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginLeft: "auto",
  },

  date: {
    fontSize: 11,
    color: AppPalette.muted,
    fontWeight: "700",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 8,
  },
  titleTextButton: { flex: 1, minWidth: 0 },
  titleLinkIconButton: {
    flexShrink: 0,
    marginLeft: 5,
    paddingTop: 3,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: "HindVadodara_700Bold",
    fontSize: 20,
    lineHeight: 26,
    color: AppPalette.ink,
    marginBottom: 8,
  },
  clickableTitle: {},
  titleLinkIcon: { color: AppPalette.brightOrange, fontWeight: "900" },
  description: {
    fontFamily: "HindVadodara_600SemiBold",
    fontSize: 14,
    lineHeight: 21,
    color: AppPalette.slate,
  },
  descriptionInlineLink: {
    color: AppPalette.brightOrange,
    textDecorationLine: "underline",
    textDecorationColor: AppPalette.brightOrange,
    fontWeight: "700",
  },
  descriptionWrap: {
    marginBottom: 12,
  },

  descriptionMoreButton: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 6,
  },

  descriptionMoreText: {
    color: AppPalette.brightOrange,
    fontSize: 13,
    fontWeight: "900",
  },
  inlineReadMore: {
    color: AppPalette.brightOrange,
    fontWeight: "900",
  },
  articleBox: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: AppPalette.border,
    borderRadius: 18,
    padding: 12,
    marginBottom: 12,
  },
  articleContent: {
    fontFamily: "HindVadodara_500Medium",
    color: AppPalette.ink,
    fontSize: 14,
    lineHeight: 22,
  },
  readMoreButton: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 8,
  },
  readMoreText: {
    color: AppPalette.brightOrange,
    fontSize: 13,
    fontWeight: "900",
  },
  inlineMediaWrap: { marginTop: 2, marginBottom: 12 },
  cityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: AppPalette.blueSurface,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 10,
  },
  cityText: {
    flex: 1,
    color: AppPalette.deepBlue,
    fontWeight: "800",
    fontSize: 12,
  },
  hashtagsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 14,
  },
  hashtag: {
    fontSize: 12,
    fontWeight: "800",
    color: AppPalette.deepBlue,
    backgroundColor: AppPalette.blueSurface,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  reporterContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingRight: 10,
  },
  reporterAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  reporterAvatarFallback: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: AppPalette.brightOrange,
    alignItems: "center",
    justifyContent: "center",
  },
  reporterName: {
    flex: 1,
    fontSize: 13,
    fontWeight: "800",
    color: AppPalette.ink,
  },
  actionsContainer: { flexDirection: "row", gap: 8, marginLeft: "auto" },
  actionButton: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: AppPalette.border,
  },
  whatsappButton: { backgroundColor: "#25D366", borderColor: "#25D366" },
  hiddenShareCapture: {
    position: "absolute",
    left: -12000,
    top: 0,
    width: 1080,
    opacity: 1,
    zIndex: -1,
  },
});
