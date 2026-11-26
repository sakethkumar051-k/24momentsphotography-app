import React from 'react';
import { View, Text, StyleSheet, Animated, Easing } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../constants';
import ProgressBar from './ui/ProgressBar';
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
 * Reassurance-led live tracking:
 *   - Status card up top: pulsing green dot + warm headline + thin progress bar
 *   - "Up next" — three numbered rows, only the current one tinted gold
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
      {/* Reassurance card */}
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <PulsingDot />
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{headline}</Text>
            <Text style={styles.heroSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{subline}</Text>
          </View>
        </View>
        {etaText && idx >= 0 ? (
          <ProgressBar
            step={idx + 1}
            total={PROGRESS_STAGE_ORDER.length}
            label={PROGRESS_STAGE_LABELS[PROGRESS_STAGE_ORDER[idx]]}
            color={COLORS.success}
            style={styles.heroProgress}
          />
        ) : null}
      </View>

      {/* Up next */}
      <Text style={styles.eyebrow} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Up next</Text>
      <View style={styles.upNextList}>
        {upcoming.map((stage, i) => {
          const active = i === 0;
          return (
            <View
              key={stage}
              style={[
                styles.upRow,
                active ? styles.upRowActive : styles.upRowDim,
              ]}
            >
              <View style={[styles.upBadge, active && styles.upBadgeActive]}>
                <Text
                  style={[
                    styles.upN,
                    { color: active ? COLORS.accent : COLORS.textSecondary },
                  ]}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                >
                  {i + 1}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.upTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{PROGRESS_STAGE_LABELS[stage]}</Text>
                <Text style={styles.upSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>{shortFor(stage)}</Text>
              </View>
              {active ? (
                <Text style={styles.nowTag} maxFontSizeMultiplier={MAX_FONT_SCALE}>Now</Text>
              ) : null}
            </View>
          );
        })}
      </View>

      {!compact && (
        <>
          <Text style={styles.eyebrow} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>All stages</Text>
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
                        <Ionicons name="checkmark" size={11} color={COLORS.bg} />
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
                        isCurrent && { fontFamily: FONTS.bodySemiBold },
                      ]}
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                    >
                      {PROGRESS_STAGE_LABELS[stage]}
                    </Text>
                    <Text style={styles.timelineSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>{shortFor(stage)}</Text>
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
    review_ready: 'Final checks by the studio',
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
    review_ready: 'The studio is doing a last quality check before delivery.',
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
    review_ready: 'Almost ready',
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
        <View style={styles.pulseInner} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    padding: 16,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.successBg,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  heroProgress: { marginTop: 16 },
  pulseWrap: {
    width: 24,
    height: 24,
    marginTop: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.success,
  },
  pulseCore: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: COLORS.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseInner: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.textPrimary,
  },
  heroTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: 17,
    lineHeight: 23,
    color: COLORS.textPrimary,
  },
  heroSubtitle: {
    marginTop: 4,
    fontSize: 14.5,
    color: COLORS.textSecondary,
    lineHeight: 20,
    fontFamily: FONTS.body,
  },

  eyebrow: {
    marginTop: 20,
    fontSize: 15,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  upNextList: {
    marginTop: 10,
    gap: 8,
  },
  upRow: {
    minHeight: 60,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  upRowActive: {
    backgroundColor: COLORS.accentBg,
  },
  upRowDim: {
    backgroundColor: COLORS.bgElevated,
  },
  upBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.bgElevatedHi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upBadgeActive: {
    backgroundColor: 'rgba(201,168,76,0.18)',
  },
  upN: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 14,
  },
  upTitle: {
    fontSize: 15,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  upSub: {
    fontSize: 13.5,
    color: COLORS.textSecondary,
    marginTop: 2,
    fontFamily: FONTS.body,
  },
  nowTag: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
    color: COLORS.accent,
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
    width: 20,
    alignItems: 'center',
  },
  timelineDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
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
    width: 2,
    minHeight: 30,
    backgroundColor: COLORS.border,
    marginTop: 2,
  },
  timelineLineDone: {
    backgroundColor: COLORS.success,
  },
  timelineBody: {
    flex: 1,
    paddingBottom: 16,
  },
  timelineTitle: {
    fontSize: 15,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  timelineSub: {
    marginTop: 2,
    fontSize: 13.5,
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
  },
});
