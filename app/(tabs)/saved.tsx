import { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import NewsCard from '@/components/NewsCard';
import { useAppStore } from '@/store';
import { api, NewsItem } from '@/api';
import { AppPalette } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function SavedScreen() {
  const { news, savedNews } = useAppStore();
  const [extra, setExtra] = useState<Record<string, NewsItem>>({});
  const [loading, setLoading] = useState(false);
  const missing = useMemo(() => savedNews.filter(id => !news.some(item => item._id === id)), [news, savedNews]);
  useEffect(() => {
    let cancelled = false;
    if (!missing.length) { setLoading(false); return; }
    setLoading(true);
    void Promise.allSettled(missing.map(id => api.getNewsById(id))).then(results => {
      if (cancelled) return;
      setExtra(previous => { const next = { ...previous }; for (const result of results) if (result.status === 'fulfilled' && result.value?._id) next[result.value._id] = result.value; return next; });
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [missing]);
  const savedNewsItems = savedNews.map(id => news.find(item => item._id === id) || extra[id]).filter((item): item is NewsItem => !!item && item.isActive !== false);

  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  const themeStyles = {
    bg: isDark ? '#111111' : '#FFF5F5',
    card: isDark ? '#1E293B' : '#FFFFFF',
    text: isDark ? '#F8FAFC' : '#111111',
    border: isDark ? '#334155' : '#FECACA',
    textSecondary: isDark ? '#94A3B8' : '#475569',
  };

  const renderItem = ({ item }: { item: NewsItem }) => <NewsCard item={item} onOpen={() => router.push({ pathname: "/news/reader", params: { id: item._id, source: "saved" } })} />;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: themeStyles.bg }]}>
      <View style={[styles.container, { backgroundColor: themeStyles.bg }]}>
        <Text style={[styles.title, { color: themeStyles.text }]}>Saved news</Text>
        <Text style={[styles.subtitle, { color: themeStyles.textSecondary }]}>Your bookmarked stories are stored here.</Text>
        {savedNewsItems.length > 0 ? (
          <FlatList data={savedNewsItems} renderItem={renderItem} keyExtractor={(item) => item._id} contentContainerStyle={styles.listContainer} showsVerticalScrollIndicator={false} />
        ) : (
          <View style={[styles.emptyCard, { backgroundColor: themeStyles.card, borderColor: themeStyles.border }]}>
            <Ionicons name="bookmark-outline" size={44} color={AppPalette.brightOrange} />
            <Text style={[styles.emptyTitle, { color: themeStyles.text }]}>{loading ? 'Loading saved news…' : savedNews.length ? 'Saved news unavailable' : 'No saved news yet'}</Text>
            <Text style={[styles.emptyText, { color: themeStyles.textSecondary }]}>Tap bookmark on any story to save it for later.</Text>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFF5F5' },
  container: { flex: 1, backgroundColor: '#FFF5F5', paddingTop: 12 },
  title: { fontSize: 28, fontWeight: '900', color: AppPalette.ink, paddingHorizontal: 18 },
  subtitle: { fontSize: 14, color: AppPalette.slate, fontWeight: '600', paddingHorizontal: 18, marginTop: 5, marginBottom: 8 },
  listContainer: { padding: 16, paddingBottom: 26 },
  emptyCard: {
    margin: 18,
    padding: 28,
    borderRadius: 26,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: AppPalette.border,
    alignItems: 'center',
  },
  emptyTitle: { marginTop: 12, fontSize: 20, fontWeight: '900', color: AppPalette.ink },
  emptyText: { marginTop: 6, color: AppPalette.slate, textAlign: 'center', fontWeight: '600', lineHeight: 20 },
});
