import React from 'react';
import { StyleSheet, Platform, View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import NotificationsList from '../../components/NotificationsList';
import { COLORS, FONTS } from '../../constants';

export default function CustomerNotificationsScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>Notifications</Text>
        <Text style={styles.headerTitle}>Alerts</Text>
      </View>
      <NotificationsList />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    paddingHorizontal: 22,
    paddingTop: Platform.OS === 'android' ? 40 : 14,
    paddingBottom: 16,
  },
  eyebrow: {
    fontSize: 10,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
  },
  headerTitle: {
    marginTop: 4,
    fontSize: 30,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    letterSpacing: -0.7,
  },
});
