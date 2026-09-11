import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  Linking,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../lib/firebase';
import { ScreenHeader, EmptyState } from '../../components/ui';
import { COLORS, FONTS } from '../../constants';
import type { UserDocument, UserRole } from '../../types';
import { log } from '@/lib/log';

const CREW_ROLES: UserRole[] = [
  'photographer',
  'videographer',
  'team_lead',
  'editor',
];

const ROLE_LABEL: Record<string, string> = {
  photographer: 'Photographer',
  videographer: 'Videographer',
  team_lead: 'Team lead',
  editor: 'Editor',
};

export default function AdminCrewScreen() {
  const router = useRouter();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    data: crew = [],
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ['admin-crew'],
    queryFn: async () => {
      setErrorMsg(null);
      try {
        const snap = await getDocs(
          query(
            collection(db, 'users'),
            where('role', 'in', CREW_ROLES),
            limit(100),
          ),
        );
        const docs = snap.docs.map(
          (d) => ({ uid: d.id, ...d.data() } as UserDocument),
        );
        docs.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        return docs;
      } catch (err) {
        log.warn('crew role-in query failed, filtering client-side', err);
        try {
          const snap = await getDocs(query(collection(db, 'users'), limit(200)));
          const docs = snap.docs
            .map((d) => ({ uid: d.id, ...d.data() } as UserDocument))
            .filter((u) => CREW_ROLES.includes(u.role));
          docs.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
          return docs;
        } catch (err2) {
          const msg =
            err2 instanceof Error ? err2.message : 'Could not load crew';
          setErrorMsg(msg);
          throw err2;
        }
      }
    },
  });

  const subtitle = useMemo(
    () => `${crew.length} team member${crew.length === 1 ? '' : 's'}`,
    [crew.length],
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title="Crew"
        onBack={() => router.back()}
        subtitle={subtitle}
      />

      {errorMsg ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.accent} size="large" />
        </View>
      ) : (
        <FlatList
          data={crew}
          keyExtractor={(item) => item.uid}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => refetch()}
              tintColor={COLORS.accent}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No crew yet"
              subtitle="Photographers and team members will appear here"
              icon="people-outline"
            />
          }
          ListFooterComponent={
            <Text style={styles.footerNote}>
              Read-only on mobile. Assign wedding crews from the admin web
              dashboard.
            </Text>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.avatar}>
                <Text style={styles.initials}>
                  {(item.name || '?')
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.name || 'Unnamed'}</Text>
                <Text style={styles.role}>
                  {ROLE_LABEL[item.role] || item.role}
                </Text>
                {item.phone ? (
                  <TouchableOpacity
                    style={styles.phoneRow}
                    onPress={() => Linking.openURL(`tel:${item.phone}`)}
                  >
                    <Ionicons name="call-outline" size={13} color={COLORS.accent} />
                    <Text style={styles.phone}>{item.phone}</Text>
                  </TouchableOpacity>
                ) : (
                  <Text style={styles.noPhone}>No phone on file</Text>
                )}
              </View>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 16, paddingBottom: 110 },
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: COLORS.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 10,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.accentBg,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontSize: 14,
    fontFamily: FONTS.headingMedium,
    color: COLORS.accent,
  },
  name: {
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  role: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  phoneRow: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  phone: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.accent,
  },
  noPhone: {
    marginTop: 6,
    fontSize: 12,
    fontFamily: FONTS.body,
    color: COLORS.textTertiary,
  },
  footerNote: {
    marginTop: 8,
    marginBottom: 20,
    fontSize: 12,
    fontFamily: FONTS.body,
    color: COLORS.textTertiary,
    textAlign: 'center',
    lineHeight: 18,
  },
  errorBox: {
    marginHorizontal: 16,
    marginBottom: 10,
    backgroundColor: COLORS.errorBg,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 13,
    fontFamily: FONTS.body,
  },
});
