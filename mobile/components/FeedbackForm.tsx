import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../constants';
import { GoldButton } from './ui';
import { userErrorMessage } from '../lib/callFn';

type Target =
  | { kind: 'booking'; bookingId: string; photographerId?: string | null }
  | { kind: 'weddingEvent'; weddingId: string; eventId: string };

interface Props {
  target: Target;
  customerId: string;
  /** Show album rating row. */
  showAlbum?: boolean;
  /** Show delivery rating row. */
  showDelivery?: boolean;
  onSubmitted?: () => void;
}

function StarRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((s) => (
          <TouchableOpacity
            key={s}
            onPress={() => onChange(s)}
            style={styles.starHit}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${s} star${s === 1 ? '' : 's'}`}
            accessibilityState={{ selected: s === value }}
          >
            <Ionicons
              name={s <= value ? 'star' : 'star-outline'}
              size={28}
              color={s <= value ? COLORS.accent : COLORS.textTertiary}
            />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

export default function FeedbackForm({
  target,
  customerId,
  showAlbum,
  showDelivery,
  onSubmitted,
}: Props) {
  const [stars, setStars] = useState(0);
  const [albumStars, setAlbumStars] = useState(0);
  const [deliveryStars, setDeliveryStars] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = !submitting && stars > 0;

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const data: Record<string, unknown> = {
        customerId,
        stars,
        feedback: feedback.trim(),
        submittedAt: serverTimestamp(),
      };
      if (showAlbum && albumStars > 0) data.albumStars = albumStars;
      if (showDelivery && deliveryStars > 0) data.deliveryStars = deliveryStars;
      if (target.kind === 'booking') {
        data.bookingId = target.bookingId;
        data.parentType = 'booking';
        data.parentId = target.bookingId;
        if (target.photographerId) data.photographerId = target.photographerId;
      } else {
        data.weddingId = target.weddingId;
        data.weddingEventId = target.eventId;
        data.parentType = 'weddingEvent';
        data.parentId = `${target.weddingId}__${target.eventId}`;
      }

      await addDoc(collection(db, 'ratings'), data);
      Alert.alert('Thank you', 'Your feedback has been submitted.');
      onSubmitted?.();
    } catch (err) {
      const msg = userErrorMessage(err, 'Could not submit');
      Alert.alert('Error', msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View>
      <StarRow label="Overall" value={stars} onChange={setStars} />
      {showAlbum && (
        <StarRow label="Album" value={albumStars} onChange={setAlbumStars} />
      )}
      {showDelivery && (
        <StarRow
          label="Delivery"
          value={deliveryStars}
          onChange={setDeliveryStars}
        />
      )}
      <TextInput
        style={styles.input}
        placeholder="Share what you loved (or any concerns)…"
        placeholderTextColor={COLORS.textTertiary}
        multiline
        numberOfLines={4}
        value={feedback}
        onChangeText={setFeedback}
        textAlignVertical="top"
        accessibilityLabel="Your feedback"
        maxFontSizeMultiplier={MAX_FONT_SCALE}
      />
      <GoldButton
        title="Submit feedback"
        onPress={submit}
        loading={submitting}
        disabled={!canSubmit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  rowLabel: {
    fontSize: 15.5,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  stars: {
    flexDirection: 'row',
  },
  starHit: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    marginTop: 12,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 16,
    minHeight: 100,
    marginBottom: 14,
  },
});
