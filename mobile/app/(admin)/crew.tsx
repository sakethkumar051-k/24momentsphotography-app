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
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../../constants';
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
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={18} color={COLORS.textTertiary} />
          <TextInput accessibilityLabel="Find a team member" style={styles.search} placeholder="Search by name or phone"
            placeholderTextColor={COLORS.textTertiary} value={search} onChangeText={setSearch} autoCorrect={false} maxFontSizeMultiplier={MAX_FONT_SCALE} />
        </View>
        <View style={styles.roles}>
          {['all', ...CREW_ROLES].map(value => <TouchableOpacity key={value} accessibilityRole="tab" accessibilityState={{ selected: role === value }}
            style={[styles.roleChip, role === value && styles.roleChipActive]} onPress={() => setRole(value)}>
            <Text style={[styles.roleChipText, role === value && styles.roleChipTextActive]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{value === 'all' ? 'Everyone' : ROLE_LABEL[value]}</Text>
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
            <Text style={styles.footerNote} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Choose a function under Jobs to assign work. Manage team membership on the studio dashboard.
            </Text>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.avatar}>
                <Text style={styles.initials} maxFontSizeMultiplier={1.2}>
                  {(item.name || '?')
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.name || 'Unnamed'}</Text>
                <Text style={styles.role} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {ROLE_LABEL[item.role] || item.role}
                  {item.phone ? ` · ${item.phone}` : ''}
                </Text>
                {item.phone ? null : (
                  <Text style={styles.noPhone} maxFontSizeMultiplier={MAX_FONT_SCALE}>No phone on file</Text>
                )}
              </View>
              {item.phone ? (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Call ${item.name || 'team member'}`}
                  style={styles.callBtn}
                  activeOpacity={0.7}
                  onPress={() => { void Linking.openURL(`tel:${item.phone}`).catch(() => Alert.alert('Could not open phone', item.phone)); }}
                >
                  <Ionicons name="call-outline" size={20} color={COLORS.textPrimary} />
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  filters: { paddingHorizontal: 20, marginBottom: 16 },
  searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, borderRadius: RADIUS.md, paddingHorizontal: 14, backgroundColor: COLORS.bgInput },
  search: { flex: 1, paddingVertical: 14, fontSize: 16, color: COLORS.textPrimary, fontFamily: FONTS.body },
  roles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 12 },
  roleChip: { borderRadius: RADIUS.full, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center', backgroundColor: COLORS.bgCard, borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border },
  roleChipActive: { backgroundColor: COLORS.textPrimary, borderColor: COLORS.textPrimary },
  roleChipText: { color: COLORS.textSecondary, fontFamily: FONTS.bodyMedium, fontSize: 14 },
  roleChipTextActive: { color: COLORS.bg, fontFamily: FONTS.bodySemiBold },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 20, paddingBottom: 110 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 72,
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontSize: 15,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  name: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  role: {
    marginTop: 2,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  callBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noPhone: {
    marginTop: 2,
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textTertiary,
  },
  footerNote: {
    marginTop: 8,
    marginBottom: 20,
    fontSize: 13.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorBox: {
    marginHorizontal: 20,
    marginBottom: 12,
    backgroundColor: COLORS.errorBg,
    borderRadius: RADIUS.md,
    padding: 14,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 14,
    fontFamily: FONTS.body,
  },
});
