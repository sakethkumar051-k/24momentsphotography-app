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
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, FONTS } from '../../constants';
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
    <SafeAreaView style={styles.container}>
      <View pointerEvents="none" style={styles.ambient}>
        <LinearGradient
          colors={['rgba(201,168,76,0.25)', 'rgba(201,168,76,0)']}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Animated.View
          style={[styles.checkRing, { transform: [{ scale }], opacity }]}
        >
          <LinearGradient
            colors={['#E8C97A', '#C9A84C', '#A88830']}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.checkHighlight} pointerEvents="none" />
          <Ionicons name="checkmark" size={52} color={COLORS.bg} style={{ zIndex: 1 }} />
        </Animated.View>

        <Text style={styles.title}>Enquiry received!</Text>
        <Text style={styles.subtitle}>
          We'll send your price within 24 hours and notify you when it is ready to review.
        </Text>

        {weddingId && (
          <View style={styles.refCard}>
            <Text style={styles.refLabel}>ENQUIRY REFERENCE</Text>
            <Text style={styles.refValue}>
              #{weddingId.slice(0, 8).toUpperCase()}
            </Text>
          </View>
        )}

        <View style={styles.stepsCard}>
          <Text style={styles.stepsTitle}>What happens next?</Text>
          {[
            'Studio prepares a custom quotation for you',
            'You review and accept the quotation',
            'Pay the booking amount to the studio to lock your dates',
          ].map((line, i) => (
            <View key={i} style={styles.stepRow}>
              <View style={styles.stepDot}>
                <Text style={styles.stepDotText}>{i + 1}</Text>
              </View>
              <Text style={styles.stepText}>{line}</Text>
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
        />
        <OutlineButton
          title="Back to Home"
          onPress={() => router.replace('/(customer)/')}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#080808',
    justifyContent: 'space-between',
  },
  ambient: {
    position: 'absolute',
    top: -100,
    left: -80,
    right: -80,
    height: 400,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 24,
  },
  scroll: { flex: 1 },
  checkRing: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
    overflow: 'hidden',
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.4,
    shadowRadius: 24,
    elevation: 10,
  },
  checkHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '40%',
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderTopLeftRadius: 52,
    borderTopRightRadius: 52,
  },
  title: {
    fontFamily: FONTS.heading,
    fontSize: 28,
    color: COLORS.textPrimary,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: FONTS.body,
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 32,
  },
  refCard: {
    backgroundColor: 'rgba(18,18,26,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.28)',
    borderRadius: 14,
    paddingHorizontal: 28,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 32,
  },
  refLabel: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    fontSize: 10,
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  refValue: {
    fontFamily: FONTS.heading,
    color: COLORS.accent,
    fontSize: 18,
    letterSpacing: 1,
  },
  stepsCard: {
    alignSelf: 'stretch',
    backgroundColor: 'rgba(18,18,26,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 18,
    padding: 18,
  },
  stepsTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 10,
  },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(201,168,76,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotText: {
    color: COLORS.accent,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 11,
  },
  stepText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
    fontSize: 13,
    lineHeight: 18,
  },

  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
    backgroundColor: '#080808',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
});
