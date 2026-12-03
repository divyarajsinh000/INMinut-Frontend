import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";

interface Props {
  imageUri: string;
  imageHeight?: number;
  fallbackImageUris?: string[];
  title?: string;
  description?: string;
  titleColor?: string;
  descriptionColor?: string;
  titleFontSize?: number;
  descriptionFontSize?: number;
  publishedDate?: string;
  reporterName?: string;
  isBreaking?: boolean;
  breakingText?: string;
  breakingTextColor?: string;
  logoUrl?: string;
  onReady?: () => void;
}

const normalizeShareText = (value?: string) =>
  (value || "")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;|&#160;|&#xA0;|\u00A0/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

const normalizeShareFontSize = (
  value: unknown,
  fallback: number,
  multiplier: number,
  min: number,
  max: number,
) => {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed * multiplier)));
};

const formatShareDate = (value?: string) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return "";

  const days = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];

  const dayName = days[date.getDay()];
  const day = date.getDate();

  // Get ordinal suffix (st, nd, rd, th)
  let suffix = "th";
  if (day === 1 || day === 21 || day === 31) suffix = "st";
  else if (day === 2 || day === 22) suffix = "nd";
  else if (day === 3 || day === 23) suffix = "rd";

  const monthName = months[date.getMonth()];
  const year = date.getFullYear();

  return `${dayName}, ${day}${suffix} ${monthName} ${year}`;
};

export default function BrandedShareImage(props: Props) {
  // Remount readiness state only when the requested image/logo changes.
  return <ShareImageContent key={JSON.stringify([props.imageUri, props.fallbackImageUris, props.logoUrl])} {...props} />;
}

function ShareImageContent({
  imageUri,
  imageHeight,
  fallbackImageUris = [],
  title,
  description,
  titleColor,
  descriptionColor,
  titleFontSize,
  descriptionFontSize,
  publishedDate,
  reporterName,
  isBreaking,
  breakingText,
  breakingTextColor,
  logoUrl,
  onReady,
}: Props) {
  const finalTitle = normalizeShareText(title);
const finalDescription = normalizeShareText(description);
  const finalDate = formatShareDate(publishedDate);
  const finalTitleFontSize = normalizeShareFontSize(
    titleFontSize,
    48,
    2.4,
    34,
    82,
  );
  const finalDescriptionFontSize = normalizeShareFontSize(
    descriptionFontSize,
    32,
    2.2,
    24,
    58,
  );
  const candidates = [...new Set([imageUri, ...fallbackImageUris, 'breaking_placeholder'].filter(Boolean))];
  const [imageIndex, setImageIndex] = useState(0);
  const currentImage = candidates[Math.min(imageIndex, candidates.length - 1)];
  const [logoFailed, setLogoFailed] = useState(false);
  const [mainImageLoaded, setMainImageLoaded] = useState(false);
  const [naturalHeight, setNaturalHeight] = useState<number | null>(null);
  const [logoLoaded, setLogoLoaded] = useState(false);
  const readyReportedRef = useRef(false);
  const readyCallbackRef = useRef(onReady);
  readyCallbackRef.current = onReady;

  useEffect(() => {
    if (!mainImageLoaded || !logoLoaded || readyReportedRef.current) return;
    const timer = setTimeout(() => {
      readyReportedRef.current = true;
      readyCallbackRef.current?.();
    }, 150);
    return () => clearTimeout(timer);
  }, [mainImageLoaded, logoLoaded]);

  return (
    <View style={styles.card} collapsable={false}>
      <View style={styles.innerCard}>
        {/* Card Header */}
        <View style={styles.cardHeader}>
          <View style={styles.logoBox}>
            <Image
              key={logoFailed ? "bundled-logo" : (logoUrl || "bundled-logo")}
              source={
                logoUrl && !logoFailed
                  ? { uri: logoUrl }
                  : require("../assets/images/logo.png")
              }
              style={styles.logo}
              contentFit="contain"
              onLoad={() => setLogoLoaded(true)}
              onError={() => {
                if (logoUrl && !logoFailed) setLogoFailed(true);
                else setLogoLoaded(true);
              }}
            />
          </View>
          {isBreaking && (
            <View style={styles.breakingBox}>
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.62}
                style={[
                  styles.breakingText,
                  {
                    color:
                      breakingTextColor &&
                      breakingTextColor.toLowerCase() !== "#ffffff" &&
                      breakingTextColor.toLowerCase() !== "#fff"
                        ? breakingTextColor
                        : "#EF4444",
                  },
                ]}
              >
                {breakingText || "BREAKING NEWS"}
              </Text>
            </View>
          )}
        </View>

        {/* Card Image */}
        <View
          style={[
            styles.imageWrapper,
            { height: Math.min(2200, naturalHeight ?? (currentImage === imageUri ? imageHeight || 547 : 547)) },
          ]}
        >
          <Image
            key={currentImage}
            source={
              currentImage === "breaking_placeholder"
                ? require("../assets/images/breaking_placeholder.jpg")
                : { uri: currentImage }
            }
            style={styles.mainImage}
            contentFit="contain"
            onLoad={(event) => {
              const { width, height } = event.source;
              if (width > 0 && height > 0) setNaturalHeight(Math.max(1, Math.round(972 * height / width)));
              setMainImageLoaded(true);
            }}
            onError={() => {
              if (imageIndex < candidates.length - 1) { setNaturalHeight(null); setMainImageLoaded(false); setImageIndex(index => Math.max(index, imageIndex + 1)); }
              else setMainImageLoaded(true);
            }}
          />
        </View>

        {/* Control Row */}
        <View style={styles.controlRow}>
          <Text allowFontScaling={false} style={styles.dateText}>{finalDate}</Text>

          <View style={styles.iconsRow}>
            <Ionicons name="heart-outline" size={32} color="#111111" />
            <Ionicons name="bookmark-outline" size={30} color="#111111" />
            <Ionicons name="share-outline" size={30} color="#111111" />
            <View style={styles.whatsappCircle}>
              <Ionicons name="logo-whatsapp" size={24} color="#FFFFFF" />
            </View>
          </View>
        </View>

        {/* Card Content Area */}
        <View style={styles.contentArea}>
          {!!finalTitle && (
            <Text
              style={[
                styles.title,
                {
                  fontSize: finalTitleFontSize,
                  lineHeight: Math.round(finalTitleFontSize * 1.4),
                },
                titleColor ? { color: titleColor } : null,
              ]}
              allowFontScaling={false}
            >
              {finalTitle}
            </Text>
          )}

          {!!finalDescription && (
            <Text
              style={[
                styles.description,
                {
                  fontSize: finalDescriptionFontSize,
                  lineHeight: Math.round(finalDescriptionFontSize * 1.5),
                },
                descriptionColor ? { color: descriptionColor } : null,
              ]}
              allowFontScaling={false}
            >
              {finalDescription}
            </Text>
          )}
        </View>

        {/* Card Footer */}
        <View style={styles.cardFooter}>
          <Text allowFontScaling={false} style={styles.reporterText}>
            REPORTER: {reporterName?.trim() || "INMINUT TEAM"}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 1080,
    backgroundColor: "#E2E8F0", // slate outer background
    paddingHorizontal: 54,
    paddingVertical: 54,
  },
  innerCard: {
    width: 972,
    backgroundColor: "#FFFFFF",
    borderRadius: 48,
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.1,
    shadowRadius: 24,
    elevation: 8,
  },
  cardHeader: {
    minHeight: 132,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    paddingHorizontal: 42,
    backgroundColor: "#FFFFFF",
  },
  logoBox: {
    width: "100%",
    height: 110,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    width: 420,
    height: 110,
    borderRadius: 14,
    alignSelf: 'center',
  },
  breakingBox: {
    width: "100%",
    minHeight: 66,
    alignItems: "center",
    justifyContent: "center",
  },
  logoTitle: {
    color: "#111111",
    fontSize: 34,
    fontWeight: "900",
  },
  breakingText: {
    width: "100%",
    color: "#EF4444",
    fontSize: 54,
    lineHeight: 66,
    fontWeight: "900",
    letterSpacing: 0.4,
    textAlign: "center",
    includeFontPadding: false,
  },
  imageWrapper: {
    width: 972,
    height: 850,
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
  },
  mainImage: {
    width: "100%",
    height: "100%",
  },
  controlRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 48,
    marginTop: 28,
  },
  dateText: {
    color: "#64748B",
    fontSize: 22,
    fontWeight: "600",
  },
  iconsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 20,
  },
  whatsappCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#25D366",
    justifyContent: "center",
    alignItems: "center",
  },
  contentArea: {
    paddingHorizontal: 48,
    marginTop: 28,
  },
  title: {
    width: "100%",
    flexShrink: 0,
    color: "#111111",
    fontSize: 48,
    lineHeight: 68,
    fontWeight: "900",
    marginBottom: 16,
  },
  description: {
    width: "100%",
    flexShrink: 0,
    color: "#334155",
    fontSize: 32,
    lineHeight: 48,
    fontWeight: "700",
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: 48,
    paddingTop: 18,
    paddingBottom: 32,
  },
  reporterText: {
    color: "#64748B",
    fontSize: 20,
    fontWeight: "800",
    textTransform: "uppercase",
  },
});
