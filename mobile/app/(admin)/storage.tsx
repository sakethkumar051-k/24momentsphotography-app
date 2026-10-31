import React, { useState, useRef } from 'react';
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
  doc,
  collection,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { db } from '../../lib/firebase';
import { callFn } from '../../lib/callFn';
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
import { serviceTypeLabel } from '../../lib/serviceTypeLabel';
import { WEDDING_EVENT_LABELS } from '../../types';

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

  const [section, setSection] = useState<'equipment' | 'disks'>('equipment');
  const [search, setSearch] = useState('');
  const [jobType, setJobType] = useState<'booking' | 'weddingEvent'>('booking');
  const [jobSearch, setJobSearch] = useState('');
  const [jobId, setJobId] = useState('');
  const [weddingId, setWeddingId] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [assetName, setAssetName] = useState('');
  const [assetKind, setAssetKind] = useState<GearAssetKind>('camera');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const addRequest = useRef(doc(collection(db, 'gearRequests')).id);
  const checkoutRequest = useRef(doc(collection(db, 'gearRequests')).id);
  const returnRequests = useRef<Record<string, string>>({});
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
      const data = await callFn<{ records: StorageRecordDocument[] }>('getStorageRecords', {});
      return data.records;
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
      const snap = await getDocs(collection(db, 'gearAssets'));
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
            where('status', 'in', ['out', 'missing']),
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

  const projects = useQuery({
    queryKey: ['admin-gear-projects'], enabled: !!selectedAsset,
    queryFn: async () => {
      const [bookings, weddings] = await Promise.all([
        getDocs(collection(db, 'bookings')),
        getDocs(collection(db, 'weddings')),
      ]);
      return {
        bookings: bookings.docs.map(d => ({ id: d.id, label: `${d.data().customerName || 'Customer'} · ${serviceTypeLabel(d.data().serviceType)}` })),
        weddings: weddings.docs.map(d => ({ id: d.id, label: `${d.data().brideName || 'Bride'} & ${d.data().groomName || 'Groom'}` })),
      };
    },
  });
  const functions = useQuery({
    queryKey: ['admin-gear-functions', weddingId], enabled: !!selectedAsset && jobType === 'weddingEvent' && !!weddingId,
    queryFn: async () => {
      const snap = await getDocs(collection(db, 'weddings', weddingId, 'events'));
      return snap.docs.map(d => ({ id: d.id, label: String(d.data().customLabel || WEDDING_EVENT_LABELS[d.data().eventType as keyof typeof WEDDING_EVENT_LABELS] || 'Function') }));
    },
  });
  const jobChoices = (jobType === 'booking' ? projects.data?.bookings : projects.data?.weddings) || [];
  const visibleJobChoices = jobChoices.filter(j => j.label.toLowerCase().includes(jobSearch.trim().toLowerCase()));
  const needle = search.trim().toLowerCase();
  const visibleDisks = disks.filter(d => `${d.diskName || ''} ${d.driveNumber || ''} ${d.physicalLocation || ''} ${d.folderPath || ''} ${d.bookingRef || ''}`.toLowerCase().includes(needle));
  const visibleAssets = assets.filter(a => `${a.name} ${a.kind} ${a.serialNumber || ''} ${a.status || ''}`.toLowerCase().includes(needle));
  const visibleCheckouts = checkouts.filter(c => `${c.assetName} ${c.checkedOutByName || ''} ${c.notes || ''}`.toLowerCase().includes(needle));

  async function addAsset() {
    if (!user || !assetName.trim()) {
      Alert.alert('Name required', 'Enter a name for the gear asset.');
      return;
    }
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await callFn('manageGear', { action: 'createAsset', requestId: addRequest.current, name: assetName.trim(), kind: assetKind });
      addRequest.current = doc(collection(db, 'gearRequests')).id;
      setAddOpen(false);
      setAssetName('');
      setAssetKind('camera');
      queryClient.invalidateQueries({ queryKey: ['admin-gear-assets'] });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not add asset';
      Alert.alert('Error', msg);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function checkoutAsset(asset: GearAssetDocument) {
    if (!user) return;
    if (!jobId || (jobType === 'weddingEvent' && !weddingId)) {
      Alert.alert(
        'Choose a job',
        'Select a booking or wedding function for this equipment.',
      );
      return;
    }
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await callFn('manageGear', { action: 'checkout', requestId: checkoutRequest.current, assetId: asset.id, parentType: jobType, ...(jobType === 'booking' ? { bookingId: jobId } : { weddingId, eventId: jobId }), notes: checkoutNote.trim() });
      checkoutRequest.current = doc(collection(db, 'gearRequests')).id;
      setSelectedAsset(null);
      setCheckoutNote('');
      queryClient.invalidateQueries({ queryKey: ['admin-gear-assets'] });
      queryClient.invalidateQueries({ queryKey: ['admin-gear-checkouts-out'] });
      Alert.alert('Checked out', `${asset.name} marked as checked out.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Checkout failed';
      Alert.alert('Error', msg);
    } finally {
      savingRef.current = false;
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
            if (savingRef.current) return;
            savingRef.current = true; setSaving(true);
            try {
              if (!user) return;
              const checkout = checkouts.find(row => row.assetId === asset.id && (row.status === 'out' || row.status === 'missing'));
              if (!checkout) throw new Error('No open checkout was found. Refresh and try again.');
              const requestId = returnRequests.current[checkout.id] ||= doc(collection(db, 'gearRequests')).id;
              await callFn('manageGear', { action: 'return', requestId, checkoutId: checkout.id, status: 'returned' });
              queryClient.invalidateQueries({ queryKey: ['admin-gear-assets'] });
              queryClient.invalidateQueries({ queryKey: ['admin-gear-checkouts-out'] });
            } catch (err) {
              const msg =
                err instanceof Error ? err.message : 'Could not update';
              Alert.alert('Error', msg);
            } finally { savingRef.current = false; setSaving(false); }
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

      <View style={styles.toolbar}>
        <View style={styles.tabs}>
          {(['equipment', 'disks'] as const).map(item => (
            <TouchableOpacity key={item} accessibilityRole="tab" accessibilityState={{ selected: section === item }}
              style={[styles.tab, section === item && styles.tabActive]} onPress={() => { setSection(item); setSearch(''); }}>
              <Text style={[styles.tabText, section === item && styles.tabTextActive]}>{item === 'equipment' ? 'Equipment' : 'Disks'}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TextInput accessibilityLabel={section === 'equipment' ? 'Search equipment' : 'Search disks'} style={styles.input}
          placeholder={section === 'equipment' ? 'Search equipment or serial number' : 'Search disk, drive or location'}
          placeholderTextColor={COLORS.textTertiary} value={search} onChangeText={setSearch} autoCorrect={false} />
      </View>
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
          {section === 'disks' ? <>
          <Text style={styles.sectionLabel}>DISKS · {visibleDisks.length}</Text>
          {visibleDisks.length === 0 ? (
            <EmptyState
              title={needle ? "No matching disks" : "No disk records"}
              subtitle={needle ? "Try a different name or location" : "Storage records from the studio will appear here"}
              icon="server-outline"
            />
          ) : (
            visibleDisks.map((d) => (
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

          </> : <>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionLabel}>EQUIPMENT · {visibleAssets.length}</Text>
            <GoldButton
              title="Add equipment"
              onPress={() => setAddOpen(true)}
            />
          </View>
          {visibleAssets.length === 0 ? (
            <EmptyState
              title={needle ? "No matching equipment" : "No equipment yet"}
              subtitle={needle ? "Try a different name or serial number" : "Add cameras, lenses, and other equipment"}
              icon="camera-outline"
            />
          ) : (
            visibleAssets.map((a) => (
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
                      title="Check out"
                      onPress={() => { setSelectedAsset(a); setJobType('booking'); setJobId(''); setWeddingId(''); setJobSearch(''); setCheckoutNote(''); }}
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
          {visibleCheckouts.length === 0 ? (
            <Text style={styles.emptyLine}>{needle ? "No matching checkouts" : "No open checkouts"}</Text>
          ) : (
            visibleCheckouts.map((c) => (
              <View key={c.id} style={styles.card}>
                <Text style={styles.cardTitle}>{c.assetName}</Text>
                <Text style={styles.meta}>
                  {c.assetKind} · {c.checkedOutByName}
                </Text>
                <Text style={styles.meta}>
                  {c.parentType === 'weddingEvent' ? 'Wedding function' : 'Booking'}
                  {c.notes ? ` · ${c.notes}` : ''}
                </Text>
              </View>
            ))
          )}
          </> }
        </ScrollView>
      )}

      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => { if (!saving) { setAddOpen(false); setSelectedAsset(null); } }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalWrap}
        >
          <ScrollView style={styles.modalCard} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.modalTitle}>Add equipment</Text>
            <TextInput
              style={styles.input}
              accessibilityLabel="Equipment name"
              placeholder="Equipment name"
              placeholderTextColor={COLORS.textTertiary}
              value={assetName}
              onChangeText={setAssetName}
            />
            <Text style={styles.kindLabel}>Equipment type</Text>
            <View style={styles.kindRow}>
              {GEAR_KINDS.map((k) => (
                <TouchableOpacity
                  key={k} accessibilityRole="radio" accessibilityState={{ selected: assetKind === k }}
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
            <GoldButton title="Add equipment" onPress={addAsset} loading={saving} />
            <OutlineButton
              title="Cancel"
              disabled={saving} onPress={() => setAddOpen(false)}
              style={{ marginTop: 10 }}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!selectedAsset} transparent animationType="fade" onRequestClose={() => { if (!saving) { setAddOpen(false); setSelectedAsset(null); } }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalWrap}
        >
          <ScrollView style={styles.modalCard} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.modalTitle}>
              Check out {selectedAsset?.name}
            </Text>
            <Text style={styles.hint}>Choose the job that needs this equipment.</Text>
            <View style={styles.tabs}>
              {(['booking', 'weddingEvent'] as const).map(type => (
                <TouchableOpacity key={type} accessibilityRole="tab" accessibilityState={{ selected: jobType === type }}
                  style={[styles.tab, jobType === type && styles.tabActive]}
                  onPress={() => { setJobType(type); setJobId(''); setWeddingId(''); setJobSearch(''); }}>
                  <Text style={[styles.tabText, jobType === type && styles.tabTextActive]}>{type === 'booking' ? 'Booking' : 'Wedding'}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput accessibilityLabel="Search jobs" style={styles.input} placeholder="Search by customer or couple"
              placeholderTextColor={COLORS.textTertiary} value={jobSearch} onChangeText={setJobSearch} autoCorrect={false} />
            {projects.isLoading ? <ActivityIndicator color={COLORS.accent} /> : projects.error ? (
              <OutlineButton title="Try loading jobs again" onPress={() => { void projects.refetch(); }} />
            ) : (
              <ScrollView style={styles.choices} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {visibleJobChoices.map(j => {
                  const selected = jobType === 'booking' ? jobId === j.id : weddingId === j.id;
                  return <TouchableOpacity key={j.id} accessibilityRole="radio" accessibilityState={{ selected }}
                    style={[styles.choice, selected && styles.choiceActive]}
                    onPress={() => { if (jobType === 'booking') setJobId(j.id); else { setWeddingId(j.id); setJobId(''); } }}>
                    <Text style={styles.choiceText}>{selected ? '✓  ' : ''}{j.label}</Text>
                  </TouchableOpacity>;
                })}
                {!visibleJobChoices.length && <Text style={styles.hint}>No matching jobs. Try another name.</Text>}
              </ScrollView>
            )}
            {jobType === 'weddingEvent' && !!weddingId && <>
              <Text style={styles.kindLabel}>Choose the function</Text>
              {functions.isLoading ? <ActivityIndicator color={COLORS.accent} /> : functions.error ? (
                <OutlineButton title="Try loading functions again" onPress={() => { void functions.refetch(); }} />
              ) : <ScrollView style={styles.choices} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {(functions.data || []).map(f => <TouchableOpacity key={f.id} accessibilityRole="radio" accessibilityState={{ selected: jobId === f.id }}
                  style={[styles.choice, jobId === f.id && styles.choiceActive]} onPress={() => setJobId(f.id)}>
                  <Text style={styles.choiceText}>{jobId === f.id ? '✓  ' : ''}{f.label}</Text>
                </TouchableOpacity>)}
                {!functions.data?.length && <Text style={styles.hint}>No functions have been added to this wedding.</Text>}
              </ScrollView>}
            </>}
            <TextInput accessibilityLabel="Checkout notes" style={styles.input} placeholder="Notes (optional)" multiline
              placeholderTextColor={COLORS.textTertiary} value={checkoutNote} onChangeText={setCheckoutNote} />
            <GoldButton
              title="Check out equipment"
              disabled={!jobId || !!projects.error || (jobType === 'weddingEvent' && !!functions.error)}
              loading={saving}
              onPress={() => selectedAsset && checkoutAsset(selectedAsset)}
            />
            <OutlineButton
              title="Cancel" disabled={saving}
              onPress={() => {
                setSelectedAsset(null);
                setCheckoutNote('');
              }}
              style={{ marginTop: 10 }}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  toolbar: { paddingHorizontal: 16 },
  tabs: { flexDirection: 'row', backgroundColor: COLORS.bgCard, borderRadius: 14, padding: 4, gap: 4, marginBottom: 12 },
  tab: { flex: 1, minHeight: 48, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  tabActive: { backgroundColor: COLORS.accent },
  tabText: { color: COLORS.textSecondary, fontFamily: FONTS.bodySemiBold, fontSize: 14 },
  tabTextActive: { color: COLORS.bg },
  choices: { maxHeight: 180, marginBottom: 12 },
  choice: { padding: 12, minHeight: 48, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, marginBottom: 6 },
  choiceActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentMuted },
  choiceText: { color: COLORS.textPrimary, fontFamily: FONTS.body, fontSize: 14, lineHeight: 20 },
  modalContent: { padding: 18 },
  scroll: { paddingHorizontal: 16, paddingBottom: 110 },
  sectionHead: {
    gap: 4,
    marginTop: 4,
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
    maxHeight: '85%',
    flexGrow: 0,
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
