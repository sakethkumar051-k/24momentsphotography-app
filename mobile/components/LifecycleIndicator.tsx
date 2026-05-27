import React from 'react';
import { View, Text, StyleSheet, Linking, TouchableOpacity } from 'react-native';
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

      <View style={styles.row}>
        {order.map((stage, i) => {
          const completed = i < currentIdx;
          const active = i === currentIdx;
          const future = i > currentIdx && !isReturned;
          return (
            <React.Fragment key={stage}>
              <View style={styles.stepCol}>
                <View
                  style={[
                    styles.dot,
                    completed && styles.dotDone,
                    active && styles.dotActive,
                    future && styles.dotFuture,
                  ]}
                />
                <Text
                  style={[
                    styles.label,
                    (active || completed) && styles.labelActive,
                  ]}
                  numberOfLines={2}
                >
                  {(labels as Record<string, string>)[stage]}
                </Text>
              </View>
              {i < order.length - 1 && (
                <View
                  style={[
                    styles.line,
                    (completed || active) && styles.lineDone,
                  ]}
                />
              )}
            </React.Fragment>
          );
        })}
      </View>

      {isReturned && (
        <Text style={styles.returnedHint}>
          Disk has been returned to studio.
        </Text>
      )}

      {lifecycle?.trackingNumber ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() =>
            Linking.openURL(
              `https://www.google.com/search?q=track+${encodeURIComponent(lifecycle.trackingNumber!)}`,
            )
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
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  stepCol: {
    width: 64,
    alignItems: 'center',
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    backgroundColor: 'transparent',
    borderColor: '#3A3A4A',
  },
  dotDone: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  dotActive: {
    backgroundColor: 'rgba(201,168,76,0.25)',
    borderColor: COLORS.accent,
  },
  dotFuture: {},
  label: {
    marginTop: 6,
    fontSize: 9,
    color: '#5A5A6A',
    fontFamily: FONTS.body,
    textAlign: 'center',
    lineHeight: 12,
  },
  labelActive: { color: COLORS.textPrimary },
  line: {
    flex: 1,
    height: 2,
    backgroundColor: '#2A2A3A',
    marginTop: 6,
  },
  lineDone: { backgroundColor: COLORS.accent },
  returnedHint: {
    marginTop: 10,
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
  },
  trackingLink: {
    marginTop: 8,
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
});
