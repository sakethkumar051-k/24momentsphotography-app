import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  Dimensions,
  Linking,
  FlatList,
  Modal,
  Platform,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { callFn } from '../lib/callFn';
import { db } from '../lib/firebase';
import { OutlineButton } from './ui';
import { COLORS, FONTS } from '../constants';
import type { DeliveryDocument } from '../types';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const THUMB = (SCREEN_WIDTH - 40 - 32 - 6) / 3;

interface Props {
  parentId: string;
  weddingId: string;
}

export default function EventDeliveriesView({ parentId, weddingId }: Props) {
  const [delivery, setDelivery] = useState<DeliveryDocument | null>(null);
  const [viewer, setViewer] = useState<{ index: number } | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [draftSelection, setDraftSelection] = useState<Set<string>>(new Set());
  const [submittingSelection, setSubmittingSelection] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setDelivery(null);
    setViewer(null);
    setSelectMode(false);
    setLoadError(false);
    const q = query(
      collection(db, 'deliveries'),
      where('parentId', '==', parentId),
      where('weddingId', '==', weddingId),
      where('released', '==', true),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setLoadError(false);
        if (snap.empty) {
          setDelivery(null);
          return;
        }
        const d = snap.docs[0];
        const data = { id: d.id, ...d.data() } as DeliveryDocument;
        setDelivery(data);
        setViewer(null);

      },
      () => {
        setLoadError(true);
      },
    );
    return () => unsub();
  }, [parentId, weddingId, retry]);

  useEffect(() => {
    if (!selectMode) setDraftSelection(new Set(delivery?.selectedPhotoUrls ?? []));
  }, [delivery, selectMode]);

  // Hooks must run unconditionally: this component mounts with `delivery`
  // still null and the snapshot listener fills it in later, so a memo placed
  // after the null-check below would change hook count between renders and
  // crash React.
  const submittedSelection = useMemo(
    () => new Set(delivery?.selectedPhotoUrls ?? []),
    [delivery?.selectedPhotoUrls],
  );

  if (loadError) return <View style={styles.wrap}><Text style={styles.selectingHint}>Could not load your photos and videos.</Text><OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} /></View>;
  if (!delivery) return null;

  const photos = delivery.photoUrls ?? [];
  const videos = delivery.videoUrls ?? [];

  function toggle(url: string) {
    setDraftSelection((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });
  }

  async function submit() {
    if (!delivery || submittingSelection || draftSelection.size === 0) return;
    setSubmittingSelection(true);
    try {
      await callFn('submitPhotoSelection', {
        deliveryId: delivery.id,
        selectedPhotoUrls: Array.from(draftSelection),
      });
      setSelectMode(false);
      Alert.alert(
        'Selection submitted',
        `${draftSelection.size} photo${draftSelection.size === 1 ? '' : 's'} sent to the studio.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not submit';
      Alert.alert('Error', msg);
    } finally {
      setSubmittingSelection(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <Text style={styles.label}>DELIVERABLES</Text>
        {photos.length > 0 && !selectMode && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              setSelectMode(true);
              setDraftSelection(new Set(delivery.selectedPhotoUrls ?? []));
            }}
            style={styles.selectModeBtn}
          >
            <Ionicons name="checkmark-circle-outline" size={14} color={COLORS.accent} />
            <Text style={styles.selectModeText}>
              {submittedSelection.size > 0 ? 'Edit selection' : 'Select for album'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {submittedSelection.size > 0 && !selectMode && (
        <Text style={styles.submittedHint}>
          ✓ {submittedSelection.size} photo
          {submittedSelection.size === 1 ? '' : 's'} sent for the album
        </Text>
      )}

      {selectMode && (
        <Text style={styles.selectingHint}>
          Tap each photo you want in your album. Selected:{' '}
          <Text style={{ color: COLORS.accent }}>{draftSelection.size}</Text>
        </Text>
      )}

      {photos.length > 0 && (
        <View style={styles.grid}>
          {photos.map((url, idx) => {
            const inDraft = draftSelection.has(url);
            return (
              <TouchableOpacity
                key={idx}
                disabled={submittingSelection}
                accessibilityRole="button"
                accessibilityLabel={`${selectMode ? (inDraft ? 'Deselect' : 'Select') : 'View'} photo ${idx + 1}`}
                accessibilityState={{ selected: selectMode && inDraft, disabled: submittingSelection }}
                activeOpacity={0.85}
                onPress={() => {
                  if (selectMode) toggle(url);
                  else setViewer({ index: idx });
                }}
                onLongPress={() => {
                  if (!selectMode) {
                    setSelectMode(true);
                    setDraftSelection((prev) => {
                      const next = new Set(prev);
                      next.add(url);
                      return next;
                    });
                  }
                }}
              >
                <Image source={{ uri: url }} style={styles.thumb} />
                {selectMode && (
                  <View
                    style={[
                      styles.thumbCheck,
                      inDraft && styles.thumbCheckActive,
                    ]}
                  >
                    {inDraft && (
                      <Ionicons name="checkmark" size={14} color="#0A0A0F" />
                    )}
                  </View>
                )}
                {!selectMode && submittedSelection.has(url) && (
                  <View style={styles.thumbAlbumBadge}>
                    <Ionicons name="book" size={10} color="#0A0A0F" />
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {selectMode && (
        <View style={styles.selectActions}>
          <TouchableOpacity
            style={[styles.selectBtn, styles.selectBtnGhost]}
            onPress={() => {
              setSelectMode(false);
              setDraftSelection(new Set(delivery.selectedPhotoUrls ?? []));
            }}
            disabled={submittingSelection}
            activeOpacity={0.85}
          >
            <Text style={styles.selectBtnGhostText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.selectBtn, styles.selectBtnPrimary]}
            onPress={submit}
            disabled={submittingSelection || draftSelection.size === 0}
            activeOpacity={0.85}
          >
            <Text style={styles.selectBtnPrimaryText}>
              {submittingSelection
                ? 'Submitting…'
                : `Submit (${draftSelection.size})`}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {videos.length > 0 && (
        <View style={styles.videoList}>
          {videos.map((url, idx) => (
            <TouchableOpacity
              key={idx}
              style={styles.videoRow}
              activeOpacity={0.85}
              onPress={() => { void Linking.openURL(url).catch(() => Alert.alert('Could not open video', 'Please try again or ask the studio for help.')); }}
            >
              <Ionicons name="play-circle" size={20} color={COLORS.accent} />
              <Text style={styles.videoLabel}>
                Video {idx + 1}
              </Text>
              <Ionicons
                name="open-outline"
                size={14}
                color={COLORS.textSecondary}
              />
            </TouchableOpacity>
          ))}
        </View>
      )}

      <Modal
        visible={viewer !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setViewer(null)}
      >
        <View style={styles.viewerWrap}>
          <SafeAreaView style={styles.viewerHeader}>
            <TouchableOpacity
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              onPress={() => setViewer(null)}
            >
              <Ionicons name="close" size={28} color="white" />
            </TouchableOpacity>
            <Text style={styles.viewerCount}>
              {viewer ? `${viewer.index + 1} / ${photos.length}` : ''}
            </Text>
            <View style={{ width: 28 }} />
          </SafeAreaView>
          {viewer !== null && <FlatList
            key={`${delivery.id}:viewer`}
            data={photos}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={viewer?.index ?? 0}
            getItemLayout={(_, i) => ({
              length: SCREEN_WIDTH,
              offset: SCREEN_WIDTH * i,
              index: i,
            })}
            onMomentumScrollEnd={(e) => {
              const i = Math.floor(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
              setViewer({ index: i });
            }}
            renderItem={({ item }) => (
              <View style={styles.viewerPage}>
                <Image
                  source={{ uri: item }}
                  style={styles.viewerImage}
                  resizeMode="contain"
                />
              </View>
            )}
            keyExtractor={(_, i) => String(i)}
          />}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  label: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    letterSpacing: 1.2,
    fontSize: 10,
    marginBottom: 10,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectModeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.3)',
    backgroundColor: 'rgba(201,168,76,0.06)',
  },
  selectModeText: {
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  submittedHint: {
    marginBottom: 8,
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    color: '#10B981',
  },
  selectingHint: {
    marginBottom: 8,
    fontSize: 12,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 3,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: 6,
  },
  thumbCheck: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  thumbCheckActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  thumbAlbumBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.accent,
  },
  selectActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  selectBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  selectBtnGhost: {
    borderColor: COLORS.border,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  selectBtnGhostText: {
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
    fontSize: 13,
  },
  selectBtnPrimary: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accent,
  },
  selectBtnPrimaryText: {
    fontFamily: FONTS.bodySemiBold,
    color: '#0A0A0F',
    fontSize: 13,
  },
  videoList: {
    marginTop: 10,
    gap: 6,
  },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  videoLabel: {
    flex: 1,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
    fontSize: 13,
  },
  viewerWrap: { flex: 1, backgroundColor: '#000' },
  viewerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 20 : 0,
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  viewerCount: {
    color: 'white',
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
  },
  viewerPage: {
    width: SCREEN_WIDTH,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerImage: {
    width: SCREEN_WIDTH,
    height: '100%',
  },
});
