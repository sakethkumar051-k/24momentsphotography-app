import React from 'react';
import { StyleSheet, Platform, View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import NotificationsList from '../../components/NotificationsList';
import { COLORS, FONTS, TYPE } from '../../constants';

export default function CustomerNotificationsScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Alerts</Text>
        <Text style={styles.headerSub}>
          Price, payment and photo updates land here.
        </Text>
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
  headerTitle: {
    fontFamily: FONTS.serif,
    fontSize: TYPE.hero,
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  headerSub: {
    marginTop: 8,
    fontSize: TYPE.body,
    lineHeight: 22,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
});
