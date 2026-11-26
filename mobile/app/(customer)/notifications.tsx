import React from 'react';
import { StyleSheet, Platform, View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import NotificationsList from '../../components/NotificationsList';
import { COLORS, FONTS, MAX_FONT_SCALE, TYPE } from '../../constants';

export default function CustomerNotificationsScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Alerts
        </Text>
        <Text style={styles.headerSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>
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
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 32 : 16,
    paddingBottom: 12,
  },
  headerTitle: {
    fontFamily: FONTS.heading,
    fontSize: TYPE.hero,
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
  },
  headerSub: {
    marginTop: 4,
    fontSize: TYPE.body,
    lineHeight: 22,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
});
