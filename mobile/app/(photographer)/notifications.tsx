import React from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import NotificationsList from '../../components/NotificationsList';
import { COLORS, FONTS, MAX_FONT_SCALE } from '../../constants';

export default function PhotographerNotificationsScreen() {
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Alerts</Text>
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
    paddingTop: 12,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 30,
    fontFamily: FONTS.heading,
    letterSpacing: -0.6,
    color: COLORS.textPrimary,
  },
});
