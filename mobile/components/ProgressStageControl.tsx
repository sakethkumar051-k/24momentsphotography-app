import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFn, userErrorMessage } from '../lib/callFn';
import {
  COLORS,
  FONTS,
  MAX_FONT_SCALE,
} from '../constants';
import {
  PROGRESS_STAGE_LABELS,
  PROGRESS_STAGE_ORDER,
  type Progress,
  type ProgressStage,
} from '../types';

type Target =
  | { kind: 'booking'; bookingId: string }
  | { kind: 'weddingEvent'; weddingId: string; eventId: string };

interface Props {
  progress?: Progress | null;
  target: Target;
  /** Soft label above the control */
  title?: string;
  /** Restrict which stages may be chosen (crew). Omit for full control (admin). */
  allowedStages?: ProgressStage[];
  /** Shown under the control when the allowed list is restricted. */
  hint?: string;
}

/**
 * Field control for advancing (or jumping) the live progress timeline.
 * Used by assigned crew on job screens and by admin on mobile.
 */
export default function ProgressStageControl({
  progress,
  target,
  title = 'Live progress',
  allowedStages,
  hint,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const current = progress?.stage ?? 'preparing';
  const currentIdx = PROGRESS_STAGE_ORDER.indexOf(current);
  const choices = allowedStages
    ? PROGRESS_STAGE_ORDER.filter(stage => allowedStages.includes(stage))
    : PROGRESS_STAGE_ORDER;
  const nextStage =
    choices.find(stage => PROGRESS_STAGE_ORDER.indexOf(stage) > currentIdx) ?? null;

  async function setStage(stage: ProgressStage) {
    if (stage === current) return;
    setBusy(true);
    try {
      const payload =
        target.kind === 'booking'
          ? { target: 'booking' as const, bookingId: target.bookingId, stage }
          : {
              target: 'weddingEvent' as const,
              weddingId: target.weddingId,
              eventId: target.eventId,
              stage,
            };
      await callFn('setProgressStage', payload);
      setExpanded(false);
    } catch (err) {
      const msg = userErrorMessage(err, 'Could not update stage');
      Alert.alert('Stage update failed', msg);
    } finally {
      setBusy(false);
    }
  }

  function confirmStage(stage: ProgressStage) {
    if (stage === current) return;
    Alert.alert(
      'Advance stage?',
      `Mark as “${PROGRESS_STAGE_LABELS[stage]}”? The customer will be notified.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Update', onPress: () => setStage(stage) },
      ],
    );
  }

  const step = Math.max(0, currentIdx) + 1;
  const total = PROGRESS_STAGE_ORDER.length;
  const pct = Math.min(100, Math.max(0, (step / total) * 100));

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>{title}</Text>
        {busy && <ActivityIndicator size="small" color={COLORS.accent} />}
      </View>
      <View
        style={styles.track}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 1, max: total, now: step }}
        accessibilityLabel={`Step ${step} of ${total}, ${PROGRESS_STAGE_LABELS[current] ?? current}`}
      >
        <View style={[styles.fill, { width: `${pct}%` }]} />
      </View>
      <Text style={styles.stepLine} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Step {step} of {total} · <Text style={styles.currentLabel}>{PROGRESS_STAGE_LABELS[current] ?? current}</Text>
      </Text>

      {nextStage && (
        <TouchableOpacity
          style={[styles.nextBtn, busy && { opacity: 0.6 }]}
          onPress={() => confirmStage(nextStage)}
          accessibilityRole="button"
          accessibilityLabel={`Move to ${PROGRESS_STAGE_LABELS[nextStage]}`}
          disabled={busy}
          activeOpacity={0.85}
        >
          <Ionicons name="arrow-forward" size={18} color={COLORS.textPrimary} />
          <Text style={styles.nextBtnText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Move to {PROGRESS_STAGE_LABELS[nextStage]}
          </Text>
        </TouchableOpacity>
      )}

      {choices.length > 1 && <TouchableOpacity
        onPress={() => setExpanded(value => !value)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={styles.chooseButton}
        activeOpacity={0.7}
      >
        <Text style={styles.chooseText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{expanded ? 'Hide stages' : 'Choose a different stage'}</Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} color={COLORS.textSecondary} size={18} />
      </TouchableOpacity>}
      {expanded && <View style={styles.list}>
        {choices.map((stage, index) => {
          const active = stage === current;
          const past =
            PROGRESS_STAGE_ORDER.indexOf(stage) < currentIdx;
          return (
            <TouchableOpacity
              key={stage}
              disabled={busy || active}
              onPress={() => confirmStage(stage)}
              accessibilityRole="button"
              accessibilityState={{ selected: active, disabled: busy || active }}
              style={[styles.row, index > 0 && styles.rowDivider]}
              activeOpacity={0.7}
            >
              <Ionicons
                name={active ? 'radio-button-on' : past ? 'checkmark-circle' : 'ellipse-outline'}
                size={20}
                color={active ? COLORS.accent : past ? COLORS.success : COLORS.textTertiary}
              />
              <Text
                style={[
                  styles.rowText,
                  active && styles.rowTextActive,
                  past && styles.rowTextPast,
                ]}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
              >
                {PROGRESS_STAGE_LABELS[stage]}
              </Text>
              {active ? <Text style={styles.nowTag} maxFontSizeMultiplier={MAX_FONT_SCALE}>Now</Text> : null}
            </TouchableOpacity>
          );
        })}
      </View>}
      {hint ? <Text style={styles.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    fontFamily: FONTS.headingMedium,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.bgElevated,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.accent,
  },
  stepLine: {
    fontFamily: FONTS.body,
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 10,
    marginBottom: 14,
  },
  currentLabel: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 14,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  nextBtnText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15.5,
    flexShrink: 1,
    textAlign: 'center',
    color: COLORS.textPrimary,
  },
  chooseButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 48, marginTop: 4 },
  chooseText: { fontFamily: FONTS.bodyMedium, fontSize: 15, color: COLORS.textSecondary, flex: 1 },
  hint: { fontFamily: FONTS.body, fontSize: 13.5, color: COLORS.textSecondary, marginTop: 10, lineHeight: 19 },
  list: {
    borderRadius: 14,
    backgroundColor: COLORS.bgElevated,
    marginTop: 4,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  rowText: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  rowTextActive: {
    fontFamily: FONTS.bodySemiBold,
  },
  rowTextPast: {
    color: COLORS.textSecondary,
  },
  nowTag: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
    color: COLORS.accent,
  },
});
