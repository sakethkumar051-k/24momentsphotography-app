import React, { useRef, useState, useCallback } from 'react';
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
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { shareCertificatePdf } from '../../lib/studio-pdf';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../hooks/useAuth';
import { COLORS, formatDate } from '../../constants';

interface CertificateItem {
  id: string;
  name: string;
  createdAt: Date | null;
}

export default function CertificatesScreen() {
  const { userDoc } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(photographer)/profile');
  };
  const headerTitle = (
    <View style={styles.titleRow}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to profile" onPress={goBack} hitSlop={12} style={styles.backButton}>
        <Ionicons name="chevron-back" size={24} color={COLORS.gold} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Certificates</Text>
    </View>
  );
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const downloadBusy = useRef(false);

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
      const records = await getDocs(query(collection(db, 'certificates'), where('photographerId', '==', userDoc.uid)));
      return records.docs.map(record => {
        const certificate = record.data();
        const type = String(certificate.templateType || 'association');
        return {
          id: record.id,
          name: `Certificate of ${type.charAt(0).toUpperCase()}${type.slice(1)}`,
          createdAt: (() => { const date = certificate.createdAt?.toDate?.() ?? new Date(`${certificate.issuedOn}T12:00:00Z`); return Number.isFinite(date.getTime()) ? date : null; })(),
        };
      }).sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
    },
    enabled: !!userDoc?.uid,
  });

  const downloadAndShare = useCallback(async (cert: CertificateItem) => {
    if (downloadBusy.current) return;
    downloadBusy.current = true;
    setDownloadingId(cert.id);
    try {
      await shareCertificatePdf(cert.id);
    } catch (error) {
      Alert.alert('Could not download certificate', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      downloadBusy.current = false;
      setDownloadingId(null);
    }
  }, []);

  if (isLoading) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          {headerTitle}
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
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          {headerTitle}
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
          <Text style={styles.cardTitle}>
            {displayName || item.name}
          </Text>
          <Text style={styles.cardDate}>{item.createdAt ? formatDate(item.createdAt) : 'Issue date not set'}</Text>
        </View>
        <TouchableOpacity
          style={styles.downloadButton}
          onPress={() => downloadAndShare(item)}
          disabled={downloadingId !== null}
          accessibilityRole="button"
          accessibilityLabel={`Share ${displayName || item.name}`}
          accessibilityState={{ disabled: downloadingId !== null, busy: downloadingId === item.id }}
        >
          {downloadingId === item.id ? (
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
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        {headerTitle}
        <Text style={styles.headerSubtitle}>
          {certificates?.length ?? 0} certificate{(certificates?.length ?? 0) !== 1 ? 's' : ''}
        </Text>
      </View>
      <FlatList
        data={certificates}
        keyExtractor={(item) => item.id}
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backButton: { minWidth: 44, minHeight: 44, justifyContent: 'center', marginLeft: -10 },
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
