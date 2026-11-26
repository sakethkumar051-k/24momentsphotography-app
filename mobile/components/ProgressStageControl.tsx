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
import { callFn } from '../lib/callFn';
import {
  COLORS,
  FONTS,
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
  title = 'LIVE STAGES',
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
      const msg = err instanceof Error ? err.message : 'Could not update stage';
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

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.currentRow}>
        <View style={styles.currentDot} />
        <Text style={styles.currentLabel}>
          {PROGRESS_STAGE_LABELS[current] ?? current}
        </Text>
        {busy && <ActivityIndicator size="small" color={COLORS.accent} />}
      </View>

      {nextStage && (
        <TouchableOpacity
          style={styles.nextBtn}
          onPress={() => confirmStage(nextStage)}
          accessibilityRole="button"
          disabled={busy}
          activeOpacity={0.85}
        >
          <Ionicons name="arrow-forward-circle" size={18} color="#1a1408" />
          <Text style={styles.nextBtnText}>
            Advance to {PROGRESS_STAGE_LABELS[nextStage]}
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
        <Text style={styles.chooseText}>{expanded ? 'Close stage options' : 'Choose a different stage'}</Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} color={COLORS.accent} size={16} />
      </TouchableOpacity>}
      {expanded && <View style={styles.chipRow}>
        {choices.map((stage) => {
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
              style={[
                styles.chip,
                active && styles.chipActive,
                past && styles.chipPast,
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  active && styles.chipTextActive,
                  past && styles.chipTextPast,
                ]}
              >
                {PROGRESS_STAGE_LABELS[stage]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  title: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 10,
    letterSpacing: 1.2,
    color: COLORS.textSecondary,
    marginBottom: 10,
  },
  currentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  currentDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.accent,
  },
  currentLabel: {
    flex: 1,
    fontFamily: FONTS.headingMedium,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  nextBtnText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13,
    flexShrink: 1,
    textAlign: 'center',
    color: '#1a1408',
  },
  chooseButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44 },
  hint: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.textSecondary, marginTop: 10, lineHeight: 17 },
  chooseText: { fontFamily: FONTS.bodyMedium, fontSize: 13, color: COLORS.accent, flex: 1 },
  chipRow: { gap: 8, paddingTop: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  chipActive: {
    borderColor: COLORS.accent,
    backgroundColor: 'rgba(201,168,76,0.15)',
  },
  chipPast: {
    borderColor: 'rgba(62,157,124,0.35)',
  },
  chipText: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  chipTextActive: {
    color: COLORS.accent,
    fontFamily: FONTS.bodySemiBold,
  },
  chipTextPast: {
    color: COLORS.success,
  },
});
