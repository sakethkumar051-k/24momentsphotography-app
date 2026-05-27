import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFn } from '../lib/callFn';
import { COLORS, FONTS } from '../constants';

interface CrewContact {
  uid: string;
  name: string;
  role: string;
  phone: string | null;
  lastSeenLocation: { lat: number; lng: number; at: number } | null;
}

type Target =
  | { kind: 'booking'; bookingId: string }
  | { kind: 'weddingEvent'; weddingId: string; eventId: string };

const ROLE_LABELS: Record<string, string> = {
  photographer: 'Photographer',
  videographer: 'Videographer',
  editor: 'Editor',
  team_lead: 'Team Lead',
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
      const msg = err instanceof Error ? err.message : 'Could not reveal contact';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  if (contacts === null) {
    return (
      <TouchableOpacity
        onPress={reveal}
        disabled={loading}
        activeOpacity={0.85}
        style={styles.revealBtn}
      >
        {loading ? (
          <ActivityIndicator size="small" color={COLORS.accent} />
        ) : (
          <Ionicons name="eye-outline" size={14} color={COLORS.accent} />
        )}
        <Text style={styles.revealText}>
          {loading ? 'Revealing…' : 'Reveal crew contact'}
        </Text>
        {error && <Text style={styles.errorText}>{error}</Text>}
      </TouchableOpacity>
    );
  }

  if (contacts.length === 0) {
    return (
      <Text style={styles.emptyText}>
        Crew contact will appear here once your team is assigned.
      </Text>
    );
  }

  return (
    <View style={styles.list}>
      {contacts.map((c) => (
        <View key={c.uid} style={styles.row}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(c.name?.[0] ?? 'C').toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{c.name}</Text>
            <Text style={styles.role}>{ROLE_LABELS[c.role] ?? c.role}</Text>
            {c.lastSeenLocation && (
              <Text style={styles.location}>
                <Ionicons name="location" size={10} color={COLORS.accent} />
                {' '}
                Last seen{' '}
                {new Date(c.lastSeenLocation.at).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            )}
          </View>
          <View style={styles.actions}>
            {c.phone && (
              <TouchableOpacity
                onPress={() => Linking.openURL(`tel:${c.phone}`)}
                style={styles.iconBtn}
                activeOpacity={0.85}
              >
                <Ionicons name="call" size={16} color={COLORS.accent} />
              </TouchableOpacity>
            )}
            {c.lastSeenLocation && (
              <TouchableOpacity
                onPress={() =>
                  Linking.openURL(
                    `https://www.google.com/maps/search/?api=1&query=${c.lastSeenLocation!.lat},${c.lastSeenLocation!.lng}`,
                  )
                }
                style={styles.iconBtn}
                activeOpacity={0.85}
              >
                <Ionicons name="map" size={16} color={COLORS.accent} />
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
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.3)',
    backgroundColor: 'rgba(201,168,76,0.06)',
    alignSelf: 'flex-start',
  },
  revealText: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  errorText: {
    marginLeft: 8,
    fontSize: 11,
    fontFamily: FONTS.body,
    color: '#EF4444',
  },
  emptyText: {
    fontSize: 12,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
  },
  list: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(201,168,76,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: COLORS.accent,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 14,
  },
  name: {
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  role: {
    marginTop: 1,
    fontSize: 11,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  location: {
    marginTop: 3,
    fontSize: 10,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.35)',
    backgroundColor: 'rgba(201,168,76,0.08)',
  },
});
