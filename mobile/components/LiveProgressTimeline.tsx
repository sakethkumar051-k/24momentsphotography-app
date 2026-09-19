import React from 'react';
import { View, Text, StyleSheet, Animated, Easing } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants';
import {
  PROGRESS_STAGE_LABELS,
  PROGRESS_STAGE_ORDER,
  type Progress,
  type ProgressStage,
} from '../types';

interface Props {
  progress: Progress | null | undefined;
  /** Hide the 11-row dump — customers only need now + next. */
  compact?: boolean;
}

/**
 * Reassurance-led live tracking, matching BookingDetailV3:
 *   - Hero card up top: pulsing green dot + warm headline + ETA capsule
 *   - "Up next" — three numbered cards, only the active one in gold
 *
 * The customer should feel "we've got you" before they feel "here's the
 * mechanics". Keep this component small and dense.
 */
export default function LiveProgressTimeline({ progress, compact = true }: Props) {
  const currentStage = progress?.stage;
  const idx = currentStage
    ? PROGRESS_STAGE_ORDER.indexOf(currentStage)
    : -1;

  const headline = headlineFor(currentStage);
  const subline = sublineFor(currentStage);
  const etaText = etaFor(currentStage);

  // Up-next: take the next 3 stages from the current one
  const upcoming = PROGRESS_STAGE_ORDER.slice(
    Math.max(0, idx),
    Math.max(0, idx) + 3,
  );

  return (
    <View>
      {/* Reassurance hero */}
      <View style={styles.heroCard}>
        <PulsingDot />
        <Text style={styles.heroTitle}>{headline}</Text>
        <Text style={styles.heroSubtitle}>{subline}</Text>
        {etaText ? (
          <View style={styles.etaCapsule}>
            <Ionicons
              name="hourglass-outline"
              size={12}
              color={COLORS.success}
            />
            <Text style={styles.etaLabel}>STAGE</Text>
            <Text style={styles.etaValue}>
              {idx >= 0 ? `${idx + 1}/${PROGRESS_STAGE_ORDER.length}` : '—'}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Up next */}
      <Text style={styles.eyebrow}>Up next</Text>
      <View style={styles.upNextList}>
        {upcoming.map((stage, i) => {
          const n = String(i + 1).padStart(2, '0');
          const active = i === 0;
          return (
            <View
              key={stage}
              style={[
                styles.upRow,
                active ? styles.upRowActive : styles.upRowDim,
              ]}
            >
              <Text
                style={[
                  styles.upN,
                  { color: active ? COLORS.accent : COLORS.textTertiary },
                ]}
              >
                {n}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.upTitle}>{PROGRESS_STAGE_LABELS[stage]}</Text>
                <Text style={styles.upSub}>{shortFor(stage)}</Text>
              </View>
            </View>
          );
        })}
      </View>

      {!compact && (
        <>
          <Text style={styles.eyebrow}>All stages</Text>
          <View style={styles.timelineList}>
            {PROGRESS_STAGE_ORDER.map((stage, i) => {
              const isDone = idx >= 0 && i < idx;
              const isCurrent = i === idx;
              const isPending = idx < 0 || i > idx;
              return (
                <View key={stage} style={styles.timelineRow}>
                  <View style={styles.timelineRail}>
                    <View
                      style={[
                        styles.timelineDot,
                        isDone && styles.timelineDotDone,
                        isCurrent && styles.timelineDotActive,
                      ]}
                    >
                      {isDone ? (
                        <Ionicons name="checkmark" size={10} color="#0a2316" />
                      ) : null}
                    </View>
                    {i < PROGRESS_STAGE_ORDER.length - 1 ? (
                      <View
                        style={[
                          styles.timelineLine,
                          isDone && styles.timelineLineDone,
                        ]}
                      />
                    ) : null}
                  </View>
                  <View style={styles.timelineBody}>
                    <Text
                      style={[
                        styles.timelineTitle,
                        isPending && { color: COLORS.textTertiary },
                        isCurrent && { color: COLORS.accent },
                      ]}
                    >
                      {PROGRESS_STAGE_LABELS[stage]}
                    </Text>
                    <Text style={styles.timelineSub}>{shortFor(stage)}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
}

function headlineFor(s: ProgressStage | undefined): string {
  if (!s) return 'Your team is being prepared';
  const map: Record<ProgressStage, string> = {
    preparing: 'Your team is being prepared',
    crew_dispatched: 'Your team is on the way',
    on_site: 'Your team is on site',
    shoot_in_progress: 'The shoot is in progress',
    shoot_complete: 'Wrapping up — shoot complete',
    data_first_copy: 'First copy of your data is in',
    data_copied: 'All data is safely backed up',
    sent_to_editing: 'Your photos are with the editors',
    editing: 'Editing is underway',
    review_ready: 'Your photos are ready to review',
    delivered: 'Everything is delivered',
  };
  return map[s];
}

function sublineFor(s: ProgressStage | undefined): string {
  if (!s) return "We'll keep you posted on every step.";
  const map: Record<ProgressStage, string> = {
    preparing: 'Crew, gear, and timing being arranged. Nothing for you to do.',
    crew_dispatched:
      "We're heading to the venue. We'll keep you posted on every step.",
    on_site: 'Setting up gear and scouting angles before we begin.',
    shoot_in_progress:
      'Capturing every moment. We\'ll surface highlights as they come.',
    shoot_complete: 'Final frames are wrapped. Off to backup next.',
    data_first_copy: 'Your raw files are safe. Backups are continuing.',
    data_copied: 'Multiple copies stored and verified.',
    sent_to_editing: 'Selecting the very best frames to refine.',
    editing: 'Each frame is being colour-graded and polished.',
    review_ready: 'Take your time — share feedback when you\'re ready.',
    delivered: 'Photos, videos, and album fully handed over.',
  };
  return map[s];
}

function etaFor(s: ProgressStage | undefined): string | null {
  if (!s) return null;
  return 'live';
}

function shortFor(s: ProgressStage): string {
  const map: Record<ProgressStage, string> = {
    preparing: 'Behind the scenes',
    crew_dispatched: 'Heading to your venue',
    on_site: 'Setting up gear',
    shoot_in_progress: 'Capturing the day',
    shoot_complete: 'Wrapping it up',
    data_first_copy: 'First backup landing',
    data_copied: 'All data secured',
    sent_to_editing: 'Hand-off to editors',
    editing: 'Colour, grade, polish',
    review_ready: 'Your turn to see it',
    delivered: 'Everything in your hands',
  };
  return map[s];
}

function PulsingDot() {
  const ring = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(ring, {
        toValue: 1,
        duration: 2000,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [ring]);

  const scale = ring.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.6],
  });
  const opacity = ring.interpolate({
    inputRange: [0, 1],
    outputRange: [0.5, 0],
  });

  return (
    <View style={styles.pulseWrap}>
      <Animated.View
        style={[
          styles.pulseRing,
          { transform: [{ scale }], opacity },
        ]}
      />
      <View style={styles.pulseCore}>
        <Ionicons name="car-outline" size={14} color="#0a2316" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    padding: 20,
    borderRadius: 20,
    backgroundColor: COLORS.successBg,
    borderWidth: 1,
    borderColor: 'rgba(62,157,124,0.25)',
    alignItems: 'center',
  },
  pulseWrap: {
    width: 56,
    height: 56,
    marginBottom: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.success,
  },
  pulseCore: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: 18,
    color: COLORS.success,
    textAlign: 'center',
  },
  heroSubtitle: {
    marginTop: 6,
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 240,
    fontFamily: FONTS.body,
  },
  etaCapsule: {
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  etaLabel: {
    fontSize: 11,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    letterSpacing: 0.5,
  },
  etaValue: {
    fontFamily: FONTS.headingMedium,
    fontSize: 13,
    color: COLORS.success,
  },

  eyebrow: {
    marginTop: 22,
    fontSize: 10,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
  },
  upNextList: {
    marginTop: 12,
    gap: 8,
  },
  upRow: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
  },
  upRowActive: {
    backgroundColor: COLORS.accentBg,
    borderColor: 'rgba(201,168,76,0.25)',
  },
  upRowDim: {
    backgroundColor: COLORS.bgCard,
    borderColor: COLORS.border,
  },
  upN: {
    fontFamily: FONTS.heading,
    fontSize: 14,
    letterSpacing: 0.5,
  },
  upTitle: {
    fontSize: 12.5,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  upSub: {
    fontSize: 10.5,
    color: COLORS.textSecondary,
    marginTop: 2,
    fontFamily: FONTS.body,
  },

  timelineList: {
    marginTop: 12,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  timelineRail: {
    width: 18,
    alignItems: 'center',
  },
  timelineDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineDotDone: {
    backgroundColor: COLORS.success,
    borderColor: COLORS.success,
  },
  timelineDotActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  timelineLine: {
    flex: 1,
    width: 1,
    minHeight: 28,
    backgroundColor: COLORS.border,
    marginTop: 2,
  },
  timelineLineDone: {
    backgroundColor: COLORS.success,
  },
  timelineBody: {
    flex: 1,
    paddingBottom: 14,
    paddingTop: 0,
  },
  timelineTitle: {
    fontSize: 12.5,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  timelineSub: {
    marginTop: 2,
    fontSize: 10.5,
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
  },
});
