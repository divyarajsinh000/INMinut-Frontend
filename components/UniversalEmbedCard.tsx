import { useEmbedScroll } from "@/hooks/useEmbedScroll";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, Linking, Platform, Share, Text,
  TouchableOpacity, View, type GestureResponderEvent,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { WebView } from "react-native-webview";
import type { EmbedItem } from "@/api";
import { API_BASE_URL } from "@/api/client";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useAppStore } from "@/store";
import {
  allowRendererNavigation, isExpectedRendererUrl, publicEmbedLink,
  resolveRendererUrl, universalEmbedHeight,
} from "@/utils/universalEmbed";
import { embedCardStyles as styles } from "./embedCardStyles";

interface Props {
  item: EmbedItem;
  interactionKey?: string;
  onScrollFeed?: (dy: number) => void;
  onInteractionChange?: (key: string, active: boolean) => void;
}

export default function UniversalEmbedCard(props: Props) {
  const { item } = props;
  const rendererUrl = resolveRendererUrl(item, API_BASE_URL, process.env.EXPO_PUBLIC_EMBED_RENDER_ORIGIN, __DEV__);
  // Tracking can update counts/timestamps. They must not remount the WebView.
  const contentKey = JSON.stringify([
    item._id, rendererUrl, item.height, item.width, item.autoSize, item.widthMode,
    item.paddingHorizontal, item.paddingVertical, item.alignment,
  ]);
  return <HostedEmbedCard key={contentKey} {...props} rendererUrl={rendererUrl} />;
}

function HostedEmbedCard({
  item, rendererUrl, interactionKey = item._id, onInteractionChange, onScrollFeed,
}: Props & { rendererUrl: string | null }) {
  const isDark = useColorScheme() === "dark";
  const foreground = isDark ? "#F8FAFC" : "#111827";
  const accent = isDark ? "#FB923C" : "#C2410C";
  const publicLink = item.isEnabled !== false && item.renderMode === "isolated"
    ? publicEmbedLink(item.shareUrl) : null;
  const shareUrl = publicLink || rendererUrl;
  const track = useAppStore((state) => state.trackEmbedInteraction);
  const webview = useRef<WebView>(null);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(!!rendererUrl && Platform.OS !== "web");
  const [failed, setFailed] = useState(false);
  const lastClick = useRef(0);
  const viewed = useRef(false);
  const edgeScroll = useEmbedScroll(onScrollFeed);
  const touching = useRef(false);
  const tap = useRef<{ x: number; y: number; started: number; moved: boolean } | null>(null);
  const height = universalEmbedHeight(item.height);
  const source = useMemo(() => ({ uri: rendererUrl || "" }), [rendererUrl]);

  const cancelDrag = edgeScroll.cancel;
  const endInteraction = useCallback(() => {
    cancelDrag();
    tap.current = null;
    if (!touching.current) return;
    touching.current = false;
    onInteractionChange?.(interactionKey, false);
  }, [cancelDrag, interactionKey, onInteractionChange]);
  useEffect(() => endInteraction, [endInteraction]);

  const trackClick = useCallback(() => {
    const now = Date.now();
    if (now - lastClick.current < 900) return;
    lastClick.current = now;
    void track(item._id, "click");
  }, [item._id, track]);

  useEffect(() => {
    if (!rendererUrl || viewed.current) return;
    viewed.current = true;
    void track(item._id, "view");
  }, [item._id, rendererUrl, track]);

  const fail = useCallback(() => {
    endInteraction();
    setFailed(true);
    setLoading(false);
  }, [endInteraction]);

  const reload = useCallback(() => {
    endInteraction();
    setFailed(false);
    setLoading(!!rendererUrl && Platform.OS !== "web");
    setRetry((previous) => previous + 1);
  }, [endInteraction, rendererUrl]);

  useEffect(() => {
    if (!loading || !rendererUrl || Platform.OS === "web") return;
    const timeout = setTimeout(() => {
      webview.current?.stopLoading();
      fail();
    }, 30000);
    return () => clearTimeout(timeout);
  }, [loading, retry, rendererUrl, fail]);

  const guardMainFrame = useCallback((url: string) => {
    if (!rendererUrl || !isExpectedRendererUrl(url, rendererUrl)) {
      webview.current?.stopLoading();
      fail();
      return false;
    }
    return true;
  }, [rendererUrl, fail]);

  const beginTouch = (event: GestureResponderEvent) => {
    edgeScroll.start(event);
    if (!touching.current) {
      touching.current = true;
      onInteractionChange?.(interactionKey, true);
      tap.current = {
        x: event.nativeEvent.pageX, y: event.nativeEvent.pageY,
        started: Date.now(), moved: false,
      };
    }
    if (event.nativeEvent.touches.length !== 1 && tap.current) tap.current.moved = true;
  };
  const moveTouch = (event: GestureResponderEvent) => {
    edgeScroll.move(event);
    const start = tap.current;
    if (start && (event.nativeEvent.touches.length !== 1 ||
      Math.hypot(event.nativeEvent.pageX - start.x, event.nativeEvent.pageY - start.y) > 12)) {
      start.moved = true;
    }
  };
  const finishTouch = (event: GestureResponderEvent) => {
    if (event.nativeEvent.touches.length !== 0) return;
    edgeScroll.finish();
    const start = tap.current;
    if (start && !start.moved && Date.now() - start.started < 600 &&
      Math.hypot(event.nativeEvent.pageX - start.x, event.nativeEvent.pageY - start.y) <= 12) {
      // Best-effort native tap analytics, not a message from third-party code.
      trackClick();
    }
    endInteraction();
  };

  const openExternally = async () => {
    const url = (failed && publicLink) || rendererUrl || publicLink;
    if (!url) return;
    trackClick();
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Unable to open", "Please try again later.");
    }
  };
  const share = async () => {
    const title = String(item.title || "Shared from INMinut").trim();
    const message = [title, shareUrl ? "View Content : " + shareUrl : "",
      "Download App : https://play.google.com/store/apps/details?id=com.inminut"].filter(Boolean).join("\n\n");
    try {
      await Share.share({ title, message });
    } catch (error) {
      if (!/cancel|dismiss/i.test(String(error))) Alert.alert("Share failed", "Unable to share this embedded content right now.");
    }
  };

  const fallback = !rendererUrl || failed || Platform.OS === "web";
  return (
    <View style={[styles.card, isDark && styles.cardDark]}>
      <View style={[styles.header, isDark && styles.headerDark]}>
        <View style={styles.headerTextWrap}>
          <Text style={[styles.eyebrow, isDark && styles.eyebrowDark]}>Embedded content</Text>
          <Text numberOfLines={2} style={[styles.title, isDark && styles.titleDark]}>
            {item.title || "Embedded content"}
          </Text>
        </View>
        {!!rendererUrl && Platform.OS !== "web" && (
          <TouchableOpacity onPress={reload} style={[styles.shareButton, isDark && styles.shareButtonDark]}
            accessibilityRole="button" accessibilityLabel="Reload embedded content">
            <Ionicons name="refresh-outline" size={18} color={foreground} />
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={share} style={[styles.shareButton, isDark && styles.shareButtonDark]}
          accessibilityRole="button" accessibilityLabel="Share embedded content">
          <Ionicons name="share-social-outline" size={19} color={foreground} />
        </TouchableOpacity>
      </View>

      {fallback ? (
        <View style={{ minHeight: 110, alignItems: "center", justifyContent: "center", padding: 14, gap: 12 }}>
          <Text style={{ color: foreground, textAlign: "center" }}>
            {!rendererUrl ? "Embedded content is currently unavailable." :
              failed ? "Unable to load embedded content." : "Open this widget in your browser."}
          </Text>
          {failed && !!rendererUrl && (
            <TouchableOpacity onPress={reload} accessibilityRole="button">
              <Text style={{ color: accent }}>Retry</Text>
            </TouchableOpacity>
          )}
          {!!(rendererUrl || publicLink) && (
            <TouchableOpacity onPress={openExternally} accessibilityRole="button">
              <Text style={{ color: accent }}>Open in browser</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View style={{ height }} onTouchStart={beginTouch} onTouchMove={moveTouch}
          onTouchEnd={finishTouch} onTouchCancel={endInteraction}>
          <WebView
            key={retry}
            ref={webview}
            source={source}
            style={styles.webview}
            // A wildcard passes navigation to our callback instead of letting
            // WebView's default whitelist handler open arbitrary external apps.
            originWhitelist={["*"]}
            onShouldStartLoadWithRequest={(request) => !!rendererUrl && allowRendererNavigation(request, rendererUrl)}
            onScroll={edgeScroll.onScroll}
            onLoadStart={({ nativeEvent }) => {
              edgeScroll.reset();
              if (nativeEvent.url === "about:blank") return;
              if (guardMainFrame(nativeEvent.url)) setLoading(true);
            }}
            onLoad={({ nativeEvent }) => {
              if (guardMainFrame(nativeEvent.url)) setLoading(false);
            }}
            onNavigationStateChange={({ url }) => {
              if (url !== "about:blank") guardMainFrame(url);
            }}
            onError={fail}
            onHttpError={({ nativeEvent }) => {
              if (rendererUrl && isExpectedRendererUrl(nativeEvent.url, rendererUrl)) fail();
            }}
            onRenderProcessGone={fail}
            onContentProcessDidTerminate={fail}
            // Do not install onMessage, injectedJavaScript, auth headers or a native bridge.
            javaScriptEnabled
            domStorageEnabled={false}
            javaScriptCanOpenWindowsAutomatically={false}
            setSupportMultipleWindows
            onOpenWindow={() => { /* Do not launch external URLs from widget code. */ }}
            allowFileAccess={false}
            allowFileAccessFromFileURLs={false}
            allowUniversalAccessFromFileURLs={false}
            geolocationEnabled={false}
            mediaCapturePermissionGrantType="deny"
            mixedContentMode="never"
            thirdPartyCookiesEnabled={false}
            sharedCookiesEnabled={false}
            cacheEnabled={false}
            incognito={Platform.OS === "ios"}
            allowsInlineMediaPlayback
            allowsFullscreenVideo
            scrollEnabled
            nestedScrollEnabled
            bounces={false}
            overScrollMode="never"
            directionalLockEnabled
            showsVerticalScrollIndicator
            showsHorizontalScrollIndicator={item.widthMode === "original"}
            scalesPageToFit={false}
          />
          {loading && (
            <View pointerEvents="none" style={{ position: "absolute", top: 10, right: 12 }}>
              <ActivityIndicator size="small" color="#F97316" />
            </View>
          )}
        </View>
      )}
    </View>
  );
}
