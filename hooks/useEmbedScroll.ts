import { useCallback, useRef, useEffect } from 'react';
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
  type Drag = { x: number; y: number; last: number; vertical: boolean; pending: number; pass: boolean };
  const drag = useRef<Drag | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearProbe = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const cancel = useCallback(() => {
    clearProbe();
    drag.current = null;
  }, [clearProbe]);
  useEffect(() => cancel, [cancel]);
  const reset = () => { bounds.current = null; cancel(); };
  const onScroll = ({ nativeEvent: e }: ScrollEvent) => {
    if (!e.layoutMeasurement.height || !e.contentSize.height) return;
    clearProbe();
    if (drag.current) drag.current.pending = 0;
    const max = Math.max(0, e.contentSize.height - e.layoutMeasurement.height);
    bounds.current = { top: e.contentOffset.y <= 2, bottom: e.contentOffset.y >= max - 2 };
  };
  const start = ({ nativeEvent: e }: GestureResponderEvent) => {
    cancel();
    if (e.touches.length === 1) {
      drag.current = { x: e.pageX, y: e.pageY, last: e.pageY, vertical: false, pending: 0, pass: false };
    }
  };
  // A short document (or a frame already at its limit) may emit no scroll
  // event at all. Give the WebView the first movement, then replay the
  // unconsumed movement once, without needing a tap or another swipe.
  const flush = (d: Drag) => {
    clearProbe();
    if (drag.current !== d || bounds.current || !d.pending) return;
    d.pass = true;
    scrollBy?.(d.pending);
    d.pending = 0;
  };
  const move = ({ nativeEvent: e }: GestureResponderEvent) => {
    const d = drag.current;
    if (!d || e.touches.length !== 1) { cancel(); return; }
    if (!d.vertical) {
      const x = Math.abs(e.pageX - d.x), y = Math.abs(e.pageY - d.y);
      if (Math.max(x, y) < 10) return;
      if (x >= y) { cancel(); return; }
      d.vertical = true;
    }
    const dy = d.last - e.pageY;
    d.last = e.pageY;
    const edge = bounds.current;
    if (edge) {
      if (dy > 0 ? edge.bottom : edge.top) scrollBy?.(dy);
    } else if (d.pass) {
      scrollBy?.(dy);
    } else {
      d.pending += dy;
      if (timer.current === null) timer.current = setTimeout(() => flush(d), 96);
    }
  };
  const finish = () => {
    const d = drag.current;
    if (d && Math.abs(d.pending) >= 12) flush(d);
    cancel();
  };
  return { start, move, finish, cancel, reset, onScroll };
}
