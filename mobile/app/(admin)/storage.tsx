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
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  doc,
  collection,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../lib/firebase';
import { callFn } from '../../lib/callFn';
import { useAuth } from '../../hooks/useAuth';
import {
  ScreenHeader,
  GoldButton,
  OutlineButton,
  EmptyState,
} from '../../components/ui';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../../constants';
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

/** "in_studio" -> "In studio" */
function sentence(value: string | null | undefined): string {
  const text = String(value ?? '').replace(/_/g, ' ');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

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
        title="Storage and gear"
        onBack={() => router.back()}
      />

      <View style={styles.toolbar}>
        <View style={styles.tabs}>
          {(['equipment', 'disks'] as const).map(item => (
            <TouchableOpacity key={item} accessibilityRole="tab" accessibilityState={{ selected: section === item }}
              style={[styles.tab, section === item && styles.tabActive]} onPress={() => { setSection(item); setSearch(''); }}>
              <Text style={[styles.tabText, section === item && styles.tabTextActive]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item === 'equipment' ? 'Equipment' : 'Disks'}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={18} color={COLORS.textTertiary} />
          <TextInput accessibilityLabel={section === 'equipment' ? 'Search equipment' : 'Search disks'} style={styles.searchInput}
            placeholder={section === 'equipment' ? 'Search equipment or serial number' : 'Search disk, drive or location'}
            placeholderTextColor={COLORS.textTertiary} value={search} onChangeText={setSearch} autoCorrect={false} maxFontSizeMultiplier={MAX_FONT_SCALE} />
        </View>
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
          <View style={styles.sectionRow}>
            <Text style={styles.sectionLabel} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Disks</Text>
            <Text style={styles.sectionCount} maxFontSizeMultiplier={MAX_FONT_SCALE}>{visibleDisks.length}</Text>
          </View>
          {visibleDisks.length === 0 ? (
            <EmptyState
              title={needle ? "No matching disks" : "No disk records"}
              subtitle={needle ? "Try a different name or location" : "Storage records from the studio will appear here"}
              icon="server-outline"
            />
          ) : (
            visibleDisks.map((d) => (
              <View key={d.id} style={[styles.card, styles.cardRow]}>
                <View style={styles.iconTile}>
                  <Ionicons name="server-outline" size={20} color={COLORS.textPrimary} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{d.diskName || 'Disk'}</Text>
                  <Text style={styles.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    Drive {d.driveNumber || '—'} · {d.physicalLocation || '—'}
                  </Text>
                  <Text style={styles.meta} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {d.folderPath || d.bookingRef || '—'}
                  </Text>
                </View>
              </View>
            ))
          )}

          </> : <>
          <View style={styles.sectionHead}>
            <View style={styles.sectionRow}>
              <Text style={styles.sectionLabel} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Equipment</Text>
              <Text style={styles.sectionCount} maxFontSizeMultiplier={MAX_FONT_SCALE}>{visibleAssets.length}</Text>
            </View>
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
                  <Text style={styles.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{a.name}</Text>
                  <View style={[styles.statusPill, a.status && a.status !== 'in_studio' ? styles.statusPillOut : null]}>
                    <Text
                      style={[styles.statusPillText, a.status && a.status !== 'in_studio' ? styles.statusPillTextOut : null]}
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                    >
                      {sentence(a.status || 'in_studio')}
                    </Text>
                  </View>
                </View>
                <Text style={styles.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {sentence(a.kind)}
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

          <View style={[styles.sectionRow, { marginTop: 16 }]}>
            <Text style={styles.sectionLabel} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Checked out
            </Text>
            <Text style={styles.sectionCount} maxFontSizeMultiplier={MAX_FONT_SCALE}>{visibleCheckouts.length}</Text>
          </View>
          {visibleCheckouts.length === 0 ? (
            <Text style={styles.emptyLine} maxFontSizeMultiplier={MAX_FONT_SCALE}>{needle ? "No matching checkouts" : "No open checkouts"}</Text>
          ) : (
            visibleCheckouts.map((c) => (
              <View key={c.id} style={styles.card}>
                <Text style={styles.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{c.assetName}</Text>
                <Text style={styles.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {sentence(c.assetKind)} · {c.checkedOutByName}
                </Text>
                <Text style={styles.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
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
        <SafeAreaProvider>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalWrap}
        >
          <ScrollView style={styles.modalCard} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.modalTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Add equipment</Text>
            <TextInput
              style={styles.input}
              accessibilityLabel="Equipment name"
              placeholder="Equipment name"
              placeholderTextColor={COLORS.textTertiary}
              value={assetName}
              onChangeText={setAssetName}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
            />
            <Text style={styles.kindLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Equipment type</Text>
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
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                  >
                    {sentence(k)}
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
        </SafeAreaProvider>
      </Modal>

      <Modal visible={!!selectedAsset} transparent animationType="fade" onRequestClose={() => { if (!saving) { setAddOpen(false); setSelectedAsset(null); } }}>
        <SafeAreaProvider>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalWrap}
        >
          <ScrollView style={styles.modalCard} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.modalTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Check out {selectedAsset?.name}
            </Text>
            <Text style={styles.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>Choose the job that needs this equipment.</Text>
            <View style={styles.tabs}>
              {(['booking', 'weddingEvent'] as const).map(type => (
                <TouchableOpacity key={type} accessibilityRole="tab" accessibilityState={{ selected: jobType === type }}
                  style={[styles.tab, jobType === type && styles.tabActive]}
                  onPress={() => { setJobType(type); setJobId(''); setWeddingId(''); setJobSearch(''); }}>
                  <Text style={[styles.tabText, jobType === type && styles.tabTextActive]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{type === 'booking' ? 'Booking' : 'Wedding'}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.searchWrap}>
              <Ionicons name="search" size={18} color={COLORS.textTertiary} />
              <TextInput accessibilityLabel="Search jobs" style={styles.searchInput} placeholder="Search by customer or couple"
                placeholderTextColor={COLORS.textTertiary} value={jobSearch} onChangeText={setJobSearch} autoCorrect={false} maxFontSizeMultiplier={MAX_FONT_SCALE} />
            </View>
            {projects.isLoading ? <ActivityIndicator color={COLORS.accent} /> : projects.error ? (
              <OutlineButton title="Try loading jobs again" onPress={() => { void projects.refetch(); }} />
            ) : (
              <ScrollView style={styles.choices} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {visibleJobChoices.map(j => {
                  const selected = jobType === 'booking' ? jobId === j.id : weddingId === j.id;
                  return <TouchableOpacity key={j.id} accessibilityRole="radio" accessibilityState={{ selected }}
                    style={[styles.choice, selected && styles.choiceActive]}
                    onPress={() => { if (jobType === 'booking') setJobId(j.id); else { setWeddingId(j.id); setJobId(''); } }}>
                    <Text style={styles.choiceText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{j.label}</Text>
                    {selected ? <Ionicons name="checkmark-circle" size={20} color={COLORS.accent} /> : null}
                  </TouchableOpacity>;
                })}
                {!visibleJobChoices.length && <Text style={styles.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>No matching jobs. Try another name.</Text>}
              </ScrollView>
            )}
            {jobType === 'weddingEvent' && !!weddingId && <>
              <Text style={styles.kindLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Choose the function</Text>
              {functions.isLoading ? <ActivityIndicator color={COLORS.accent} /> : functions.error ? (
                <OutlineButton title="Try loading functions again" onPress={() => { void functions.refetch(); }} />
              ) : <ScrollView style={styles.choices} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {(functions.data || []).map(f => <TouchableOpacity key={f.id} accessibilityRole="radio" accessibilityState={{ selected: jobId === f.id }}
                  style={[styles.choice, jobId === f.id && styles.choiceActive]} onPress={() => setJobId(f.id)}>
                  <Text style={styles.choiceText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{f.label}</Text>
                  {jobId === f.id ? <Ionicons name="checkmark-circle" size={20} color={COLORS.accent} /> : null}
                </TouchableOpacity>)}
                {!functions.data?.length && <Text style={styles.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>No functions have been added to this wedding.</Text>}
              </ScrollView>}
            </>}
            <TextInput accessibilityLabel="Checkout notes" style={styles.input} placeholder="Notes (optional)" multiline
              placeholderTextColor={COLORS.textTertiary} value={checkoutNote} onChangeText={setCheckoutNote} maxFontSizeMultiplier={MAX_FONT_SCALE} />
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
        </SafeAreaProvider>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  toolbar: { paddingHorizontal: 20, marginBottom: 4 },
  tabs: { flexDirection: 'row', backgroundColor: COLORS.bgCard, borderRadius: RADIUS.md, padding: 4, gap: 4, marginBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border },
  tab: { flex: 1, minHeight: 44, paddingHorizontal: 8, borderRadius: RADIUS.sm, justifyContent: 'center', alignItems: 'center' },
  tabActive: { backgroundColor: COLORS.bgElevatedHi },
  tabText: { color: COLORS.textSecondary, fontFamily: FONTS.bodyMedium, fontSize: 15 },
  tabTextActive: { color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold },
  searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, backgroundColor: COLORS.bgInput, borderRadius: RADIUS.md, paddingHorizontal: 14, marginBottom: 14 },
  searchInput: { flex: 1, paddingVertical: 14, fontSize: 16, fontFamily: FONTS.body, color: COLORS.textPrimary },
  choices: { maxHeight: 200, marginBottom: 12 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, minHeight: 52, borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border, backgroundColor: COLORS.bgCard, borderRadius: RADIUS.md, marginBottom: 8 },
  choiceActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentBgSofter },
  choiceText: { flex: 1, color: COLORS.textPrimary, fontFamily: FONTS.bodyMedium, fontSize: 15.5, lineHeight: 21 },
  modalContent: { padding: 20 },
  scroll: { paddingHorizontal: 20, paddingBottom: 110 },
  sectionHead: {
    gap: 12,
    marginTop: 8,
    marginBottom: 16,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginTop: 8,
    marginBottom: 12,
  },
  sectionLabel: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  sectionCount: {
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 12,
  },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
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
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  meta: {
    marginTop: 4,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  statusPill: {
    borderRadius: RADIUS.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: COLORS.statusInProgressBg,
  },
  statusPillOut: { backgroundColor: COLORS.statusPendingBg },
  statusPillText: {
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.statusInProgress,
  },
  statusPillTextOut: { color: COLORS.statusPending },
  actions: { flexDirection: 'row', marginTop: 14, gap: 8 },
  emptyLine: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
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
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    maxHeight: '85%',
    flexGrow: 0,
  },
  modalTitle: {
    fontSize: 21,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
    marginBottom: 14,
  },
  hint: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginBottom: 12,
    lineHeight: 20,
  },
  input: {
    backgroundColor: COLORS.bgInput,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 52,
    fontSize: 16,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    marginBottom: 14,
  },
  kindLabel: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  kindRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 18,
  },
  kindChip: {
    borderRadius: RADIUS.full,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  kindChipActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentBg,
  },
  kindChipText: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
  },
  kindChipTextActive: { color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold },
});
