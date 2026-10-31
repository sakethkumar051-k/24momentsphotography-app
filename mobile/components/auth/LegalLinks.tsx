import React from 'react';
import { Alert, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS, FONTS, LEGAL_URLS } from '../../constants';

export default function LegalLinks() {
  const open = (url: string) => {
    void Linking.openURL(url).catch(() => {
      Alert.alert('Could not open page', 'Please try again when you have an internet connection.');
    });
  };
  return (
    <View style={styles.row}>
      <TouchableOpacity accessibilityRole="link" onPress={() => open(LEGAL_URLS.privacy)} style={styles.link}>
        <Text style={styles.text}>Privacy Policy</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="link" onPress={() => open(LEGAL_URLS.terms)} style={styles.link}>
        <Text style={styles.text}>Terms of Service</Text>
      </TouchableOpacity>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  text: { color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 12, textDecorationLine: 'underline' },
});
