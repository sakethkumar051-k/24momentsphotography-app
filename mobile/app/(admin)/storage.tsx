import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  addDoc,
  collection,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { db } from '../../lib/firebase';
import { useAuth } from '../../hooks/useAuth';
import {
  ScreenHeader,
  GoldButton,
  OutlineButton,
  EmptyState,
} from '../../components/ui';
import { COLORS, FONTS } from '../../constants';
import type {
  GearAssetDocument,
  GearAssetKind,
  GearCheckoutDocument,
  StorageRecordDocument,
} from '../../types';
import { log } from '@/lib/log';
import { checkOutGear, returnGear } from '../../lib/gear';

const GEAR_KINDS: GearAssetKind[] = [
  'camera',
  'lens',
  'drone',
  'light',
  'audio',
  'tripod',
  'disk',
  'other',
];

export default function AdminStorageScreen() {
  const router = useRouter();
  const { user, userDoc } = useAuth();
  const queryClient = useQueryClient();

  const [addOpen, setAddOpen] = useState(false);
  const [assetName, setAssetName] = useState('');
  const [assetKind, setAssetKind] = useState<GearAssetKind>('camera');
  const [saving, setSaving] = useState(false);
  const [checkoutNote, setCheckoutNote] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<GearAssetDocument | null>(
    null,
  );

  const {
    data: disks = [],
    isLoading: loadingDisks,
    isRefetching: refetchingDisks,
    refetch: refetchDisks,
    error: disksError,
  } = useQuery({
    queryKey: ['admin-storage-disks'],
    queryFn: async () => {
      const snap = await getDocs(
        query(collection(db, 'storageRecords'), limit(50)),
      );
      return snap.docs.map(
        (d) => ({ id: d.id, ...d.data() } as StorageRecordDocument),
      );
    },
  });

  const {
    data: assets = [],
    isLoading: loadingAssets,
    isRefetching: refetchingAssets,
    refetch: refetchAssets,
    error: assetsError,
  } = useQuery({
    queryKey: ['admin-gear-assets'],
    queryFn: async () => {
      const snap = await getDocs(query(collection(db, 'gearAssets'), limit(80)));
      return snap.docs.map(
        (d) => ({ id: d.id, ...d.data() } as GearAssetDocument),
      );
    },
  });

  const {
    data: checkouts = [],
    isLoading: loadingCheckouts,
    isRefetching: refetchingCheckouts,
    refetch: refetchCheckouts,
    error: checkoutsError,
  } = useQuery({
    queryKey: ['admin-gear-checkouts-out'],
    queryFn: async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'gearCheckouts'),
            where('status', '==', 'out'),
            limit(50),
          ),
        );
        return snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as GearCheckoutDocument),
        );
      } catch (err) {
        log.warn('gear checkouts query', err);
        throw err;
      }
    },
  });

  async function addAsset() {
    if (!user || !assetName.trim()) {
      Alert.alert('Name required', 'Enter a name for the gear asset.');
      return;
    }
    setSaving(true);
    try {
      await addDoc(collection(db, 'gearAssets'), {
        name: assetName.trim(),
        kind: assetKind,
        status: 'in_studio',
        notes: '',
        createdByAdminId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAddOpen(false);
      setAssetName('');
      setAssetKind('camera');
      queryClient.invalidateQueries({ queryKey: ['admin-gear-assets'] });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not add asset';
      Alert.alert('Error', msg);
    } finally {
      setSaving(false);
    }
  }

  async function checkoutAsset(asset: GearAssetDocument) {
    if (!user) return;
    if (!checkoutNote.trim()) {
      Alert.alert(
        'Open wedding to checkout',
        'Add a parent note (booking/wedding id) or open the wedding from Jobs to checkout gear against a job.',
      );
      return;
    }
    setSaving(true);
    try {
      await checkOutGear(db, asset.id, {
        checkedOutByUid: user.uid,
        checkedOutByName: userDoc?.name || 'Admin',
        notes: checkoutNote.trim(),
      });
      setSelectedAsset(null);
      setCheckoutNote('');
      queryClient.invalidateQueries({ queryKey: ['admin-gear-assets'] });
      queryClient.invalidateQueries({ queryKey: ['admin-gear-checkouts-out'] });
      Alert.alert('Checked out', `${asset.name} marked as checked out.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Checkout failed';
      Alert.alert('Error', msg);
    } finally {
      setSaving(false);
    }
  }

  function confirmReturn(asset: GearAssetDocument) {
    Alert.alert(
      'Return gear',
      `Mark ${asset.name} as returned to studio?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Return',
          onPress: async () => {
            try {
              if (!user) return;
              await returnGear(db, asset.id, user.uid);
              queryClient.invalidateQueries({ queryKey: ['admin-gear-assets'] });
              queryClient.invalidateQueries({ queryKey: ['admin-gear-checkouts-out'] });
            } catch (err) {
              const msg =
                err instanceof Error ? err.message : 'Could not update';
              Alert.alert('Error', msg);
            }
          },
        },
      ],
    );
  }

  const refreshing =
    refetchingDisks || refetchingAssets || refetchingCheckouts;
  const loading = loadingDisks || loadingAssets || loadingCheckouts;

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title="Storage & Gear"
        onBack={() => router.back()}
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.accent} size="large" />
        </View>
      ) : disksError || assetsError || checkoutsError ? (
        <EmptyState icon="alert-circle-outline" title="Couldn’t load storage" subtitle="Try again to load your disks, equipment and checkouts." actionLabel="Try again" onAction={() => { void refetchDisks(); void refetchAssets(); void refetchCheckouts(); }} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                refetchDisks();
                refetchAssets();
                refetchCheckouts();
              }}
              tintColor={COLORS.accent}
            />
          }
        >
          <Text style={styles.sectionLabel}>DISKS</Text>
          {disks.length === 0 ? (
            <EmptyState
              title="No disk records"
              subtitle="Storage records from the studio will appear here"
              icon="server-outline"
            />
          ) : (
            disks.map((d) => (
              <View key={d.id} style={styles.card}>
                <Text style={styles.cardTitle}>{d.diskName || 'Disk'}</Text>
                <Text style={styles.meta}>
                  Drive {d.driveNumber || '—'} · {d.physicalLocation || '—'}
                </Text>
                <Text style={styles.meta}>
                  {d.folderPath || d.bookingRef || '—'}
                </Text>
              </View>
            ))
          )}

          <View style={styles.sectionHead}>
            <Text style={styles.sectionLabel}>GEAR ASSETS</Text>
            <GoldButton
              title="Add asset"
              onPress={() => setAddOpen(true)}
              style={{ paddingHorizontal: 14 }}
            />
          </View>
          {assets.length === 0 ? (
            <EmptyState
              title="No gear yet"
              subtitle="Add cameras, lenses, and other assets"
              icon="camera-outline"
            />
          ) : (
            assets.map((a) => (
              <View key={a.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>{a.name}</Text>
                  <Text style={styles.statusPill}>
                    {(a.status || 'in_studio').replace('_', ' ')}
                  </Text>
                </View>
                <Text style={styles.meta}>
                  {a.kind}
                  {a.serialNumber ? ` · ${a.serialNumber}` : ''}
                </Text>
                <View style={styles.actions}>
                  {a.status === 'in_studio' || !a.status ? (
                    <OutlineButton
                      title="Checkout"
                      onPress={() => setSelectedAsset(a)}
                      style={{ flex: 1 }}
                    />
                  ) : (
                    <OutlineButton
                      title="Return"
                      onPress={() => confirmReturn(a)}
                      style={{ flex: 1 }}
                    />
                  )}
                </View>
              </View>
            ))
          )}

          <Text style={[styles.sectionLabel, { marginTop: 8 }]}>
            CHECKED OUT
          </Text>
          {checkouts.length === 0 ? (
            <Text style={styles.emptyLine}>No open checkouts</Text>
          ) : (
            checkouts.map((c) => (
              <View key={c.id} style={styles.card}>
                <Text style={styles.cardTitle}>{c.assetName}</Text>
                <Text style={styles.meta}>
                  {c.assetKind} · {c.checkedOutByName}
                </Text>
                <Text style={styles.meta}>
                  Parent: {c.parentId}
                  {c.notes ? ` · ${c.notes}` : ''}
                </Text>
              </View>
            ))
          )}
        </ScrollView>
      )}

      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => { if (!saving) { setAddOpen(false); setSelectedAsset(null); } }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalWrap}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add gear asset</Text>
            <TextInput
              style={styles.input}
              placeholder="Name"
              placeholderTextColor={COLORS.textTertiary}
              value={assetName}
              onChangeText={setAssetName}
            />
            <Text style={styles.kindLabel}>Kind</Text>
            <View style={styles.kindRow}>
              {GEAR_KINDS.map((k) => (
                <TouchableOpacity
                  key={k}
                  style={[
                    styles.kindChip,
                    assetKind === k && styles.kindChipActive,
                  ]}
                  onPress={() => setAssetKind(k)}
                >
                  <Text
                    style={[
                      styles.kindChipText,
                      assetKind === k && styles.kindChipTextActive,
                    ]}
                  >
                    {k}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <GoldButton title="Save" onPress={addAsset} loading={saving} />
            <OutlineButton
              title="Cancel"
              onPress={() => setAddOpen(false)}
              style={{ marginTop: 10 }}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!selectedAsset} transparent animationType="fade" onRequestClose={() => { if (!saving) { setAddOpen(false); setSelectedAsset(null); } }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalWrap}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Checkout {selectedAsset?.name}
            </Text>
            <Text style={styles.hint}>
              Enter a booking/wedding note or parent id. For full wedding
              checkout flows, open the wedding from Jobs.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Parent note / booking id"
              placeholderTextColor={COLORS.textTertiary}
              value={checkoutNote}
              onChangeText={setCheckoutNote}
            />
            <GoldButton
              title="Confirm checkout"
              loading={saving}
              onPress={() => selectedAsset && checkoutAsset(selectedAsset)}
            />
            <OutlineButton
              title="Cancel"
              onPress={() => {
                setSelectedAsset(null);
                setCheckoutNote('');
              }}
              style={{ marginTop: 10 }}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 16, paddingBottom: 110 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 10,
  },
  sectionLabel: {
    fontSize: 11,
    letterSpacing: 1.4,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    marginBottom: 10,
    marginTop: 4,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 10,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  meta: {
    marginTop: 4,
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    textTransform: 'capitalize',
  },
  statusPill: {
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
    textTransform: 'capitalize',
  },
  actions: { flexDirection: 'row', marginTop: 12, gap: 8 },
  emptyLine: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textTertiary,
    marginBottom: 12,
  },
  modalWrap: {
    flex: 1,
    backgroundColor: COLORS.bgOverlay,
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  hint: {
    fontSize: 12,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginBottom: 12,
    lineHeight: 18,
  },
  input: {
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.inputBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    marginBottom: 14,
  },
  kindLabel: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  kindRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  kindChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  kindChipActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentBg,
  },
  kindChipText: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    textTransform: 'capitalize',
  },
  kindChipTextActive: { color: COLORS.accent },
});
