import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  Linking,
  Alert,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  collection,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../lib/firebase';
import { ScreenHeader, EmptyState } from '../../components/ui';
import { COLORS, FONTS } from '../../constants';
import type { UserDocument, UserRole } from '../../types';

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
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<string>('all');

  const {
    data: crew = [],
    isLoading,
    isRefetching,
    refetch,
    error,
  } = useQuery({
    queryKey: ['admin-crew'],
    queryFn: async () => {
      const snap = await getDocs(query(collection(db, 'users'), where('role', 'in', CREW_ROLES)));
      return snap.docs.map(d => ({ ...d.data(), uid: d.id } as UserDocument))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true }));
    },
  });

  const visibleCrew = crew.filter(member => (role === 'all' || member.role === role) && `${member.name || ''} ${member.phone || ''} ${ROLE_LABEL[member.role] || ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const subtitle = `${visibleCrew.length} team member${visibleCrew.length === 1 ? '' : 's'}`;

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title="Crew"
        onBack={() => router.back()}
        subtitle={subtitle}
      />

      <View style={styles.filters}>
        <TextInput accessibilityLabel="Find a team member" style={styles.search} placeholder="Search by name or phone"
          placeholderTextColor={COLORS.textTertiary} value={search} onChangeText={setSearch} autoCorrect={false} />
        <View style={styles.roles}>
          {['all', ...CREW_ROLES].map(value => <TouchableOpacity key={value} accessibilityRole="tab" accessibilityState={{ selected: role === value }}
            style={[styles.roleChip, role === value && styles.roleChipActive]} onPress={() => setRole(value)}>
            <Text style={[styles.roleChipText, role === value && styles.roleChipTextActive]}>{value === 'all' ? 'Everyone' : ROLE_LABEL[value]}</Text>
          </TouchableOpacity>)}
        </View>
      </View>
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.accent} size="large" />
        </View>
      ) : error ? (
        <EmptyState icon="alert-circle-outline" title="Couldn’t load your team" subtitle="Check your connection and try again." actionLabel="Try again" onAction={() => { void refetch(); }} />
      ) : (
        <FlatList
          data={visibleCrew}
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
              title={search || role !== 'all' ? "No matching team members" : "No crew yet"}
              subtitle={search || role !== 'all' ? "Try another name or choose Everyone" : "Photographers and team members will appear here"}
              icon="people-outline"
            />
          }
          ListFooterComponent={
            <Text style={styles.footerNote}>
              Choose a function under Jobs to assign work. Manage team membership on the studio dashboard.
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
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Call ${item.name || 'team member'}`}
                    style={styles.phoneRow}
                    onPress={() => { void Linking.openURL(`tel:${item.phone}`).catch(() => Alert.alert('Could not open phone', item.phone)); }}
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
  filters: { paddingHorizontal: 16, marginBottom: 12 },
  search: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, minHeight: 48, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: COLORS.textPrimary, backgroundColor: COLORS.bgInput, fontFamily: FONTS.body },
  roles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 12 },
  roleChip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 44, justifyContent: 'center' },
  roleChipActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentMuted },
  roleChipText: { color: COLORS.textSecondary, fontFamily: FONTS.bodyMedium, fontSize: 13 },
  roleChipTextActive: { color: COLORS.accent },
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
    minHeight: 44,
    paddingVertical: 8,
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
