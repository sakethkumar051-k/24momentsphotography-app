import ShootRequirements from '../../components/ui/ShootRequirements';
import HelpCard from '../../components/ui/HelpCard';
import { SHOOT_LABELS, requirementsSummary, validateRequirements, type ServiceRequirements } from '../../lib/shoot-catalogue';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  TouchableOpacity,
  Pressable,
  Modal,
  Alert,
  TextInput,
  BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StaggerFadeIn } from '../../components/auth/AuthEntrance';
import { addDoc, collection, serverTimestamp, Timestamp } from 'firebase/firestore';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../lib/firebase';
import { bookingDateTime, locationError, phoneError } from '../../lib/validators';
import { useAuth } from '../../hooks/useAuth';
import { callFn } from '../../lib/callFn';
import { ScreenHeader, GoldButton, ServiceTypeIcon } from '../../components/ui';
import ProgressBar from '../../components/ui/ProgressBar';
import DetailRow from '../../components/ui/DetailRow';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, SERVICE_TYPE_LABELS } from '../../constants';
import type { ServiceType } from '../../types';
import { log } from '@/lib/log';

const SERVICES = Object.keys(SHOOT_LABELS) as ServiceType[];
const STEP_LABELS = ['Occasion', 'Date and time', 'Place', 'Details', 'Review'];

export default function BookScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ serviceType?: string | string[] }>();
  const { userDoc } = useAuth();
  
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

  const [serviceRequirements,setServiceRequirements] = useState<ServiceRequirements>({});
  const [customLabel,setCustomLabel] = useState('');
  // Booking Data
  const [serviceType, setServiceType] = useState<ServiceType | null>(null);
  const [eventDate, setEventDate] = useState<Date | null>(null);
  const [eventTime, setEventTime] = useState<Date | null>(null);
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');

  /** Android: native dialog. iOS: use modal + spinner (inline picker breaks layout in ScrollView). */
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [timePickerVisible, setTimePickerVisible] = useState(false);
  const [iosPickerOpen, setIosPickerOpen] = useState<null | 'date' | 'time'>(null);
  const [iosPickerDraft, setIosPickerDraft] = useState(() => new Date());

  const resetBookingFields = React.useCallback(() => {
    setEventDate(null);
    setEventTime(null);
    setLocation('');
    setNotes('');
    setServiceRequirements({});
    setCustomLabel('');
    setDatePickerVisible(false);
    setTimePickerVisible(false);
    setIosPickerOpen(null);
    setLoading(false);
  }, []);

  // Android hardware back steps back through the form before leaving it.
  useFocusEffect(
    React.useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (step > 1 && !loading) {
          setStep(step - 1);
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [step, loading]),
  );

  useFocusEffect(
    React.useCallback(() => {
      // Book is a hidden tab — the screen often stays mounted, so always clear
      // event/location fields when the user opens this flow again.
      resetBookingFields();
      const requested = Array.isArray(params.serviceType) ? params.serviceType[0] : params.serviceType;
      if (requested === 'wedding') {
        setServiceType(null);
        setStep(1);
        router.replace('/(customer)/wedding-inquiry');
        return;
      }
      const st = SERVICES.includes(requested as ServiceType) ? requested as ServiceType : null;
      setServiceType(st);
      setStep(st ? 2 : 1);
    }, [params.serviceType, resetBookingFields])
  );

  const canProceedStep1 = serviceType !== null;
  const canProceedWhen = eventDate !== null && eventTime !== null;
  const canProceedWhere = location.length >= 5;

  const handleNext = () => {
    if (step === 1 && canProceedStep1) setStep(2);
    else if (step === 2 && canProceedWhen) {
      if (!bookingDateTime(eventDate!, eventTime!)) {
        Alert.alert('Choose a future time', 'Select a date and time that has not passed.');
        return;
      }
      setStep(3);
    }
    else if (step === 3 && canProceedWhere) setStep(4);
    else if (step === 4) setStep(5);
  };

  const handleSubmit = async () => {
    if (loading) return;
    if (!userDoc?.uid) {
      Alert.alert('One moment', 'We are still loading your profile. Please try again in a few seconds.');
      return;
    }
    if (!serviceType || !eventDate || !eventTime || !location) return;
    const dateCombined = bookingDateTime(eventDate, eventTime);
    if (!dateCombined) {
      Alert.alert('Choose a future time', 'The selected date and time has passed. Please choose another time.');
      setStep(2);
      return;
    }
    const locErr = locationError(location, 5);
    if (locErr) {
      Alert.alert('Check the location', locErr);
      return;
    }
    const pErr = phoneError(userDoc.phone || '');
    if (pErr) {
      Alert.alert(
        'Update your phone number',
        'Add a valid 10-digit mobile on your profile before booking, so the studio can reach you.',
      );
      return;
    }

    if(serviceType === 'other' && !customLabel.trim()) { Alert.alert('Event name needed','Name your special event before submitting.'); return; }
    setLoading(true);
    try {
      const bookingData = {
        customerId: userDoc.uid,
        customerName: userDoc.name,
        customerPhone: userDoc.phone,
        serviceType,
        // Kept for older studio screens: derived from the requested crew.
        cameraCount: Math.max(
          1,
          (serviceRequirements.photography ?? 0) + (serviceRequirements.videography ?? 0),
        ),
        serviceRequirements: validateRequirements(serviceRequirements),
        customLabel: customLabel.trim() || null,
        eventDate: Timestamp.fromDate(dateCombined),
        eventLocation: location,
        eventLocationCoords: null,
        notes,
        specialRequests: notes,
        status: 'pending' as const,
        assignedPhotographerId: null,
        assignedPhotographerName: null,
        assignedPhotographerLocation: null,
        paymentStatus: 'unpaid' as const,
        paymentOrderId: null,
        paymentId: null,
        quotation: {
          status: 'draft' as const,
          totalAmount: null,
          lineItems: [],
          notes: '',
          version: 0,
          sentAt: null,
          acceptedAt: null,
        },
        advance: {
          status: 'not_requested' as const,
          percentage: null,
          amount: null,
          paidAmount: null,
          razorpayOrderId: null,
          razorpayPaymentId: null,
          requestedAt: null,
          paidAt: null,
        },
        totalInstallments: 0,
        paidInstallmentsCount: 0,
        deliveryStatus: 'pending' as const,
        adminNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const docRef = await addDoc(collection(db, 'bookings'), bookingData);
      try {
        await callFn('notifyBookingCreated', { bookingId: docRef.id });
      } catch {
        /* booking is saved; studio ping is best-effort */
      }

      resetBookingFields();
      setServiceType(null);
      setStep(1);

      router.replace({
        pathname: '/(customer)/booking-confirmed',
        params: {
          bookingId: docRef.id,
          serviceType: serviceType,
          eventDate: dateCombined.toISOString(),
        },
      });
    } catch (error) {
      log.info(error);
      Alert.alert('Error', 'Could not submit your booking. Please try again.');
      setLoading(false);
    }
  };


  const openPicker = (mode: 'date' | 'time') => {
    const current = mode === 'date' ? eventDate : eventTime;
    if (Platform.OS === 'ios') {
      setIosPickerDraft(current ? new Date(current.getTime()) : new Date());
      setIosPickerOpen(mode);
    } else if (mode === 'date') {
      setDatePickerVisible(true);
    } else {
      setTimePickerVisible(true);
    }
  };

  const renderStep1 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepHeader} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
        What are you celebrating?
      </Text>
      <Text style={styles.stepSubtext} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Pick the kind of shoot. You can add details later.
      </Text>
      <View style={styles.grid}>
        {SERVICES.map((type, index) => {
          const isSelected = serviceType === type;
          return (
            <StaggerFadeIn
              key={type}
              delay={index * 50}
              duration={360}
              offsetY={10}
              style={styles.optionWrap}
            >
              <TouchableOpacity
                style={[styles.optionCard, isSelected && styles.optionCardSelected]}
                onPress={() => {
                  // Weddings follow the dedicated multi-event planning flow
                  // (bride/groom sides, several functions, wedding dashboard) —
                  // a quick single-event booking would bypass all of it.
                  if (type === 'wedding') {
                    // Replace so Back from the wedding flow (or its
                    // confirmation) never lands on this half-filled form.
                    router.replace('/(customer)/wedding-inquiry');
                    return;
                  }
                  setServiceType(type);
                }}
                activeOpacity={0.8}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={SERVICE_TYPE_LABELS[type]}
              >
                <View style={[styles.optionIcon, isSelected && styles.optionIconSelected]}>
                  <ServiceTypeIcon type={type} size={24} />
                </View>
                <Text
                  style={styles.optionLabel}
                  numberOfLines={2}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                >
                  {SERVICE_TYPE_LABELS[type]}
                </Text>
                {isSelected && (
                  <View style={styles.checkmarkBadge}>
                    <Ionicons name="checkmark" size={14} color={COLORS.bg} />
                  </View>
                )}
              </TouchableOpacity>
            </StaggerFadeIn>
          );
        })}
      </View>
    </View>
  );

  const renderPickerRow = (
    mode: 'date' | 'time',
    label: string,
    value: string | null,
    placeholder: string,
    last?: boolean,
  ) => (
    <TouchableOpacity
      style={[styles.pickerRow, !last && styles.pickerRowDivider]}
      onPress={() => openPicker(mode)}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}: ${value}. Change` : placeholder}
    >
      <View style={styles.rowIcon}>
        <Ionicons
          name={mode === 'date' ? 'calendar-outline' : 'time-outline'}
          size={20}
          color={COLORS.textPrimary}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
        <Text
          style={[styles.pickerText, !value && styles.pickerPlaceholder]}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {value ?? placeholder}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
    </TouchableOpacity>
  );

  const renderStep2 = () => (
    <StaggerFadeIn duration={360} offsetY={12} style={styles.stepContent}>
      <Text style={styles.stepHeader} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
        When is your event?
      </Text>
      <Text style={styles.stepSubtext} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Choose the day and the time our crew should arrive.
      </Text>

      <View style={styles.card}>
        {renderPickerRow(
          'date',
          'Date',
          eventDate ? eventDate.toLocaleDateString('en-IN', { dateStyle: 'long' }) : null,
          'Select date',
        )}
        {renderPickerRow(
          'time',
          'Time',
          eventTime ? eventTime.toLocaleTimeString('en-IN', { timeStyle: 'short' }) : null,
          'Select time',
          true,
        )}
      </View>

      {Platform.OS === 'android' && datePickerVisible && (
        <DateTimePicker
          value={eventDate || new Date()}
          mode="date"
          minimumDate={new Date()}
          display="default"
          onChange={(event, selected) => {
            setDatePickerVisible(false);
            if (event.type === 'dismissed') return;
            if (selected) setEventDate(selected);
          }}
        />
      )}

      {Platform.OS === 'android' && timePickerVisible && (
        <DateTimePicker
          value={eventTime || new Date()}
          mode="time"
          display="default"
          onChange={(event, selected) => {
            setTimePickerVisible(false);
            if (event.type === 'dismissed') return;
            if (selected) setEventTime(selected);
          }}
        />
      )}
    </StaggerFadeIn>
  );

  const renderStep3 = () => (
    <StaggerFadeIn duration={360} offsetY={12} style={styles.stepContent}>
      <Text style={styles.stepHeader} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Where is it happening?
      </Text>
      <Text style={styles.stepSubtext} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Venue name or full address. Our crew will come here.
      </Text>

      <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Venue or address</Text>
      <TextInput
        style={styles.textInput}
        placeholder="For example, Sri Lakshmi Gardens, Kukatpally"
        placeholderTextColor={COLORS.textTertiary}
        value={location}
        onChangeText={setLocation}
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="next"
        maxLength={200}
        accessibilityLabel="Venue or address"
        maxFontSizeMultiplier={MAX_FONT_SCALE}
      />
      {location.length > 0 && location.length < 5 && (
        <Text style={styles.fieldHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Add a little more so the crew can find it.
        </Text>
      )}
    </StaggerFadeIn>
  );

  const renderStep4 = () => (
    <StaggerFadeIn duration={360} offsetY={12} style={styles.stepContent}>
      <Text style={[styles.fieldLabel, styles.fieldLabelSpaced]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Special requests (optional)
      </Text>
      <TextInput
        style={[styles.textInput, styles.textArea]}
        placeholder="Any moments or styles you want captured?"
        placeholderTextColor={COLORS.textTertiary}
        multiline
        numberOfLines={3}
        value={notes}
        onChangeText={setNotes}
        textAlignVertical="top"
        maxLength={500}
        returnKeyType="default"
        blurOnSubmit
        accessibilityLabel="Special requests (optional)"
        maxFontSizeMultiplier={MAX_FONT_SCALE}
      />
    </StaggerFadeIn>
  );

  const occasionTitle =
    customLabel.trim() || (serviceType ? SHOOT_LABELS[serviceType] ?? SERVICE_TYPE_LABELS[serviceType] : '');

  const renderReview = () => (
    <StaggerFadeIn duration={360} offsetY={12} style={styles.stepContent}>
      <Text style={styles.stepHeader} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Check and send
      </Text>
      <Text style={styles.stepSubtext} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Tap Back to change anything.
      </Text>

      <View style={styles.card}>
        <View style={styles.summaryHeader}>
          {serviceType ? (
            <View style={styles.rowIcon}>
              <ServiceTypeIcon type={serviceType} size={22} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={styles.summaryTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{occasionTitle}</Text>
            {!!customLabel.trim() && serviceType && (
              <Text style={styles.summarySubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {SHOOT_LABELS[serviceType] ?? SERVICE_TYPE_LABELS[serviceType]}
              </Text>
            )}
          </View>
        </View>

        <DetailRow
          label="When"
          value={`${eventDate?.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' }) ?? ''} at ${eventTime?.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) ?? ''}`}
        />
        <DetailRow label="Where" value={location} />
        <DetailRow label="Coverage" value={requirementsSummary(serviceRequirements)} />
        <DetailRow label="Contact" value={`${userDoc?.name ?? ''} (${userDoc?.phone ?? ''})`} />
        {notes ? (
          <View style={styles.notesBox}>
            <Text style={styles.notesLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Notes</Text>
            <Text style={styles.notesText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{notes}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.infoBox}>
        <Ionicons name="information-circle-outline" size={20} color={COLORS.textSecondary} />
        <Text style={styles.infoText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          We&apos;ll send your price within 24 hours. You only pay after accepting it.
        </Text>
      </View>
    </StaggerFadeIn>
  );

  const footer =
    step === 5
      ? { title: 'Send booking request', onPress: handleSubmit, disabled: false, loading: loading || !userDoc?.uid }
      : step === 4
        ? { title: 'Review', onPress: handleNext, disabled: false, loading: false }
        : {
            title: 'Continue',
            onPress: handleNext,
            disabled: step === 1 ? !canProceedStep1 : step === 2 ? !canProceedWhen : !canProceedWhere,
            loading: false,
          };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScreenHeader
          title="Book a shoot"
          onBack={() => {
            if (step > 1) setStep(step - 1);
            else router.back();
          }}
        />
        <View style={styles.progressWrapper}>
          <ProgressBar step={step} total={STEP_LABELS.length} label={STEP_LABELS[step - 1]} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {step === 1 && renderStep1()}
          {step === 2 && renderStep2()}
          {step === 3 && renderStep3()}
          {step === 4 && (
            <>
              <Text style={styles.stepHeader} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
                What would you like covered?
              </Text>
              {serviceType === 'other' && (
                <>
                  <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Event name</Text>
                  <TextInput
                    accessibilityLabel="Other event name"
                    placeholder="Name your special event"
                    placeholderTextColor={COLORS.textTertiary}
                    value={customLabel}
                    onChangeText={setCustomLabel}
                    maxLength={120}
                    style={[styles.textInput, styles.customLabelInput]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                  />
                </>
              )}
              <ShootRequirements type={serviceType ?? 'other'} value={serviceRequirements} onChange={setServiceRequirements} />
              {renderStep4()}
              <HelpCard context="Help me prepare a quotation for my shoot" />
            </>
          )}
          {step === 5 && renderReview()}
        </ScrollView>

        <View style={styles.footer}>
          <GoldButton
            title={footer.title}
            onPress={footer.onPress}
            disabled={footer.disabled}
            loading={footer.loading}
            size="lg"
          />
        </View>
      </KeyboardAvoidingView>

      {Platform.OS === 'ios' && (
        <Modal
          visible={iosPickerOpen !== null}
          transparent
          animationType="slide"
          onRequestClose={() => setIosPickerOpen(null)}
        >
          <View style={styles.modalBackdrop}>
            <Pressable
              style={styles.modalBackdropPress}
              onPress={() => setIosPickerOpen(null)}
              accessibilityLabel="Close picker"
            />
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <TouchableOpacity
                  onPress={() => setIosPickerOpen(null)}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={styles.modalHit}
                  accessibilityRole="button"
                >
                  <Text style={styles.modalCancel}>Cancel</Text>
                </TouchableOpacity>
                <Text style={styles.modalTitle}>
                  {iosPickerOpen === 'date' ? 'Event date' : 'Event time'}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    if (iosPickerOpen === 'date') {
                      setEventDate(new Date(iosPickerDraft.getTime()));
                    } else if (iosPickerOpen === 'time') {
                      setEventTime(new Date(iosPickerDraft.getTime()));
                    }
                    setIosPickerOpen(null);
                  }}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={[styles.modalHit, { alignItems: 'flex-end' }]}
                  accessibilityRole="button"
                >
                  <Text style={styles.modalDone}>Done</Text>
                </TouchableOpacity>
              </View>
              {iosPickerOpen !== null && (
                <DateTimePicker
                  value={iosPickerDraft}
                  mode={iosPickerOpen}
                  display="spinner"
                  themeVariant="dark"
                  minimumDate={iosPickerOpen === 'date' ? new Date() : undefined}
                  onChange={(_, d) => {
                    if (d) setIosPickerDraft(d);
                  }}
                />
              )}
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  progressWrapper: {
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  stepContent: {
    flex: 1,
  },
  stepHeader: {
    fontSize: 24,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  stepSubtext: {
    fontSize: 15.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    lineHeight: 22,
    marginBottom: 20,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  optionWrap: {
    width: '48.5%',
  },
  optionCard: {
    minHeight: 112,
    padding: 16,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    justifyContent: 'space-between',
  },
  optionCardSelected: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentBg,
  },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  optionIconSelected: {
    backgroundColor: 'rgba(201,168,76,0.18)',
  },
  optionLabel: {
    fontSize: 15.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    lineHeight: 20,
  },
  checkmarkBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: COLORS.accent,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
    paddingVertical: 4,
    marginBottom: 16,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 72,
    paddingVertical: 12,
  },
  pickerRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    fontSize: 13.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  pickerText: {
    fontSize: 16.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  pickerPlaceholder: {
    color: COLORS.textTertiary,
    fontFamily: FONTS.bodyMedium,
  },
  fieldLabel: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  fieldLabelSpaced: {
    marginTop: 24,
  },
  fieldHint: {
    marginTop: 8,
    fontSize: 13.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  textInput: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.bgElevated,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  customLabelInput: {
    marginBottom: 16,
  },
  textArea: {
    minHeight: 110,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
  },
  summaryTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  summarySubtitle: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  notesBox: {
    paddingVertical: 13,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  notesLabel: {
    fontSize: 13.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  notesText: {
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    lineHeight: 21,
  },
  infoBox: {
    flexDirection: 'row',
    padding: 16,
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.bgElevated,
  },
  infoText: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    lineHeight: 21,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'android' ? 16 : 8,
    backgroundColor: COLORS.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdropPress: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  modalSheet: {
    backgroundColor: COLORS.bgCard,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  modalHit: {
    minHeight: 48,
    minWidth: 64,
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 16.5,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  modalCancel: {
    fontSize: 16,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  modalDone: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
  },
});
