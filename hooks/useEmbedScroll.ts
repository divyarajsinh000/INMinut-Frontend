import { useCallback, useRef } from 'react';
import type { FlatList, GestureResponderEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

type ScrollEvent = NativeSyntheticEvent<Pick<NativeScrollEvent, 'contentSize' | 'contentOffset' | 'layoutMeasurement'>>;

// Keep the list enabled. Android's nested WebView can retain the native
// gesture until finger-up, so forward only movement beyond its vertical edge.
export function useEmbedFeed<T>() {
  const list = useRef<FlatList<T>>(null);
  const offset = useRef(0);
  const limit = useRef(Infinity);
  const onScroll = useCallback(({ nativeEvent: e }: ScrollEvent) => {
    offset.current = Math.max(0, e.contentOffset.y);
    limit.current = Math.max(0, e.contentSize.height - e.layoutMeasurement.height);
  }, []);
  const scrollBy = useCallback((dy: number) => {
    const next = Math.min(limit.current, Math.max(0, offset.current + dy));
    if (next === offset.current) return;
    offset.current = next;
    list.current?.scrollToOffset({ offset: next, animated: false });
  }, []);
  return { list, onScroll, scrollBy };
}

export function useEmbedScroll(scrollBy?: (dy: number) => void) {
  const bounds = useRef<{ top: boolean; bottom: boolean } | null>(null);
  const drag = useRef<{ x: number; y: number; last: number; vertical: boolean } | null>(null);
  const reset = () => { bounds.current = null; drag.current = null; };
  const onScroll = ({ nativeEvent: e }: ScrollEvent) => {
    const max = e.contentSize.height - e.layoutMeasurement.height;
    bounds.current = { top: e.contentOffset.y <= 2, bottom: e.contentOffset.y >= max - 2 };
  };
  const start = ({ nativeEvent: e }: GestureResponderEvent) => {
    drag.current = e.touches.length === 1
      ? { x: e.pageX, y: e.pageY, last: e.pageY, vertical: false } : null;
  };
  const move = ({ nativeEvent: e }: GestureResponderEvent) => {
    const d = drag.current;
    if (!d || e.touches.length !== 1) { drag.current = null; return; }
    const dy = d.last - e.pageY;
    d.last = e.pageY;
    if (!d.vertical) {
      const x = Math.abs(e.pageX - d.x), y = Math.abs(e.pageY - d.y);
      if (Math.max(x, y) < 10) return;
      if (x >= y) { drag.current = null; return; }
      d.vertical = true;
    }
    // A cross-origin iframe may scroll independently without emitting native
    // metrics. Do not move both surfaces when the inner position is unknown.
    const edge = bounds.current;
    if (edge && (dy > 0 ? edge.bottom : edge.top)) scrollBy?.(dy);
  };
  return { start, move, reset, onScroll };
}
