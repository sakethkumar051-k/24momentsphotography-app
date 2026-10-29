import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { doc, getDoc } from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { db } from '../lib/firebase';
import { COLORS, FONTS } from '../constants';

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
      <Text style={styles.label}>Studio UPI ID</Text>
      <Text selectable style={styles.value}>{upiId}</Text>
      <Text style={styles.note}>
        For your photography service booking. Contact the studio to confirm payment details.
        Payment status updates after the studio confirms receipt.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginVertical: 14, padding: 14, borderWidth: 1, borderColor: COLORS.borderStrong, borderRadius: 12 },
  label: { fontFamily: FONTS.bodyMedium, fontSize: 12.5, color: COLORS.textSecondary },
  value: { fontFamily: FONTS.bodySemiBold, fontSize: 17, color: COLORS.textPrimary, marginTop: 6 },
  note: { fontFamily: FONTS.body, fontSize: 12.5, lineHeight: 18, color: COLORS.textSecondary, marginTop: 8 },
});
