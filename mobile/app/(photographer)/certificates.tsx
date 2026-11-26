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
import { COLORS, FONTS, MAX_FONT_SCALE, formatDate } from '../../constants';
import { OutlineButton, ScreenHeader } from '../../components/ui';
import { userErrorMessage } from '../../lib/callFn';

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
  const countLabel = (count: number) => `${count} certificate${count !== 1 ? 's' : ''}`;
  const renderHeader = (subtitle?: string) => (
    <View style={{ paddingTop: insets.top + 4 }}>
      <ScreenHeader title="Certificates" subtitle={subtitle} onBack={goBack} />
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
      Alert.alert('Could not download certificate', userErrorMessage(error, 'Please try again.'));
    } finally {
      downloadBusy.current = false;
      setDownloadingId(null);
    }
  }, []);

  if (isLoading) {
    return (
      <View style={styles.container}>
        {renderHeader()}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
        </View>
      </View>
    );
  }

  if (isError) {
    return (
      <View style={styles.container}>
        {renderHeader()}
        <View style={styles.centerContent}>
          <View style={styles.emptyIcon}>
            <Ionicons name="cloud-offline-outline" size={26} color={COLORS.textSecondary} />
          </View>
          <Text style={styles.emptyTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Could not load certificates</Text>
          <Text style={styles.emptySubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Check your connection and try again.</Text>
          <OutlineButton title="Try again" onPress={() => { void refetch(); }} style={styles.retryButton} />
        </View>
      </View>
    );
  }

  const list = certificates ?? [];

  const renderItem = ({ item }: { item: CertificateItem }) => {
    const displayName = item.name
      .replace('.pdf', '')
      .replace(/-/g, ' ')
      .replace(/^\d{4}\s\d{2}\s\d{2}\s/, '');
    const busy = downloadingId === item.id;

    return (
      <TouchableOpacity
        style={styles.row}
        onPress={() => downloadAndShare(item)}
        disabled={downloadingId !== null}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`Share ${displayName || item.name}`}
        accessibilityState={{ disabled: downloadingId !== null, busy }}
      >
        <View style={styles.iconTile}>
          <Ionicons name="ribbon-outline" size={20} color={COLORS.textPrimary} />
        </View>
        <View style={styles.rowContent}>
          <Text style={styles.rowTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {displayName || item.name}
          </Text>
          <Text style={styles.rowSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {item.createdAt ? `Issued ${formatDate(item.createdAt)}` : 'Issue date not set'}
          </Text>
        </View>
        {busy ? (
          <ActivityIndicator size="small" color={COLORS.accent} />
        ) : (
          <View style={styles.shareAction}>
            <Ionicons name="share-outline" size={18} color={COLORS.accent} />
            <Text style={styles.shareText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Share</Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {renderHeader(countLabel(list.length))}
      <FlatList
        data={list}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        style={styles.list}
        contentContainerStyle={
          list.length === 0 ? styles.emptyContainer : styles.listContent
        }
        ListHeaderComponent={list.length > 0 ? (
          <Text style={styles.helper} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Tap a certificate to download and share it as a PDF.
          </Text>
        ) : null}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={refetch}
            tintColor={COLORS.accent}
            colors={[COLORS.accent]}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Ionicons name="ribbon-outline" size={26} color={COLORS.textPrimary} />
            </View>
            <Text style={styles.emptyTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>No certificates yet</Text>
            <Text style={styles.emptySubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Certificates awarded by the studio will appear here.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 100 },
  helper: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 72,
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
    paddingVertical: 14,
    marginBottom: 12,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rowContent: { flex: 1 },
  rowTitle: { fontSize: 16, lineHeight: 22, fontFamily: FONTS.bodySemiBold, color: COLORS.textPrimary },
  rowSubtitle: { fontSize: 14, fontFamily: FONTS.body, color: COLORS.textSecondary, marginTop: 2 },
  shareAction: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48 },
  shareText: { fontSize: 14.5, fontFamily: FONTS.bodySemiBold, color: COLORS.accent },
  centerContent: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButton: { marginTop: 20, alignSelf: 'stretch' },
  emptyContainer: { flex: 1, justifyContent: 'center' },
  emptyState: { alignItems: 'center', padding: 32 },
  emptyTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginTop: 16,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginTop: 6,
    textAlign: 'center',
  },
});
