import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';

import { COLORS, FONTS, RADIUS, TAP_MIN, TYPE } from '../constants';
import { db } from '../lib/firebase';
import { callFn } from '../lib/callFn';
import { log } from '../lib/log';
import { useAuth } from '../hooks/useAuth';
import { GoldButton, OutlineButton } from './ui';

type Kind = 'reschedule' | 'cancel';

interface OpenRequest {
  id: string;
  kind: Kind;
  status: 'open' | 'approved' | 'declined';
  adminResponse?: string;
}

interface Props {
  parentType: 'booking' | 'wedding';
  parentId: string;
  /** Hidden once the shoot is over — there is nothing left to move. */
  visible?: boolean;
}

function formatDay(d: Date): string {
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Lets the couple ask for a new date or a cancellation without having to work
 * out who to call. The studio still decides — this only records the ask and
 * shows the customer that it was received, which is the part a phone call
 * cannot give them.
 */
export default function ChangeRequestCard({
  parentType,
  parentId,
  visible = true,
}: Props) {
  const { user } = useAuth();
  const [pending, setPending] = useState<OpenRequest | null>(null);
  const [sheet, setSheet] = useState<Kind | null>(null);
  const [date, setDate] = useState<Date>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d;
  });
  const [showPicker, setShowPicker] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const submittingRef = useRef(false);

  useEffect(() => {
    setPending(null);
    setLoadError(false);
    if (!user?.uid) return;
    const unsub = onSnapshot(
      query(
        collection(db, 'changeRequests'),
        where('parentId', '==', parentId),
        where('parentType', '==', parentType),
        where('status', '==', 'open'),
        where('customerId', '==', user.uid),
        limit(1),
      ),
      (snap) => {
        setLoadError(false);
        const open = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OpenRequest, 'id'>) }))
          .find((r) => r.status === 'open');
        setPending(open ?? null);
      },
      (err) => { log.warn('changeRequests listener', err); setLoadError(true); },
    );
    return () => unsub();
  }, [parentType, parentId, user?.uid, retry]);

  if (!visible) return null;

  async function submit() {
    if (!sheet || submittingRef.current) return;
    if (reason.trim().length < 8) {
      Alert.alert(
        'Add a short reason',
        'Tell the studio why, in at least a few words, so they can help quickly.',
      );
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await callFn('createChangeRequest', {
        parentType,
        parentId,
        kind: sheet,
        preferredDate:
          sheet === 'reschedule' ? date.toISOString() : undefined,
        reason: reason.trim(),
      });
      setSheet(null);
      setReason('');
      Alert.alert(
        'We have your request',
        sheet === 'reschedule'
          ? 'The studio will call you to confirm the new date. Nothing has changed yet.'
          : 'The studio will call you about this. Your booking is not cancelled yet.',
      );
    } catch (err) {
      Alert.alert(
        'Could not send',
        err instanceof Error
          ? err.message
          : 'Please try again, or call the studio.',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  if (loadError) return <View style={styles.card}><Text style={styles.body}>Could not load your change requests.</Text><OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} /></View>;

  if (pending) {
    return (
      <View style={styles.pendingCard}>
        <View style={styles.iconTile}>
          <Ionicons name="time-outline" size={20} color={COLORS.textPrimary} />
        </View>
        <View style={styles.pendingText}>
          <Text style={styles.pendingTitle}>
            {pending.kind === 'cancel'
              ? 'Cancellation request sent'
              : 'Date change request sent'}
          </Text>
          <Text style={styles.pendingBody}>
            The studio has it and will call you. Nothing has changed yet.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Something changed?</Text>
      <Text style={styles.body}>
        If your date moves, or you no longer need us, tell us here and we will
        call you back.
      </Text>

      <View style={styles.row}>
        <Pressable
          onPress={() => setSheet('reschedule')}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Ask to change the date"
        >
          <Ionicons name="calendar-outline" size={19} color={COLORS.textPrimary} />
          <Text style={styles.actionText}>Change the date</Text>
        </Pressable>
        <Pressable
          onPress={() => setSheet('cancel')}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Ask to cancel this booking"
        >
          <Ionicons
            name="close-circle-outline"
            size={19}
            color={COLORS.textSecondary}
          />
          <Text style={[styles.actionText, styles.actionTextMuted]}>
            Cancel booking
          </Text>
        </Pressable>
      </View>

      <Modal
        visible={sheet !== null}
        animationType="slide"
        transparent
        onRequestClose={() => { if (!submittingRef.current) setSheet(null); }}
      >
        <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.sheet}>
            <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
              <View style={styles.handle} />
              <Text style={styles.sheetTitle}>
                {sheet === 'cancel'
                  ? 'Cancel this booking?'
                  : 'Which date suits you?'}
              </Text>
              <Text style={styles.sheetBody}>
                {sheet === 'cancel'
                  ? 'We will call you to talk about it first. Nothing is cancelled until then.'
                  : 'Pick the date you would prefer. We will call you to confirm if we are free.'}
              </Text>

              {sheet === 'reschedule' && (
                <>
                  <Pressable
                    onPress={() => setShowPicker(true)}
                    style={({ pressed }) => [
                      styles.dateBox,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Choose a date"
                  >
                    <Ionicons
                      name="calendar-outline"
                      size={20}
                      color={COLORS.textPrimary}
                    />
                    <Text style={styles.dateText}>{formatDay(date)}</Text>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={COLORS.textTertiary}
                    />
                  </Pressable>

                  {showPicker && (
                    <DateTimePicker
                      value={date}
                      mode="date"
                      minimumDate={new Date()}
                      display={Platform.OS === 'ios' ? 'inline' : 'default'}
                      onChange={(_e, selected) => {
                        if (Platform.OS !== 'ios') setShowPicker(false);
                        if (selected) setDate(selected);
                      }}
                    />
                  )}
                </>
              )}

              <Text style={styles.label}>
                Tell us why (at least 8 characters)
              </Text>
              <TextInput
                editable={!submitting}
                maxLength={600}
                value={reason}
                onChangeText={setReason}
                placeholder={
                  sheet === 'cancel'
                    ? 'For example: the wedding is postponed'
                    : 'For example: the muhurtham changed'
                }
                placeholderTextColor={COLORS.textTertiary}
                multiline
                style={styles.input}
              />

              <GoldButton
                title={
                  submitting
                    ? 'Sending…'
                    : sheet === 'cancel'
                      ? 'Send cancellation request'
                      : 'Send date request'
                }
                onPress={() => void submit()}
                disabled={submitting}
              />
              {submitting && (
                <ActivityIndicator
                  color={COLORS.accent}
                  style={styles.spinner}
                />
              )}
              <OutlineButton
                title="Go back"
                disabled={submitting}
                onPress={() => setSheet(null)}
                style={styles.backBtn}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    padding: 20,
  },
  title: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.section,
    color: COLORS.textPrimary,
  },
  body: {
    marginTop: 8,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 23,
    color: COLORS.textSecondary,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  action: {
    flex: 1,
    minHeight: TAP_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgElevated,
  },
  actionText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15,
    color: COLORS.textPrimary,
    textAlign: 'center',
    flexShrink: 1,
  },
  actionTextMuted: {
    color: COLORS.textSecondary,
  },
  pressed: {
    opacity: 0.75,
  },
  pendingCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    padding: 18,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.borderStrong,
    marginBottom: 16,
  },
  pendingText: {
    flex: 1,
  },
  pendingTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.bodyLg,
    color: COLORS.textPrimary,
  },
  pendingBody: {
    marginTop: 5,
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    lineHeight: 21,
    color: COLORS.textSecondary,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.68)',
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    backgroundColor: COLORS.bgCard,
    padding: 20,
    paddingTop: 12,
    paddingBottom: 34,
  },
  sheetTitle: {
    fontFamily: FONTS.heading,
    fontSize: TYPE.title,
    color: COLORS.textPrimary,
  },
  sheetBody: {
    marginTop: 8,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 23,
    color: COLORS.textSecondary,
  },
  dateBox: {
    marginTop: 18,
    minHeight: TAP_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgElevated,
  },
  dateText: {
    flex: 1,
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.body,
    color: COLORS.textPrimary,
  },
  label: {
    marginTop: 20,
    marginBottom: 8,
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.bodySm,
    color: COLORS.textSecondary,
  },
  input: {
    minHeight: 92,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgElevated,
    padding: 14,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    color: COLORS.textPrimary,
    textAlignVertical: 'top',
    marginBottom: 20,
  },
  spinner: {
    marginTop: 12,
  },
  backBtn: {
    marginTop: 12,
  },
});
