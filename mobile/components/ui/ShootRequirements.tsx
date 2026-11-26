import React from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../../constants';
import { servicesFor, SERVICE_LABELS, type ServiceRequirements, type CoverageSide } from '../../lib/shoot-catalogue';

const SIDES = [undefined, 'bride', 'groom', 'both'] as const;

export default function ShootRequirements({type, value, onChange, side, onSideChange}: { type: string; value: ServiceRequirements; onChange: (v: ServiceRequirements)=>void; side?: CoverageSide; onSideChange?: (v: CoverageSide | undefined)=>void }) {
  const services = Array.from(new Set([...servicesFor(type), ...Object.keys(value) as (keyof ServiceRequirements)[]]));
  return (
    <View style={styles.wrap}>
      <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>Services requested</Text>
      <Text style={styles.help} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Choose quantities (0–99). Pricing is agreed in your quotation.
      </Text>

      {onSideChange && (
        <View style={styles.sides}>
          {SIDES.map((s) => {
            const selected = side === s;
            return (
              <Pressable
                key={s ?? 'unspecified'}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => onSideChange(s)}
                style={[styles.pill, selected && styles.pillSelected]}
              >
                <Text
                  style={[styles.pillText, selected && styles.pillTextSelected]}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                >
                  {s ? s[0].toUpperCase() + s.slice(1) : 'Not specified'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={styles.card}>
        {services.map((s, index) => {
          const qty = value[s] ?? 0;
          return (
            <View key={s} style={[styles.row, index > 0 && styles.rowDivider]}>
              <Text style={styles.rowLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{SERVICE_LABELS[s]}</Text>
              <View style={styles.stepper}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Decrease ${SERVICE_LABELS[s]}`}
                  onPress={() => onChange({ ...value, [s]: Math.max(0, qty - 1) })}
                  style={styles.stepBtn}
                >
                  <Ionicons name="remove" size={20} color={qty > 0 ? COLORS.textPrimary : COLORS.textTertiary} />
                </Pressable>
                <TextInput
                  accessibilityLabel={`${SERVICE_LABELS[s]} quantity`}
                  keyboardType="number-pad"
                  value={String(qty)}
                  onChangeText={(t) => { if (/^\d{0,2}$/.test(t)) onChange({ ...value, [s]: Number(t) }); }}
                  style={styles.qty}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Increase ${SERVICE_LABELS[s]}`}
                  onPress={() => onChange({ ...value, [s]: Math.min(99, qty + 1) })}
                  style={styles.stepBtn}
                >
                  <Ionicons name="add" size={20} color={COLORS.textPrimary} />
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: 16 },
  title: { fontFamily: FONTS.headingMedium, fontSize: 18, color: COLORS.textPrimary },
  help: { marginTop: 4, marginBottom: 14, fontFamily: FONTS.body, fontSize: 14, lineHeight: 20, color: COLORS.textSecondary },
  sides: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  pill: {
    minHeight: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: 9999,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pillSelected: { backgroundColor: COLORS.accentBg, borderColor: COLORS.accent },
  pillText: { fontFamily: FONTS.bodyMedium, fontSize: 15, color: COLORS.textSecondary },
  pillTextSelected: { color: COLORS.textPrimary },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
  },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 64, gap: 8 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.border },
  rowLabel: { flex: 1, fontFamily: FONTS.bodyMedium, fontSize: 16, color: COLORS.textPrimary },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty: {
    width: 44,
    textAlign: 'center',
    fontFamily: FONTS.bodySemiBold,
    fontSize: 17,
    color: COLORS.textPrimary,
    paddingVertical: 8,
  },
});
