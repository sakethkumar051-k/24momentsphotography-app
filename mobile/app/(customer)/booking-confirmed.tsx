import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Animated,
  Easing,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import Svg, { Path } from 'react-native-svg';

import { GoldButton, OutlineButton, ServiceTypeIcon } from '../../components/ui';
import { StaggerFadeIn } from '../../components/auth/AuthEntrance';
import { COLORS, FONTS, SERVICE_TYPE_LABELS } from '../../constants';
import type { ServiceType } from '../../types';

const SERVICE_TYPES_LIST: ServiceType[] = [
  'wedding',
  'portrait',
  'event',
  'corporate',
  'maternity',
  'newborn',
  'other',
  'birthday_pre_shoot',
  'birthday_shoot',
  'cradle_shoot',
];

function asServiceType(raw: string | undefined): ServiceType {
  if (raw && SERVICE_TYPES_LIST.includes(raw as ServiceType)) {
    return raw as ServiceType;
  }
  return 'other';
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

export default function BookingConfirmedScreen() {
  const router = useRouter();
  const raw = useLocalSearchParams<{ bookingId?: string | string[]; serviceType?: string | string[]; eventDate?: string | string[] }>();
  const param = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
  const params = { bookingId: param(raw.bookingId), serviceType: param(raw.serviceType), eventDate: param(raw.eventDate) };

  const circleScale = useRef(new Animated.Value(0)).current;
  const strokeOffset = useRef(new Animated.Value(60)).current;
  const glowOpacity = useRef(new Animated.Value(0)).current;
  const glowScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.spring(circleScale, {
      toValue: 1,
      useNativeDriver: true,
      tension: 50,
      friction: 7,
    }).start();

    Animated.sequence([
      Animated.delay(300),
      Animated.timing(strokeOffset, {
        toValue: 0,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();

    Animated.sequence([
      Animated.delay(800),
      Animated.timing(glowOpacity, {
        toValue: 0.4,
        duration: 400,
        useNativeDriver: true,
      }),
      Animated.timing(glowOpacity, {
        toValue: 0,
        duration: 800,
        useNativeDriver: true,
      }),
    ]).start();

    Animated.sequence([
      Animated.delay(800),
      Animated.timing(glowScale, {
        toValue: 1.3,
        duration: 800,
        useNativeDriver: true,
      }),
    ]).start();
  }, [circleScale, strokeOffset, glowOpacity, glowScale]);

  const formattedBookingId = params.bookingId
    ? params.bookingId.substring(0, 8).toUpperCase()
    : null;

  let dateString = 'TBD';
  if (params.eventDate) {
    try {
      const d = new Date(params.eventDate);
      if (Number.isFinite(d.getTime())) dateString = d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch (e) {}
  }

  const serviceType = asServiceType(params.serviceType);

  return (
    <View style={styles.container}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topSection}>
            <View style={styles.successIconContainer}>
              <Animated.View
                style={[
                  styles.glowCircle,
                  {
                    opacity: glowOpacity,
                    transform: [{ scale: glowScale }],
                  },
                ]}
              />
              <Animated.View
                style={[styles.circle, { transform: [{ scale: circleScale }] }]}
              >
                <Svg width={40} height={40} viewBox="0 0 24 24" fill="none">
                  <AnimatedPath
                    d="M5 12l5 5L20 7"
                    stroke={COLORS.accent}
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={60}
                    strokeDashoffset={strokeOffset}
                  />
                </Svg>
              </Animated.View>
            </View>

            <StaggerFadeIn delay={300} duration={500} offsetY={12}>
              <Text style={styles.title}>Request received</Text>
            </StaggerFadeIn>

            <StaggerFadeIn delay={400} duration={500} offsetY={12}>
              <Text style={styles.subtitle}>
                We'll send your price within 24 hours. You can follow every step from this booking.
              </Text>
            </StaggerFadeIn>
          </View>

          <StaggerFadeIn delay={500} duration={480} offsetY={18} style={styles.referenceCard}>
            <Text style={styles.referenceLabel}>BOOKING REFERENCE</Text>
            <Text style={styles.referenceId}>{formattedBookingId ? `#${formattedBookingId}` : 'Not available'}</Text>

            <View style={styles.divider} />

            <View style={styles.referenceRow}>
              <View style={styles.referenceIconWrap}>
                <ServiceTypeIcon type={serviceType} size={22} />
              </View>
              <Text style={styles.referenceDetails}>
                {SERVICE_TYPE_LABELS[serviceType]} · {dateString}
              </Text>
            </View>

            <View style={styles.infoPill}>
              <Text style={styles.infoPillText}>Enquiry submitted · price within 24 hours</Text>
            </View>
          </StaggerFadeIn>

          <StaggerFadeIn delay={700} duration={480} offsetY={18} style={styles.stepsSection}>
            <Text style={styles.stepsTitle}>What happens next?</Text>

            <View style={styles.stepItem}>
              <View style={styles.stepCircle}>
                <Text style={styles.stepNumber}>1</Text>
              </View>
              <View style={styles.stepTextContainer}>
                <Text style={styles.stepHeading}>Studio reviews your request</Text>
                <Text style={styles.stepDescription}>We check availability for your date</Text>
              </View>
            </View>

            <View style={styles.stepItem}>
              <View style={styles.stepCircle}>
                <Text style={styles.stepNumber}>2</Text>
              </View>
              <View style={styles.stepTextContainer}>
                <Text style={styles.stepHeading}>Review your quotation</Text>
                <Text style={styles.stepDescription}>Accept the price and arrange the advance with the studio</Text>
              </View>
            </View>

            <View style={styles.stepItem}>
              <View style={styles.stepCircle}>
                <Text style={styles.stepNumber}>3</Text>
              </View>
              <View style={styles.stepTextContainer}>
                <Text style={styles.stepHeading}>Get ready for your shoot</Text>
                <Text style={styles.stepDescription}>After confirmation, your crew and shoot updates appear in the app</Text>
              </View>
            </View>
          </StaggerFadeIn>
        </ScrollView>

        <View style={styles.bottomButtons}>
          <GoldButton
            title={params.bookingId ? 'Open this booking' : 'View my bookings'}
            onPress={() =>
              params.bookingId
                ? router.replace(`/(customer)/booking/${params.bookingId}` as never)
                : router.replace('/(customer)/bookings')
            }
          />
          <OutlineButton
            title="Back to Home"
            onPress={() => router.replace('/(customer)')}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 24,
  },
  topSection: {
    alignItems: 'center',
    paddingTop: 28,
    marginBottom: 28,
  },
  successIconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
    width: 100,
    height: 100,
  },
  glowCircle: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(201,168,76,0.35)',
  },
  circle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 2,
    borderColor: COLORS.accent,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 26,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    marginBottom: 12,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 280,
  },
  referenceCard: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    padding: 20,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.28)',
  },
  referenceLabel: {
    fontSize: 10,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textSecondary,
    letterSpacing: 2,
    marginBottom: 6,
  },
  referenceId: {
    fontSize: 28,
    fontFamily: FONTS.heading,
    color: COLORS.accent,
    marginBottom: 16,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(184,150,12,0.15)',
    marginBottom: 16,
  },
  referenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  referenceIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(201,168,76,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  referenceDetails: {
    marginLeft: 12,
    flex: 1,
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  infoPill: {
    backgroundColor: 'rgba(184,150,12,0.10)',
    borderRadius: 99,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignSelf: 'flex-start',
  },
  infoPillText: {
    fontSize: 12,
    fontFamily: FONTS.body,
    color: COLORS.accent,
  },
  stepsSection: {
    marginBottom: 8,
  },
  stepsTitle: {
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginBottom: 20,
  },
  stepItem: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.accent,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  stepNumber: {
    fontSize: 14,
    fontFamily: FONTS.heading,
    color: COLORS.bg,
  },
  stepTextContainer: {
    flex: 1,
  },
  stepHeading: {
    fontSize: 15,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  stepDescription: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  bottomButtons: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
    backgroundColor: COLORS.bg,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
});
