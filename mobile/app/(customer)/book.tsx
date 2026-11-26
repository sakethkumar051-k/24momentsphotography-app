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
  ImageBackground,
  BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StaggerFadeIn } from '../../components/auth/AuthEntrance';
import { addDoc, collection, serverTimestamp, Timestamp } from 'firebase/firestore';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { db } from '../../lib/firebase';
import { bookingDateTime, locationError, phoneError } from '../../lib/validators';
import { useAuth } from '../../hooks/useAuth';
import { callFn } from '../../lib/callFn';
import { ScreenHeader, GoldButton, GlassView, ServiceTypeIcon } from '../../components/ui';
import { COLORS, FONTS, SERVICE_TYPE_LABELS } from '../../constants';
import type { ServiceType } from '../../types';
import { log } from '@/lib/log';

const SERVICES = Object.keys(SHOOT_LABELS) as ServiceType[];
const STEP_LABELS = ['Occasion', 'When', 'Where', 'Details', 'Review'];

interface AnimatedGlassCardProps {
  delay: number;
  intensity: number;
  style: any;
  children: React.ReactNode;
}

function AnimatedGlassCard({ delay, intensity, style, children }: AnimatedGlassCardProps) {
  return (
    <StaggerFadeIn delay={delay} duration={500} offsetY={14} style={style}>
      <GlassView intensity={intensity} style={{ flex: 1 }}>
        {children}
      </GlassView>
    </StaggerFadeIn>
  );
}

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

  const renderProgress = () => {
    return (
      <View
        style={styles.progressWrapper}
        accessible
        accessibilityLabel={`Step ${step} of 5: ${STEP_LABELS[step - 1]}`}
      >
        <GlassView intensity={40} style={styles.progressGlass}>
          <View style={styles.progressContainer}>
            {[1, 2, 3, 4, 5].map((i) => {
              const active = step >= i;
              const completed = step > i;
              return (
                <React.Fragment key={i}>
                  <View style={[styles.progressDot, active ? styles.dotActive : styles.dotInactive]}>
                    {completed && <Ionicons name="checkmark" size={10} color="#0A0A0F" style={{ marginTop: 1 }} />}
                  </View>
                  {i < 5 && (
                    <View style={[styles.progressLine, active ? styles.lineActive : styles.lineInactive]} />
                  )}
                </React.Fragment>
              );
            })}
          </View>
          <View style={styles.progressLabelRow}>
            {STEP_LABELS.map((label, i) => (
              <Text
                key={label}
                style={[styles.progressLabel, step >= i + 1 && { color: COLORS.accent }]}
                numberOfLines={1}
              >
                {label}
              </Text>
            ))}
          </View>
        </GlassView>
      </View>
    );
  };

  const renderStep1 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepHeader}>What are you celebrating?</Text>
      <View style={styles.grid}>
        {SERVICES.map((type, index) => {
          const isSelected = serviceType === type;
          return (
            <AnimatedGlassCard
              key={type}
              delay={index * 80}
              intensity={isSelected ? 50 : 30}
              style={[
                styles.serviceCardWrapper,
                isSelected && styles.serviceCardSelectedWrapper
              ]}
            >
              <TouchableOpacity
                style={[styles.serviceCardInner, isSelected && styles.serviceCardSelectedInner]}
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
                activeOpacity={0.7}
              >
                {isSelected && (
                  <View style={styles.checkmarkBadge}>
                    <Ionicons name="checkmark" size={12} color="#0A0A0F" />
                  </View>
                )}
                <View style={styles.serviceIconWrap}>
                  <ServiceTypeIcon type={type} size={36} />
                </View>
                <Text style={[styles.serviceName, isSelected && { color: COLORS.accent }]}>
                  {SERVICE_TYPE_LABELS[type]}
                </Text>
              </TouchableOpacity>
            </AnimatedGlassCard>
          );
        })}
      </View>

      <GoldButton
        title="Next"
        onPress={handleNext}
        disabled={!canProceedStep1}
        style={styles.actionButton}
      />
    </View>
  );

  const renderStep2 = () => (
    <StaggerFadeIn duration={420} offsetY={16} style={styles.stepContent}>
      <Text style={styles.stepHeader}>When is your event?</Text>

      <GlassView intensity={30} style={styles.glassFieldGroup}>
        <View style={styles.fieldItem}>
          <Text style={styles.label}>DATE</Text>
          <TouchableOpacity
            style={styles.pickerRow}
            onPress={() => {
              if (Platform.OS === 'ios') {
                setIosPickerDraft(eventDate ? new Date(eventDate.getTime()) : new Date());
                setIosPickerOpen('date');
              } else {
                setDatePickerVisible(true);
              }
            }}
          >
            <Ionicons name="calendar" size={18} color={COLORS.accent} />
            <Text style={[styles.pickerText, !eventDate && { color: '#8A8A9A' }]}>
              {eventDate ? eventDate.toLocaleDateString('en-IN', { dateStyle: 'long' }) : 'Select Date'}
            </Text>
            {!eventDate && <Ionicons name="chevron-forward" size={16} color="#55555F" />}
          </TouchableOpacity>
        </View>

        <View style={styles.divider} />

        <View style={styles.fieldItem}>
          <Text style={styles.label}>TIME</Text>
          <TouchableOpacity
            style={styles.pickerRow}
            onPress={() => {
              if (Platform.OS === 'ios') {
                setIosPickerDraft(eventTime ? new Date(eventTime.getTime()) : new Date());
                setIosPickerOpen('time');
              } else {
                setTimePickerVisible(true);
              }
            }}
          >
            <Ionicons name="time" size={18} color={COLORS.accent} />
            <Text style={[styles.pickerText, !eventTime && { color: '#8A8A9A' }]}>
              {eventTime ? eventTime.toLocaleTimeString('en-IN', { timeStyle: 'short' }) : 'Select Time'}
            </Text>
            {!eventTime && <Ionicons name="chevron-forward" size={16} color="#55555F" />}
          </TouchableOpacity>
        </View>
      </GlassView>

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

      <GoldButton
        title="Next"
        onPress={handleNext}
        disabled={!canProceedWhen}
        style={styles.actionButton}
      />
    </StaggerFadeIn>
  );

  const renderStep3 = () => (
    <StaggerFadeIn duration={420} offsetY={16} style={styles.stepContent}>
      <Text style={styles.stepHeader}>Where is it happening?</Text>
      <Text style={styles.stepSubtext}>
        Venue name or full address — our crew will come here.
      </Text>

      <GlassView intensity={25} style={styles.glassInputWrapper}>
        <TextInput
          style={styles.textInput}
          placeholder="Venue or address"
          placeholderTextColor="#8A8A9A"
          value={location}
          onChangeText={setLocation}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="next"
          maxLength={200}
        />
      </GlassView>

      <GoldButton
        title="Next"
        onPress={handleNext}
        disabled={!canProceedWhere}
        style={styles.actionButton}
      />
    </StaggerFadeIn>
  );

  const renderStep4 = () => (
    <StaggerFadeIn duration={420} offsetY={16} style={styles.stepContent}>
      <Text style={styles.labelOutside}>SPECIAL REQUESTS (OPTIONAL)</Text>
      <GlassView intensity={25} style={styles.glassInputWrapper}>
        <TextInput
          style={[styles.textInput, styles.textArea]}
          placeholder="Any specific vibes or moments to capture?"
          placeholderTextColor="#8A8A9A"
          multiline
          numberOfLines={3}
          value={notes}
          onChangeText={setNotes}
          textAlignVertical="top"
          maxLength={500}
          returnKeyType="default"
          blurOnSubmit
        />
      </GlassView>

      <GoldButton
        title="Review"
        onPress={handleNext}
        style={styles.actionButton}
      />
    </StaggerFadeIn>
  );
  const renderReview = () => (
    <StaggerFadeIn duration={420} offsetY={16} style={styles.stepContent}>
      <Text style={styles.stepHeader}>Review &amp; Submit</Text>

      <AnimatedGlassCard delay={0} intensity={60} style={styles.summaryCardWrapper}>
        <View style={styles.summaryCardInner}>
          <View style={styles.summaryHeader}>
            {serviceType ? (
              <View style={styles.summaryIconWrap}>
                <ServiceTypeIcon type={serviceType} size={40} />
              </View>
            ) : null}
            <View style={{ marginLeft: 16 }}>
              <Text style={styles.summaryTitle}>
                {customLabel.trim() || (serviceType ? SHOOT_LABELS[serviceType] ?? SERVICE_TYPE_LABELS[serviceType] : '')}
              </Text>
              {!!customLabel.trim() && serviceType && (
                <Text style={styles.summarySubtitle}>{SHOOT_LABELS[serviceType] ?? SERVICE_TYPE_LABELS[serviceType]}</Text>
              )}
            </View>
          </View>

          <View style={styles.summaryDivider} />

          <View style={styles.summaryRow}>
            <Ionicons name="calendar-outline" size={20} color={COLORS.accent} />
            <Text style={styles.summaryRowText}>
              {eventDate?.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })} at {eventTime?.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Ionicons name="location-outline" size={20} color={COLORS.accent} />
            <Text style={styles.summaryRowText}>{location}</Text>
          </View>

          <View style={styles.summaryRow}>
            <Ionicons name="camera-outline" size={20} color={COLORS.accent} />
            <Text style={styles.summaryRowText}>{requirementsSummary(serviceRequirements)}</Text>
          </View>

          <View style={styles.summaryRow}>
            <Ionicons name="person-outline" size={20} color={COLORS.accent} />
            <Text style={styles.summaryRowText}>{userDoc?.name} ({userDoc?.phone})</Text>
          </View>

          {notes ? (
            <View style={styles.notesBox}>
              <Text style={styles.notesLabel}>Notes:</Text>
              <Text style={styles.notesText}>{notes}</Text>
            </View>
          ) : null}
        </View>
      </AnimatedGlassCard>

      <View style={styles.infoBoxWrapper}>
        <GlassView intensity={20} style={styles.infoBox}>
          <Ionicons name="information-circle" size={20} color={COLORS.accent} />
          <Text style={styles.infoText}>
            We&apos;ll send your price within 24 hours. You only pay after accepting it.
          </Text>
        </GlassView>
      </View>

      <GoldButton
        title="Submit Request"
        onPress={handleSubmit}
        loading={loading || !userDoc?.uid}
        style={styles.confirmButton}
      />
    </StaggerFadeIn>
  );

  return (
    <ImageBackground 
      source={require('../../assets/bokeh-bg.png')} 
      style={styles.background}
      resizeMode="cover"
    >
      <LinearGradient 
        colors={['rgba(10,10,15,0.85)', 'rgba(10,10,15,0.98)']} 
        style={StyleSheet.absoluteFillObject} 
      />
      
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScreenHeader
            title="Book a Session"
            onBack={() => {
              if (step > 1) setStep(step - 1);
              else router.back();
            }}
          />

          <ScrollView 
            contentContainerStyle={styles.scrollContent} 
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {renderProgress()}
            
            {step === 1 && renderStep1()}
            {step === 2 && renderStep2()}
            {step === 3 && renderStep3()}
            {step === 4 && (
              <>
                <Text style={styles.stepHeader}>What would you like covered?</Text>
                {serviceType === 'other' && (
                  <TextInput
                    accessibilityLabel="Other event name"
                    placeholder="Name your special event"
                    placeholderTextColor={COLORS.textSecondary}
                    value={customLabel}
                    onChangeText={setCustomLabel}
                    maxLength={120}
                    style={{ color: COLORS.textPrimary, padding: 16 }}
                  />
                )}
                <ShootRequirements type={serviceType ?? 'other'} value={serviceRequirements} onChange={setServiceRequirements} />
                {renderStep4()}
                <HelpCard context="Help me prepare a quotation for my shoot" />
              </>
            )}
            {step === 5 && renderReview()}
            
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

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
            />
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <TouchableOpacity
                  onPress={() => setIosPickerOpen(null)}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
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
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  background: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 100,
  },
  progressWrapper: {
    alignItems: 'center',
    marginBottom: 24,
  },
  progressGlass: {
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressLabelRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
    marginHorizontal: -22,
  },
  progressLabel: {
    width: 64,
    textAlign: 'center',
    fontSize: 10,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
  },
  progressDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  dotInactive: {
    backgroundColor: 'transparent',
    borderColor: '#FFFFFF',
    opacity: 0.5,
  },
  progressLine: {
    width: 40,
    height: 2,
    marginHorizontal: 8,
  },
  lineActive: {
    backgroundColor: COLORS.accent,
  },
  lineInactive: {
    backgroundColor: '#FFFFFF',
    opacity: 0.2,
  },
  stepContent: {
    flex: 1,
  },
  stepHeader: {
    fontSize: 22,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginBottom: 20,
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  stepSubtext: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: -12,
    marginBottom: 20,
    lineHeight: 19,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  serviceCardWrapper: {
    width: '48%',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  serviceCardSelectedWrapper: {
    borderColor: 'rgba(201,168,76,0.6)',
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  serviceCardInner: {
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 120,
  },
  serviceCardSelectedInner: {
    // any extra inner styling
  },
  serviceIconWrap: {
    marginBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(201,168,76,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceName: {
    fontSize: 15,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  checkmarkBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: COLORS.accent,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButton: {
    marginTop: 32,
  },
  glassFieldGroup: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    marginBottom: 24,
  },
  fieldItem: {
    padding: 16,
  },
  label: {
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    color: '#8A8A9A',
    letterSpacing: 1,
    marginBottom: 8,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pickerText: {
    fontSize: 16,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.05)',
    marginHorizontal: 16,
  },
  labelOutside: {
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    color: '#8A8A9A',
    letterSpacing: 1,
    marginBottom: 8,
    marginLeft: 4,
  },
  glassInputWrapper: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    marginBottom: 20,
  },
  textInput: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
  },
  textArea: {
    minHeight: 100,
  },
  summaryCardWrapper: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    marginBottom: 24,
  },
  summaryCardInner: {
    padding: 24,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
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
  summaryDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginVertical: 20,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 12,
  },
  summaryRowText: {
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    flex: 1,
  },
  notesBox: {
    marginTop: 8,
    padding: 12,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 8,
  },
  notesLabel: {
    fontSize: 12,
    fontFamily: FONTS.headingMedium,
    color: COLORS.accent,
    marginBottom: 4,
  },
  notesText: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  infoBoxWrapper: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.25)',
    marginBottom: 32,
  },
  infoBox: {
    flexDirection: 'row',
    padding: 16,
    alignItems: 'center',
    gap: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    lineHeight: 18,
  },
  confirmButton: {
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 10,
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
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: {
    fontSize: 16,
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
    fontFamily: FONTS.headingMedium,
    color: COLORS.accent,
  },
});
