import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { ref, listAll, getDownloadURL, getMetadata } from 'firebase/storage';
import { getStorage } from 'firebase/storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../hooks/useAuth';
import { COLORS, formatDate } from '../../constants';

interface CertificateItem {
  name: string;
  url: string;
  createdAt: Date;
}

export default function CertificatesScreen() {
  const { userDoc } = useAuth();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const {
    data: certificates,
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ['certificates', userDoc?.uid],
    queryFn: async (): Promise<CertificateItem[]> => {
      if (!userDoc?.uid) return [];
      const storage = getStorage();
      const listRef = ref(storage, `photographers/${userDoc.uid}/certificates`);
      try {
        const result = await listAll(listRef);
        const items = await Promise.all(
          result.items.map(async (itemRef) => {
            const url = await getDownloadURL(itemRef);
            const metadata = await getMetadata(itemRef);
            return {
              name: itemRef.name,
              url,
              createdAt: new Date(metadata.timeCreated),
            };
          })
        );
        return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      } catch {
        return [];
      }
    },
    enabled: !!userDoc?.uid,
  });

  const downloadAndShare = useCallback(async (cert: CertificateItem) => {
    setDownloadingId(cert.name);
    try {
      const fileUri = `${FileSystem.cacheDirectory}${cert.name}`;
      const download = await FileSystem.downloadAsync(cert.url, fileUri);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(download.uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Share Certificate',
        });
      } else {
        Alert.alert('Downloaded', 'Certificate saved to cache.');
      }
    } catch {
      Alert.alert('Error', 'Failed to download certificate.');
    } finally {
      setDownloadingId(null);
    }
  }, []);

  if (isLoading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Certificates</Text>
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.gold} />
        </View>
      </View>
    );
  }

  if (isError) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Certificates</Text>
        </View>
        <View style={styles.centerContent}>
          <Ionicons name="cloud-offline-outline" size={56} color={COLORS.textSecondary} />
          <Text style={styles.errorTitle}>Could not load certificates</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => refetch()}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const renderItem = ({ item }: { item: CertificateItem }) => {
    const displayName = item.name
      .replace('.pdf', '')
      .replace(/-/g, ' ')
      .replace(/^\d{4}\s\d{2}\s\d{2}\s/, '');

    return (
      <View style={styles.card}>
        <View style={styles.cardIcon}>
          <Ionicons name="ribbon" size={28} color={COLORS.gold} />
        </View>
        <View style={styles.cardContent}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {displayName || item.name}
          </Text>
          <Text style={styles.cardDate}>{formatDate(item.createdAt)}</Text>
        </View>
        <TouchableOpacity
          style={styles.downloadButton}
          onPress={() => downloadAndShare(item)}
          disabled={downloadingId === item.name}
        >
          {downloadingId === item.name ? (
            <ActivityIndicator size="small" color={COLORS.gold} />
          ) : (
            <Ionicons name="share-outline" size={22} color={COLORS.gold} />
          )}
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Certificates</Text>
        <Text style={styles.headerSubtitle}>
          {certificates?.length ?? 0} certificate{(certificates?.length ?? 0) !== 1 ? 's' : ''}
        </Text>
      </View>
      <FlatList
        data={certificates}
        keyExtractor={(item) => item.name}
        renderItem={renderItem}
        contentContainerStyle={
          certificates?.length === 0 ? styles.emptyContainer : styles.listContent
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={refetch}
            tintColor={COLORS.gold}
            colors={[COLORS.gold]}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="ribbon-outline" size={72} color={COLORS.textSecondary} />
            <Text style={styles.emptyTitle}>No certificates yet</Text>
            <Text style={styles.emptySubtitle}>
              Certificates awarded by the studio will appear here
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.primary,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  headerSubtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  cardIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: `${COLORS.gold}15`,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  cardContent: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textTransform: 'capitalize',
  },
  cardDate: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  downloadButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: `${COLORS.gold}15`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 16,
  },
  retryButton: {
    backgroundColor: COLORS.gold,
    borderRadius: 10,
    paddingHorizontal: 28,
    paddingVertical: 12,
    marginTop: 20,
  },
  retryButtonText: {
    color: COLORS.primary,
    fontWeight: '600',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  emptyState: {
    alignItems: 'center',
    padding: 40,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 8,
    textAlign: 'center',
  },
});
