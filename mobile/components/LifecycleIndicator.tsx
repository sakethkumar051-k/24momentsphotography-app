import React, { useState } from 'react';
import { View, Text, StyleSheet, Linking, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants';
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
        <Ionicons
          name={track === 'album' ? 'book-outline' : 'server-outline'}
          size={14}
          color={COLORS.accent}
        />
        <Text style={styles.title}>
          {track === 'album' ? 'Album' : 'Hard disk delivery'}
        </Text>
      </View>

      <Text style={styles.currentLabel}>
        {(labels as Record<string, string>)[lifecycle?.stage ?? ''] || 'Not started'}
      </Text>
      <View style={styles.progress} accessibilityLabel={`Stage ${Math.max(0, currentIdx + 1)} of ${order.length}`}>
        {order.map((stage, index) => (
          <View key={stage} style={[styles.segment, index <= currentIdx && styles.segmentDone]} />
        ))}
      </View>
      {!isReturned && currentIdx >= 0 && currentIdx < order.length - 1 && (
        <Text style={styles.nextLabel}>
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
        <Text style={styles.detailsText}>{expanded ? 'Hide stages' : 'View all stages'}</Text>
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
            <Ionicons name="link" size={11} color={COLORS.accent} /> Tracking #{lifecycle.trackingNumber}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 4 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  title: {
    fontSize: 12,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    letterSpacing: 0.5,
  },
  currentLabel: { color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold, fontSize: 15, lineHeight: 22 },
  progress: { flexDirection: 'row', gap: 4, marginTop: 12, marginBottom: 10 },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: COLORS.border },
  segmentDone: { backgroundColor: COLORS.accent },
  nextLabel: { color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 13, lineHeight: 20 },
  detailsButton: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 8 },
  detailsText: { color: COLORS.accent, fontFamily: FONTS.bodyMedium, fontSize: 13 },
  stageRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  stageLabel: { flex: 1, color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 13, lineHeight: 20 },
  activeLabel: { color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold },
  returnedHint: {
    marginTop: 10,
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
  },
  trackingLink: {
    paddingVertical: 12,
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
});
