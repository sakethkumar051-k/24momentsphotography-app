import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { doc, getDoc } from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { db } from '../lib/firebase';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../constants';

/** Studio information only: no payment intent, link, QR or status mutation. */
export default function StudioUpiDetails() {
  const { data: upiId, isError } = useQuery({
    queryKey: ['studio-upi-id'],
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const snapshot = await getDoc(doc(db, 'settings', 'studio'));
      const value = snapshot.data()?.upiId;
      return typeof value === 'string' && /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(value.trim())
        ? value.trim() : '';
    },
  });

  if (!upiId || isError) return null;

  return (
    <View style={styles.container}>
      <Text style={styles.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>Studio UPI ID</Text>
      <Text selectable style={styles.value} maxFontSizeMultiplier={MAX_FONT_SCALE}>{upiId}</Text>
      <Text style={styles.note} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        For your photography service booking. Pay the studio directly by UPI or cash —
        we&apos;ll mark it here once received.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginVertical: 14, padding: 16, backgroundColor: COLORS.bgElevated, borderRadius: RADIUS.md },
  label: { fontFamily: FONTS.body, fontSize: 13.5, color: COLORS.textSecondary },
  value: { fontFamily: FONTS.bodySemiBold, fontSize: 17, color: COLORS.textPrimary, marginTop: 4 },
  note: { fontFamily: FONTS.body, fontSize: 14, lineHeight: 20, color: COLORS.textSecondary, marginTop: 8 },
});
