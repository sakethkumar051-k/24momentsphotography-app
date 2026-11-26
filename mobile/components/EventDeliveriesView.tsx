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
import { callFn, userErrorMessage } from '../lib/callFn';
import { db } from '../lib/firebase';
import { OutlineButton } from './ui';
import PhotoGallery from './PhotoGallery';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../constants';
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

  if (loadError) return <View style={styles.wrap}><Text style={styles.selectingHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>Could not load your photos and videos.</Text><OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} /></View>;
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
      const msg = userErrorMessage(err, 'Could not submit');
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
            accessibilityRole="button"
            accessibilityLabel="Cancel selection"
          >
            <Text style={styles.selectBtnGhostText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.selectBtn,
              styles.selectBtnPrimary,
              (submittingSelection || draftSelection.size === 0) && styles.selectBtnDisabled,
            ]}
            onPress={submit}
            disabled={submittingSelection || draftSelection.size === 0}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityState={{ disabled: submittingSelection || draftSelection.size === 0, busy: submittingSelection }}
          >
            <Text style={styles.selectBtnPrimaryText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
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
        <Text style={styles.label} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Photos and videos</Text>
        {photos.length > 0 && !selectMode && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              setSelectMode(true);
              setDraftSelection(new Set(delivery.selectedPhotoUrls ?? []));
            }}
            style={styles.selectModeBtn}
            accessibilityRole="button"
          >
            <Ionicons name="checkmark-circle-outline" size={17} color={COLORS.accent} />
            <Text style={styles.selectModeText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {submittedSelection.size > 0 ? 'Edit selection' : 'Select for album'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {submittedSelection.size > 0 && !selectMode && (
        <View style={styles.submittedRow}>
          <Ionicons name="checkmark-circle" size={17} color={COLORS.success} />
          <Text style={styles.submittedHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {submittedSelection.size} photo
            {submittedSelection.size === 1 ? '' : 's'} sent for the album
          </Text>
        </View>
      )}

      {selectMode && (
        <Text style={styles.selectingHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Tap each photo you want in your album. Selected:{' '}
          <Text style={{ color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold }}>{draftSelection.size}</Text>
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
              accessibilityRole="button"
              accessibilityLabel={`Open video ${idx + 1}`}
              onPress={() => { void Linking.openURL(url).catch(() => Alert.alert('Could not open video', 'Please try again or ask the studio for help.')); }}
            >
              <View style={styles.videoIcon}>
                <Ionicons name="play" size={18} color={COLORS.textPrimary} />
              </View>
              <Text style={styles.videoLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                Video {idx + 1}
              </Text>
              <Ionicons
                name="open-outline"
                size={17}
                color={COLORS.textTertiary}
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
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  label: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    fontSize: 15,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  selectModeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: COLORS.accentBg,
  },
  selectModeText: {
    fontSize: 14,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
  },
  submittedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  submittedHint: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.success,
  },
  selectingHint: {
    marginBottom: 10,
    fontSize: 14.5,
    lineHeight: 21,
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
    minHeight: 52,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectBtnGhost: {
    backgroundColor: COLORS.bgElevated,
  },
  selectBtnGhostText: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    fontSize: 16,
  },
  selectBtnPrimary: {
    backgroundColor: COLORS.accent,
  },
  selectBtnDisabled: {
    opacity: 0.45,
  },
  selectBtnPrimaryText: {
    fontFamily: FONTS.bodySemiBold,
    color: '#17130A',
    fontSize: 16,
  },
  videoList: {
    marginTop: 12,
    gap: 8,
  },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgElevated,
  },
  videoIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevatedHi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoLabel: {
    flex: 1,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    fontSize: 15.5,
  },
});
