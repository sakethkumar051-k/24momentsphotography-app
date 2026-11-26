import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../../constants';
import { GoldButton, OutlineButton } from '../../components/ui';

export default function WeddingSubmittedScreen() {
  const rawId = useLocalSearchParams<{ weddingId?: string | string[] }>().weddingId;
  const weddingId = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();

  const scale = useRef(new Animated.Value(0.2)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        tension: 80,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 500,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [scale, opacity]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Animated.View
          style={[styles.checkRing, { transform: [{ scale }], opacity }]}
        >
          <Ionicons name="checkmark" size={40} color={COLORS.success} />
        </Animated.View>

        <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Enquiry received
        </Text>
        <Text style={styles.subtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          We'll send your price within 24 hours and notify you when it is ready to review.
        </Text>

        {weddingId && (
          <View style={styles.refCard}>
            <Text style={styles.refLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Enquiry reference</Text>
            <Text style={styles.refValue} selectable maxFontSizeMultiplier={MAX_FONT_SCALE}>
              #{weddingId.slice(0, 8).toUpperCase()}
            </Text>
          </View>
        )}

        <View style={styles.stepsCard}>
          <Text style={styles.stepsTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>What happens next</Text>
          {[
            'Studio prepares a custom quotation for you',
            'You review and accept the quotation',
            'Pay the booking amount to the studio to lock your dates',
          ].map((line, i) => (
            <View key={i} style={[styles.stepRow, i > 0 && styles.stepDivider]}>
              <View style={styles.stepDot}>
                <Text style={styles.stepDotText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{i + 1}</Text>
              </View>
              <Text style={styles.stepText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{line}</Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <GoldButton
          title={weddingId ? 'Open this wedding' : 'View my weddings'}
          onPress={() =>
            weddingId
              ? router.replace(`/(customer)/wedding/${weddingId}` as never)
              : router.replace('/(customer)/weddings')
          }
          icon="heart"
          size="lg"
        />
        <OutlineButton
          title="Back to home"
          onPress={() => router.replace('/(customer)/')}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'space-between',
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 40,
    paddingBottom: 24,
  },
  scroll: { flex: 1 },
  checkRing: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
    backgroundColor: COLORS.successBg,
  },
  title: {
    fontFamily: FONTS.heading,
    fontSize: 28,
    letterSpacing: -0.5,
    color: COLORS.textPrimary,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: FONTS.body,
    fontSize: 16,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 23,
    marginBottom: 28,
    maxWidth: 340,
  },
  refCard: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 18,
    minHeight: 60,
    marginBottom: 12,
  },
  refLabel: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  refValue: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    fontSize: 16,
    letterSpacing: 0.5,
  },
  stepsCard: {
    alignSelf: 'stretch',
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 6,
  },
  stepsTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: 18,
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
  },
  stepDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  stepDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotText: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 14,
  },
  stepText: {
    flex: 1,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 15.5,
    lineHeight: 22,
  },

  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
    backgroundColor: COLORS.bg,
  },
});
