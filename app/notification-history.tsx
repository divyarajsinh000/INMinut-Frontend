import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { api, type HistoryNotification } from '@/api';
import { useAppStore } from '@/store';
import { useNotificationStore } from '@/store/notificationHistory';
import { getOrCreateDeviceId } from '@/utils/installationIdentity';
import { getMediaUrl } from '@/utils/media';

const ORANGE = '#F97316';
const dayLabel = (value: string) => {
  const date = new Date(value), now = new Date(), yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  if (Number.isNaN(date.getTime())) return 'Earlier';
  if (date.toDateString() === now.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
};
const timeLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
};
function Thumbnail({ item }: { item: HistoryNotification }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [item.image]);
  return item.image && !failed ? <Image source={{ uri: getMediaUrl(item.image) }} style={styles.thumbnail} contentFit="cover" onError={() => setFailed(true)} /> :
    <View style={[styles.thumbnail, styles.placeholder]}><Ionicons name={item.isBreaking ? 'flash-outline' : 'newspaper-outline'} color={ORANGE} size={25} /></View>;
}

export default function NotificationHistoryScreen() {
  const dark = useAppStore(s => s.theme) === 'dark';
  const colors = { bg: dark ? '#111111' : '#FFF5F5', card: dark ? '#1E293B' : '#FFFFFF', text: dark ? '#F8FAFC' : '#111827', muted: dark ? '#CBD5E1' : '#64748B', border: dark ? '#334155' : '#F1E2E2', unread: dark ? '#30251D' : '#FFF7ED' };
  const unreadCount = useNotificationStore(s => s.unreadCount);
  const refreshUnread = useNotificationStore(s => s.refreshUnread);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [items, setItems] = useState<HistoryNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const requestRef = useRef(0);
  const fetching = useRef(false);
  const mutating = useRef(false);
  const mounted = useRef(false);
  const page = useRef(0);
  const hasMore = useRef(false);
  const filterRef = useRef(unreadOnly);
  filterRef.current = unreadOnly;

  const load = useCallback(async (reset = true) => {
    if (!reset && (fetching.current || mutating.current || !hasMore.current)) return;
    const request = ++requestRef.current;
    const next = reset ? 1 : page.current + 1;
    fetching.current = true;
    if (reset) { setLoading(true); setLoadingMore(false); } else setLoadingMore(true);
    setError('');
    try {
      const result = await api.getNotificationHistory(await getOrCreateDeviceId(), next, filterRef.current);
      if (!mounted.current || request !== requestRef.current) return;
      setItems(previous => reset ? result.notifications : [...new Map([...previous, ...result.notifications].map(item => [item._id, item])).values()]);
      page.current = result.page;
      hasMore.current = result.page * result.limit < result.total;
      void refreshUnread();
    } catch (err: any) {
      if (!mounted.current || request !== requestRef.current) return;
      setError(err?.response?.status === 401 ? 'Your installation is not registered yet. Please return to Home and retry.' : 'Unable to load notifications. Please try again.');
    } finally {
      if (mounted.current && request === requestRef.current) { fetching.current = false; setLoading(false); setLoadingMore(false); }
    }
  }, [refreshUnread]);

  useFocusEffect(useCallback(() => {
    mounted.current = true;
    if (!mutating.current) setBusy(null);
    setItems([]); page.current = 0; hasMore.current = false;
    void load();
    const sub = AppState.addEventListener('change', state => { if (state === 'active' && !mutating.current) void load(); });
    return () => { mounted.current = false; ++requestRef.current; fetching.current = false; sub.remove(); };
  }, [load, unreadOnly]));

  const mutate = async (key: string, action: (deviceId: string) => Promise<void>) => {
    if (mutating.current) return;
    mutating.current = true; setBusy(key);
    try {
      await action(await getOrCreateDeviceId());
      void refreshUnread();
      if (mounted.current) await load();
    } catch { if (mounted.current) Alert.alert('Unable to update notification', 'Please try again.'); }
    finally { mutating.current = false; if (mounted.current) setBusy(null); }
  };
  const open = (item: HistoryNotification) => {
    if (mutating.current) return;
    // Navigation is independent of read API success so a temporary API failure never blocks reading.
    if (item.newsId && item.type === 'news') {
      if (!item.isRead) {
        setItems(previous => previous.map(row => row._id === item._id ? { ...row, isRead: true } : row));
        void useNotificationStore.getState().markPushRead(item._id);
      }
      router.push({ pathname: '/news/reader', params: { id: item.newsId } });
    } else if (!item.isRead) void mutate(item._id, id => api.markNotificationRead(id, item._id));
  };
  const remove = (item: HistoryNotification) => Alert.alert('Remove notification?', 'This removes it from your notification history only.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => void mutate(item._id, id => api.deleteNotification(id, item._id)) },
  ]);
  const renderItem = ({ item, index }: { item: HistoryNotification; index: number }) => {
    const day = dayLabel(item.createdAt);
    const showDay = index === 0 || dayLabel(items[index - 1].createdAt) !== day;
    return <View>
      {showDay && <Text style={[styles.day, { color: colors.muted }]}>{day}</Text>}
      <View style={[styles.card, { backgroundColor: item.isRead ? colors.card : colors.unread, borderColor: colors.border }]}>
        <Pressable onPress={() => open(item)} disabled={!!busy} style={styles.cardMain} accessibilityRole="button" accessibilityLabel={`${item.isRead ? '' : 'Unread, '}${item.title}`}>
          <Thumbnail item={item} />
          <View style={styles.copy}>
            <View style={styles.titleRow}>{!item.isRead && <View style={styles.dot} />}<Text style={[styles.title, { color: colors.text }]}>{item.title}</Text></View>
            {!!item.body && <Text style={[styles.body, { color: colors.muted }]}>{item.body}</Text>}
            <Text style={[styles.time, { color: colors.muted }]}>{timeLabel(item.createdAt)}{item.newsId ? '  ·  Read news' : ''}</Text>
          </View>
          {item.newsId && <Ionicons name="chevron-forward" size={17} color={colors.muted} />}
        </Pressable>
        <View style={[styles.actions, { borderTopColor: colors.border }]}>
          {!item.isRead && <Pressable disabled={!!busy} onPress={() => void mutate(item._id, id => api.markNotificationRead(id, item._id))} style={styles.action} accessibilityRole="button"><Ionicons name="checkmark-done-outline" size={17} color={ORANGE} /><Text style={styles.actionText}>Mark as read</Text></Pressable>}
          <View style={{ flex: 1 }} />
          {busy === item._id ? <ActivityIndicator size="small" color={ORANGE} /> : <Pressable disabled={!!busy} onPress={() => remove(item)} style={styles.action} accessibilityLabel="Remove notification" accessibilityRole="button"><Ionicons name="trash-outline" size={17} color={colors.muted} /></Pressable>}
        </View>
      </View>
    </View>;
  };
  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
    <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.card }]}>
      <Pressable style={styles.back} onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)')} accessibilityRole="button" accessibilityLabel="Go back"><Ionicons name="arrow-back" size={24} color={colors.text} /></Pressable>
      <View style={{ flex: 1 }}><Text style={[styles.heading, { color: colors.text }]}>Notifications</Text><Text style={[styles.subtitle, { color: colors.muted }]}>{unreadCount ? `${unreadCount} unread` : 'Your latest updates'}</Text></View>
      <Pressable disabled={!!busy || unreadCount === 0} onPress={() => void mutate('all', api.markAllNotificationsRead)} style={[styles.readAll, (!!busy || !unreadCount) && { opacity: .45 }]} accessibilityRole="button">
        {busy === 'all' ? <ActivityIndicator color={ORANGE} /> : <><Ionicons name="checkmark-done-outline" color={ORANGE} size={18} /><Text style={styles.actionText}>Read all</Text></>}
      </Pressable>
    </View>
    <View style={styles.filters}>{[false, true].map(value => <Pressable key={String(value)} disabled={!!busy} onPress={() => setUnreadOnly(value)} accessibilityRole="button" accessibilityState={{ selected: unreadOnly === value }} style={[styles.filter, { backgroundColor: unreadOnly === value ? ORANGE : colors.card, borderColor: unreadOnly === value ? ORANGE : colors.border }]}><Text style={{ color: unreadOnly === value ? '#FFFFFF' : colors.text, fontWeight: '700' }}>{value ? 'Unread' : 'All notifications'}</Text></Pressable>)}</View>
    {error ? <View style={[styles.error, { backgroundColor: colors.card }]}><Text style={{ color: colors.text, flex: 1 }}>{error}</Text><Pressable onPress={() => void load()}><Text style={styles.actionText}>Retry</Text></Pressable></View> : null}
    <FlatList data={items} keyExtractor={item => item._id} renderItem={renderItem} contentContainerStyle={styles.list} refreshing={loading} onRefresh={() => { if (!mutating.current) void load(); }} onEndReached={() => { if (!error) void load(false); }} onEndReachedThreshold={0.4}
      ListEmptyComponent={!loading && !error ? <View style={styles.empty}><Ionicons name="notifications-off-outline" size={50} color={ORANGE} /><Text style={[styles.heading, { color: colors.text }]}>{unreadOnly ? 'You are all caught up' : 'No notifications yet'}</Text><Text style={{ color: colors.muted, textAlign: 'center' }}>New notifications sent to your device will appear here.</Text></View> : null}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={ORANGE} style={{ margin: 16 }} /> : null} />
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1 }, back: { width: 40, height: 44, justifyContent: 'center', alignItems: 'center' }, heading: { fontSize: 22, fontWeight: '900' }, subtitle: { fontSize: 12, marginTop: 2 }, readAll: { flexDirection: 'row', gap: 5, alignItems: 'center', minHeight: 44 }, filters: { flexDirection: 'row', gap: 10, padding: 16 }, filter: { paddingVertical: 10, paddingHorizontal: 15, borderWidth: 1, borderRadius: 24 }, list: { paddingHorizontal: 16, paddingBottom: 26, flexGrow: 1 }, day: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase', marginBottom: 9, marginTop: 10 }, card: { borderRadius: 17, borderWidth: 1, marginBottom: 10, overflow: 'hidden' }, cardMain: { flexDirection: 'row', padding: 13, alignItems: 'center', gap: 11 }, thumbnail: { width: 76, height: 76, borderRadius: 12 }, placeholder: { backgroundColor: '#FED7AA', alignItems: 'center', justifyContent: 'center' }, copy: { flex: 1, minWidth: 0 }, titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 }, dot: { width: 7, height: 7, backgroundColor: ORANGE, borderRadius: 4 }, title: { flex: 1, fontSize: 15, fontWeight: '800' }, body: { fontSize: 13, marginTop: 5, lineHeight: 19 }, time: { fontSize: 11, marginTop: 8, fontWeight: '600' }, actions: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 13 }, action: { minHeight: 40, minWidth: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, actionText: { color: '#EA580C', fontSize: 12, fontWeight: '800' }, empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20, minHeight: 230 }, error: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, marginHorizontal: 16, marginBottom: 10 },
});
