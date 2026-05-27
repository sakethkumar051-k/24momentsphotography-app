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
import { COLORS, FONTS } from '../constants';
import { GoldButton } from './ui';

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
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((s) => (
          <TouchableOpacity
            key={s}
            onPress={() => onChange(s)}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          >
            <Ionicons
              name={s <= value ? 'star' : 'star-outline'}
              size={26}
              color={s <= value ? COLORS.accent : '#4A4A5A'}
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
      const msg = err instanceof Error ? err.message : 'Could not submit';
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
    paddingVertical: 8,
  },
  rowLabel: {
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  stars: {
    flexDirection: 'row',
    gap: 4,
  },
  input: {
    marginTop: 12,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    minHeight: 90,
    marginBottom: 14,
  },
});
