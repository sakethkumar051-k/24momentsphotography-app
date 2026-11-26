import React, { useState } from 'react';
import { View, Text, StyleSheet, Linking, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, MAX_FONT_SCALE } from '../constants';
import ProgressBar from './ui/ProgressBar';
import {
  ALBUM_STAGE_LABELS,
  ALBUM_STAGE_ORDER,
  DISK_DELIVERY_STAGE_LABELS,
  DISK_DELIVERY_STAGE_ORDER,
  type AlbumLifecycle,
  type DiskDeliveryLifecycle,
} from '../types';

type Track = 'album' | 'diskDelivery';

interface Props {
  track: Track;
  lifecycle: AlbumLifecycle | DiskDeliveryLifecycle | null | undefined;
}

export default function LifecycleIndicator({ track, lifecycle }: Props) {
  const [expanded, setExpanded] = useState(false);
  const order =
    track === 'album' ? ALBUM_STAGE_ORDER : DISK_DELIVERY_STAGE_ORDER;
  const labels =
    track === 'album' ? ALBUM_STAGE_LABELS : DISK_DELIVERY_STAGE_LABELS;
  const currentIdx = lifecycle
    ? order.indexOf(lifecycle.stage as never)
    : -1;
  const isReturned = lifecycle?.stage === 'returned';

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <View style={styles.iconTile}>
          <Ionicons
            name={track === 'album' ? 'book-outline' : 'server-outline'}
            size={18}
            color={COLORS.textPrimary}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {track === 'album' ? 'Album' : 'Hard disk delivery'}
          </Text>
          <Text style={styles.currentLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {(labels as Record<string, string>)[lifecycle?.stage ?? ''] || 'Not started'}
          </Text>
        </View>
      </View>

      <ProgressBar
        step={Math.max(0, currentIdx + 1)}
        total={order.length}
        hideCaption
        style={styles.progress}
      />
      {!isReturned && currentIdx >= 0 && currentIdx < order.length - 1 && (
        <Text style={styles.nextLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Next: {(labels as Record<string, string>)[order[currentIdx + 1]]}
        </Text>
      )}
      <TouchableOpacity
        onPress={() => setExpanded(value => !value)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${expanded ? 'Hide' : 'Show'} ${track === 'album' ? 'album' : 'disk delivery'} stages`}
        activeOpacity={0.7}
        style={styles.detailsButton}
      >
        <Text style={styles.detailsText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{expanded ? 'Hide stages' : 'View all stages'}</Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={COLORS.accent} />
      </TouchableOpacity>
      {expanded && order.map((stage, index) => (
        <View key={stage} style={styles.stageRow}>
          <Ionicons
            name={index < currentIdx ? 'checkmark-circle' : index === currentIdx ? 'radio-button-on' : 'ellipse-outline'}
            size={18}
            color={index <= currentIdx ? COLORS.accent : COLORS.textSecondary}
          />
          <Text style={[styles.stageLabel, index === currentIdx && styles.activeLabel]}>
            {(labels as Record<string, string>)[stage]}
          </Text>
        </View>
      ))}

      {isReturned && (
        <Text style={styles.returnedHint}>
          Disk has been returned to studio.
        </Text>
      )}

      {lifecycle?.trackingNumber ? (
        <TouchableOpacity
          activeOpacity={0.85}
          accessibilityRole="link"
          accessibilityLabel={`Track delivery ${lifecycle.trackingNumber}`}
          onPress={() =>
            void Linking.openURL(
              `https://www.google.com/search?q=track+${encodeURIComponent(lifecycle.trackingNumber!)}`,
            ).catch(() => Alert.alert('Could not open tracking', 'Please try again or contact the studio.'))
          }
        >
          <Text style={styles.trackingLink}>
            <Ionicons name="link" size={14} color={COLORS.accent} /> Tracking #{lifecycle.trackingNumber}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {},
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 13.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  currentLabel: { color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold, fontSize: 16, lineHeight: 22, marginTop: 1 },
  progress: { marginTop: 14, marginBottom: 10 },
  nextLabel: { color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 14, lineHeight: 20 },
  detailsButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingVertical: 8 },
  detailsText: { color: COLORS.accent, fontFamily: FONTS.bodySemiBold, fontSize: 14.5 },
  stageRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  stageLabel: { flex: 1, color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 14.5, lineHeight: 20 },
  activeLabel: { color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold },
  returnedHint: {
    marginTop: 10,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  trackingLink: {
    paddingVertical: 14,
    fontSize: 14.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
  },
});
