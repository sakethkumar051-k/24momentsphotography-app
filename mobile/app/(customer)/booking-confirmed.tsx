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
import DetailRow from '../../components/ui/DetailRow';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, SERVICE_TYPE_LABELS } from '../../constants';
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

  }, [circleScale, strokeOffset]);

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
            <Animated.View
              style={[styles.circle, { transform: [{ scale: circleScale }] }]}
            >
              <Svg width={36} height={36} viewBox="0 0 24 24" fill="none">
                <AnimatedPath
                  d="M5 12l5 5L20 7"
                  stroke={COLORS.accent}
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={60}
                  strokeDashoffset={strokeOffset}
                />
              </Svg>
            </Animated.View>

            <StaggerFadeIn delay={250} duration={420} offsetY={10}>
              <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
                Request received
              </Text>
            </StaggerFadeIn>

            <StaggerFadeIn delay={320} duration={420} offsetY={10}>
              <Text style={styles.subtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                We'll send your price within 24 hours. You can follow every step from this booking.
              </Text>
            </StaggerFadeIn>
          </View>

          <StaggerFadeIn delay={420} duration={420} offsetY={14} style={styles.card}>
            <View style={styles.cardHead}>
              <View style={styles.iconTile}>
                <ServiceTypeIcon type={serviceType} size={22} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {SERVICE_TYPE_LABELS[serviceType]}
                </Text>
                <Text style={styles.cardSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>{dateString}</Text>
              </View>
              <View style={styles.chip}>
                <Text style={styles.chipText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Sent</Text>
              </View>
            </View>
            <DetailRow
              label="Booking reference"
              value={formattedBookingId ? `#${formattedBookingId}` : 'Not available'}
            />
            <DetailRow label="Price" value="Within 24 hours" />
          </StaggerFadeIn>

          <StaggerFadeIn delay={520} duration={420} offsetY={14}>
            <Text style={styles.stepsTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              What happens next
            </Text>
            <View style={styles.card}>
              {[
                ['Studio reviews your request', 'We check availability for your date'],
                ['Review your quotation', 'Accept the price and arrange the advance with the studio'],
                ['Get ready for your shoot', 'After confirmation, your crew and shoot updates appear in the app'],
              ].map(([heading, description], index) => (
                <View
                  key={heading}
                  style={[styles.stepItem, index > 0 && styles.stepDivider]}
                >
                  <View style={[styles.stepCircle, index === 0 && styles.stepCircleCurrent]}>
                    <Text
                      style={[styles.stepNumber, index === 0 && styles.stepNumberCurrent]}
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                    >
                      {index + 1}
                    </Text>
                  </View>
                  <View style={styles.stepTextContainer}>
                    <Text style={styles.stepHeading} maxFontSizeMultiplier={MAX_FONT_SCALE}>{heading}</Text>
                    <Text style={styles.stepDescription} maxFontSizeMultiplier={MAX_FONT_SCALE}>{description}</Text>
                  </View>
                </View>
              ))}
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
            title="Back to home"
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
    paddingTop: 32,
    paddingBottom: 24,
  },
  topSection: {
    alignItems: 'center',
    paddingTop: 16,
    marginBottom: 28,
  },
  circle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.accentBg,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 22,
  },
  title: {
    fontSize: 28,
    fontFamily: FONTS.heading,
    letterSpacing: -0.5,
    color: COLORS.textPrimary,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 310,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 18,
    paddingVertical: 6,
    marginBottom: 28,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  cardSub: {
    marginTop: 2,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  chip: {
    borderRadius: 9999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    backgroundColor: COLORS.statusPendingBg,
  },
  chipText: {
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.statusPending,
  },
  stepsTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 14,
  },
  stepDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  stepCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.bgElevated,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  stepCircleCurrent: {
    backgroundColor: COLORS.accent,
  },
  stepNumber: {
    fontSize: 14,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
  },
  stepNumberCurrent: {
    color: COLORS.bg,
  },
  stepTextContainer: {
    flex: 1,
  },
  stepHeading: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    marginBottom: 3,
  },
  stepDescription: {
    fontSize: 14.5,
    lineHeight: 20,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  bottomButtons: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
    backgroundColor: COLORS.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
});
