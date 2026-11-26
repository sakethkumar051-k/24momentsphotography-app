import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { callFn } from '../lib/callFn';
import { db } from '../lib/firebase';
import { OutlineButton } from './ui';
import PhotoGallery from './PhotoGallery';
import { COLORS, FONTS } from '../constants';
import type { DeliveryDocument } from '../types';


interface Props {
  parentId: string;
  weddingId: string;
}

export default function EventDeliveriesView({ parentId, weddingId }: Props) {
  const [delivery, setDelivery] = useState<DeliveryDocument | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [draftSelection, setDraftSelection] = useState<Set<string>>(new Set());
  const [submittingSelection, setSubmittingSelection] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setDelivery(null);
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

  const selectionActions = selectMode ? (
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
      ) : null;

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
        <PhotoGallery
          urls={photos}
          selectMode={selectMode}
          selected={draftSelection}
          badged={submittedSelection}
          disabled={submittingSelection}
          onToggle={toggle}
          onLongPress={(url) => {
            if (!selectMode) {
              setSelectMode(true);
              setDraftSelection((prev) => {
                const next = new Set(prev);
                next.add(url);
                return next;
              });
            }
          }}
          selectionFooter={selectionActions}
        />
      )}

      {selectionActions}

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
});
