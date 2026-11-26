import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFn, userErrorMessage } from '../lib/callFn';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../constants';

interface CrewContact {
  uid: string;
  name: string;
  role: string;
  phone: string | null;
  // The API may also return a last-seen location; customers never see it.
}

type Target =
  | { kind: 'booking'; bookingId: string }
  | { kind: 'weddingEvent'; weddingId: string; eventId: string };

const ROLE_LABELS: Record<string, string> = {
  photographer: 'Photographer',
  videographer: 'Videographer',
  editor: 'Editor',
  team_lead: 'Team lead',
};

interface Props {
  target: Target;
}

export default function CrewContactReveal({ target }: Props) {
  const [contacts, setContacts] = useState<CrewContact[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reveal() {
    setLoading(true);
    setError(null);
    try {
      const payload =
        target.kind === 'booking'
          ? { target: 'booking', bookingId: target.bookingId }
          : {
              target: 'weddingEvent',
              weddingId: target.weddingId,
              eventId: target.eventId,
            };
      const res = await callFn<{ contacts: CrewContact[] }>(
        'getCrewContact',
        payload,
      );
      setContacts(res?.contacts ?? []);
    } catch (err) {
      const msg = userErrorMessage(err, 'Could not reveal contact');
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  if (contacts === null) {
    return (
      <View>
        <TouchableOpacity
          onPress={reveal}
          disabled={loading}
          activeOpacity={0.85}
          style={styles.revealBtn}
          accessibilityRole="button"
          accessibilityLabel="Show crew contact"
          accessibilityState={{ disabled: loading, busy: loading }}
        >
          {loading ? (
            <ActivityIndicator size="small" color={COLORS.textPrimary} />
          ) : (
            <Ionicons name="call-outline" size={18} color={COLORS.textPrimary} />
          )}
          <Text style={styles.revealText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {loading ? 'Loading…' : 'Show crew contact'}
          </Text>
        </TouchableOpacity>
        {error && (
          <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {error}
          </Text>
        )}
      </View>
    );
  }

  if (contacts.length === 0) {
    return (
      <Text style={styles.emptyText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Crew contact will appear here once your team is assigned.
      </Text>
    );
  }

  return (
    <View style={styles.list}>
      {contacts.map((c) => (
        <View key={c.uid} style={styles.row}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {(c.name?.[0] ?? 'C').toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} maxFontSizeMultiplier={MAX_FONT_SCALE}>{c.name}</Text>
            <Text style={styles.role} maxFontSizeMultiplier={MAX_FONT_SCALE}>{ROLE_LABELS[c.role] ?? c.role}</Text>
            {!!c.phone && (
              <Text style={styles.role} selectable maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {c.phone}
              </Text>
            )}
          </View>
          <View style={styles.actions}>
            {c.phone && (
              <TouchableOpacity
                onPress={() => {
                  Linking.openURL(`tel:${c.phone}`).catch(() =>
                    Alert.alert('Call your crew', `Please call ${c.name} on ${c.phone}.`),
                  );
                }}
                accessibilityRole="button"
                accessibilityLabel={`Call ${c.name}`}
                style={styles.iconBtn}
                activeOpacity={0.85}
              >
                <Ionicons name="call" size={20} color={COLORS.accent} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  revealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgElevated,
    alignSelf: 'flex-start',
  },
  revealText: {
    fontSize: 15,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  errorText: {
    marginTop: 8,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.error,
  },
  emptyText: {
    fontSize: 14.5,
    lineHeight: 21,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  list: { gap: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15,
  },
  name: {
    fontSize: 15.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  role: {
    marginTop: 2,
    fontSize: 13.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.accentBg,
  },
});
