import ShootRequirements from '../../components/ui/ShootRequirements';
import HelpCard from '../../components/ui/HelpCard';
import { EVENT_LABELS, requirementsSummary, validateRequirements, type ServiceRequirements, type CoverageSide } from '../../lib/shoot-catalogue';
import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Platform,
  KeyboardAvoidingView,
  Modal,
  Alert,
  BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  collection,
  doc as fsDoc,
} from 'firebase/firestore';
import DateTimePicker from '@react-native-community/datetimepicker';

import { LinearGradient } from 'expo-linear-gradient';
import { db } from '../../lib/firebase';
import { useAuth } from '../../hooks/useAuth';
import { callFn } from '../../lib/callFn';
import { ScreenHeader, GoldButton, GlassView } from '../../components/ui';
import {
  COLORS,
  FONTS,
  WEDDING_EVENT_FULL_LABELS,
  WEDDING_EVENT_ICONS,
  formatDate,
} from '../../constants';
import type { WeddingEventType } from '../../types';
import { log } from '@/lib/log';
import {
  digitsOnly,
  isValidOptionalTimeRange,
  locationError,
  nameError,
  normalizeIndianMobile,
  phoneError,
} from '../../lib/validators';

type Step = 1 | 2 | 3;

interface EventDraft {
  serviceRequirements: ServiceRequirements;
  coverageSide?: CoverageSide;
  customLabel: string;
  enabled: boolean;
  date: Date | null;
  startTime: string;
  endTime: string;
  location: string;
}

const EVENT_ORDER = Object.keys(EVENT_LABELS) as WeddingEventType[];

function emptyDraft(): EventDraft {
  return { serviceRequirements: {}, customLabel: '', enabled: false, date: null, startTime: '', endTime: '', location: '' };
}

export default function WeddingInquiryScreen() {
  const router = useRouter();
  const { user, userDoc } = useAuth();

  const [step, setStep] = useState<Step>(1);
  const [submitting, setSubmitting] = useState(false);
  // Reuse the same identifier after a timeout so retry cannot create another
  // enquiry; a fresh visit to this screen gets a new one (see focus reset).
  const [requestId, setRequestId] = useState(() => fsDoc(collection(db, 'weddings')).id);

  // Step 1
  const [brideName, setBrideName] = useState('');
  const [brideSideContact, setBrideSideContact] = useState('');
  const [groomName, setGroomName] = useState('');
  const [groomSideContact, setGroomSideContact] = useState('');
  const [weddingDate, setWeddingDate] = useState<Date | null>(null);
  const [primaryLocation, setPrimaryLocation] = useState('');

  // Step 2 — Wedding is default-on and required
  const [events, setEvents] = useState<Record<WeddingEventType, EventDraft>>(
    () => {
      const base = {} as Record<WeddingEventType, EventDraft>;
      EVENT_ORDER.forEach((k) => (base[k] = emptyDraft()));
      base.wedding.enabled = true;
      return base;
    },
  );

  const [deliverables, setDeliverables] = useState({
    photos: true,
    videos: true,
    album: false,
    droneShots: false,
    cinematicFilm: false,
  });

  // Date picker state
  const [pickerTarget, setPickerTarget] = useState<
    null | { kind: 'main' } | { kind: 'event'; key: WeddingEventType }
  >(null);
  const [pickerDraft, setPickerDraft] = useState<Date>(new Date());
  const [expandedEvent, setExpandedEvent] = useState<WeddingEventType | null>('wedding');

  // This hidden tab stays mounted, so a finished or abandoned enquiry would
  // otherwise reappear (with the old requestId, which the server would treat
  // as a retry of the earlier submission). Start clean on every fresh visit.
  const visitedRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (visitedRef.current) {
        setStep(1);
        setSubmitting(false);
        setBrideName('');
        setBrideSideContact('');
        setGroomName('');
        setGroomSideContact('');
        setWeddingDate(null);
        setPrimaryLocation('');
        setEvents(() => {
          const base = {} as Record<WeddingEventType, EventDraft>;
          EVENT_ORDER.forEach((k) => (base[k] = emptyDraft()));
          base.wedding.enabled = true;
          return base;
        });
        setDeliverables({ photos: true, videos: true, album: false, droneShots: false, cinematicFilm: false });
        setPickerTarget(null);
        setExpandedEvent('wedding');
        setRequestId(fsDoc(collection(db, 'weddings')).id);
      }
      visitedRef.current = true;
    }, []),
  );

  // Android hardware back walks back through the steps before leaving.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (step > 1 && !submitting) {
          setStep((step - 1) as Step);
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [step, submitting]),
  );

  const canProceed1 =
    !nameError(brideName) &&
    !nameError(groomName) &&
    weddingDate !== null &&
    !locationError(primaryLocation, 3) &&
    !phoneError(brideSideContact, { optional: true }) &&
    !phoneError(groomSideContact, { optional: true });

  const enabledEvents = EVENT_ORDER.filter((k) => events[k].enabled);
  const canProceed2 =
    events.wedding.enabled &&
    events.wedding.date !== null &&
    enabledEvents.every(
      (k) =>
        events[k].date !== null &&
        (k !== 'other' || events[k].customLabel.trim().length > 0) &&
        isValidOptionalTimeRange(events[k].startTime, events[k].endTime),
    );

  function toggleEvent(key: WeddingEventType) {
    if (key === 'wedding') return; // wedding is required
    setExpandedEvent((current) => current === key ? null : key);
    setEvents((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        enabled: !prev[key].enabled,
        location: prev[key].location || primaryLocation,
      },
    }));
  }

  function updateEvent<K extends keyof EventDraft>(
    key: WeddingEventType,
    field: K,
    value: EventDraft[K],
  ) {
    setEvents((prev) => ({ ...prev, [key]: { ...prev[key], [field]: value } }));
  }

  function openDatePicker(target: typeof pickerTarget) {
    if (!target) return;
    const existing =
      target.kind === 'main' ? weddingDate : events[target.key].date;
    setPickerDraft(existing ?? new Date());
    setPickerTarget(target);
  }

  function confirmDatePicker(selectedDate?: Date) {
    if (!pickerTarget) return;
    // Android supplies the picked date in this callback. Reading pickerDraft
    // immediately after setPickerDraft would use the previous render's value.
    const confirmed = selectedDate ?? pickerDraft;
    if (pickerTarget.kind === 'main') {
      setWeddingDate(confirmed);
      setEvents((prev) => ({
        ...prev,
        wedding: {
          ...prev.wedding,
          date: !prev.wedding.date ||
            (weddingDate && prev.wedding.date.getTime() === weddingDate.getTime())
            ? confirmed
            : prev.wedding.date,
        },
      }));
    }
    else updateEvent(pickerTarget.key, 'date', confirmed);
    setPickerTarget(null);
  }

  function proceed() {
    if (step === 1 && !canProceed1) {
      const reason = nameError(brideName)
        ? `Bride name: ${nameError(brideName)}`
        : nameError(groomName)
          ? `Groom name: ${nameError(groomName)}`
          : !weddingDate
            ? 'Select the main wedding date.'
            : locationError(primaryLocation, 3)
              ? `Venue: ${locationError(primaryLocation, 3)}`
              : phoneError(brideSideContact, { optional: true })
                ? `Bride contact: ${phoneError(brideSideContact, { optional: true })}`
                : `Groom contact: ${phoneError(groomSideContact, { optional: true })}`;
      Alert.alert('Complete couple details', reason);
      return;
    }
    if (step === 2 && !canProceed2) {
      const missing = enabledEvents.find((key) => !events[key].date ||
        !isValidOptionalTimeRange(events[key].startTime, events[key].endTime));
      if (missing) {
        setExpandedEvent(missing);
        Alert.alert('Check event details',
          !events[missing].date
            ? `Select a date for ${WEDDING_EVENT_FULL_LABELS[missing]}.`
            : `Enter both valid times for ${WEDDING_EVENT_FULL_LABELS[missing]}, or leave both blank.`);
      }
      return;
    }
    if (step < 3) setStep((step + 1) as Step);
  }

  async function handleSubmit() {
    if (submitting) return;
    if (!user?.uid || !userDoc) {
      Alert.alert('One moment', 'We are still loading your profile. Please try again in a few seconds.');
      return;
    }
    if (!weddingDate) return;
    const pErr = phoneError(userDoc.phone || '');
    if (pErr) {
      Alert.alert(
        'Update your phone number',
        'Add a valid 10-digit mobile on your profile so the studio can reach you.',
      );
      return;
    }
    setSubmitting(true);
    try {
      const { weddingId } = await callFn<{ weddingId: string }>('submitWeddingInquiry', {
        requestId,
        brideName: brideName.trim(),
        groomName: groomName.trim(),
        brideSideContact: brideSideContact.trim() ? normalizeIndianMobile(brideSideContact) : null,
        groomSideContact: groomSideContact.trim() ? normalizeIndianMobile(groomSideContact) : null,
        weddingDateMillis: weddingDate.getTime(),
        primaryLocation: primaryLocation.trim(),
        deliverables: { cameras: 0, ...deliverables },
        notes: '',
        events: enabledEvents.map(key => ({
          eventType: key,
          customLabel: events[key].customLabel.trim() || null,
          serviceRequirements: validateRequirements(events[key].serviceRequirements),
          ...(events[key].coverageSide ? { coverageSide: events[key].coverageSide } : {}),
          eventDateMillis: events[key].date!.getTime(),
          startTime: events[key].startTime,
          endTime: events[key].endTime,
          location: events[key].location.trim() || primaryLocation.trim(),
        })),
      });
      try {
        await callFn('notifyWeddingInquiry', { weddingId });
      } catch {
        /* inquiry is saved; studio ping is best-effort */
      }
      router.replace({
        pathname: '/(customer)/wedding-submitted',
        params: { weddingId },
      });
    } catch (err) {
      const e = err as { code?: string; message?: string };
      log.warn('wedding inquiry submit failed', {
        code: e?.code,
        message: e?.message,
        full: err,
      });
      Alert.alert(
        'Submission failed',
        e?.message
          ? `Could not submit your enquiry. ${e.message}`
          : 'Could not submit your enquiry. Please try again.',
      );
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <View pointerEvents="none" style={styles.ambient}>
        <LinearGradient
          colors={['rgba(201,168,76,0.16)', 'rgba(201,168,76,0)']}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <ScreenHeader
        title="Wedding enquiry"
        onBack={() => (step === 1 ? router.back() : setStep((step - 1) as Step))}
      />
      <ProgressPills step={step} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {step === 1 && (
            <Step1
              brideName={brideName}
              setBrideName={setBrideName}
              brideSideContact={brideSideContact}
              setBrideSideContact={setBrideSideContact}
              groomName={groomName}
              setGroomName={setGroomName}
              groomSideContact={groomSideContact}
              setGroomSideContact={setGroomSideContact}
              weddingDate={weddingDate}
              onPickDate={() => openDatePicker({ kind: 'main' })}
              primaryLocation={primaryLocation}
              setPrimaryLocation={setPrimaryLocation}
            />
          )}

          {step === 2 && (
            <Step2
              events={events}
              toggleEvent={toggleEvent}
              expandedEvent={expandedEvent}
              setExpandedEvent={setExpandedEvent}
              openEventDate={(key) => openDatePicker({ kind: 'event', key })}
              updateEvent={updateEvent}
              deliverables={deliverables}
              setDeliverables={setDeliverables}
              primaryLocation={primaryLocation}
            />
          )}

          {step === 3 && (
            <Step3
              brideName={brideName}
              groomName={groomName}
              weddingDate={weddingDate}
              primaryLocation={primaryLocation}
              events={events}
              deliverables={deliverables}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        {step < 3 ? (
          <GoldButton
            title="Next"
            onPress={proceed}
          />
        ) : (
          <GoldButton
            title={userDoc ? 'Submit enquiry' : 'Loading your profile…'}
            onPress={handleSubmit}
            loading={submitting || !userDoc}
            icon="send"
          />
        )}
      </View>

      {pickerTarget !== null && (
        <DatePickerModal
          value={pickerDraft}
          onChange={setPickerDraft}
          onCancel={() => setPickerTarget(null)}
          onConfirm={confirmDatePicker}
        />
      )}
    </SafeAreaView>
  );
}

// ───────────────────────────────────────────────────────────
// Sub-components
// ───────────────────────────────────────────────────────────

function ProgressPills({ step }: { step: Step }) {
  const labels: Record<Step, string> = {
    1: 'Couple Info',
    2: 'Events',
    3: 'Review',
  };
  return (
    <View style={styles.progressWrap}>
      {[1, 2, 3].map((i) => {
        const active = step >= i;
        return (
          <View key={i} style={styles.progressItem}>
            <View
              style={[styles.progressDot, active ? styles.dotActive : styles.dotInactive]}
            >
              <Text style={[styles.dotText, active && styles.dotTextActive]}>
                {i}
              </Text>
            </View>
            <Text
              style={[
                styles.progressLabel,
                active && styles.progressLabelActive,
              ]}
            >
              {labels[i as Step]}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function Step1({
  brideName,
  setBrideName,
  brideSideContact,
  setBrideSideContact,
  groomName,
  setGroomName,
  groomSideContact,
  setGroomSideContact,
  weddingDate,
  onPickDate,
  primaryLocation,
  setPrimaryLocation,
}: {
  brideName: string;
  setBrideName: (v: string) => void;
  brideSideContact: string;
  setBrideSideContact: (v: string) => void;
  groomName: string;
  setGroomName: (v: string) => void;
  groomSideContact: string;
  setGroomSideContact: (v: string) => void;
  weddingDate: Date | null;
  onPickDate: () => void;
  primaryLocation: string;
  setPrimaryLocation: (v: string) => void;
}) {
  return (
    <View>
      <Text style={styles.stepTitle}>Tell us about the couple</Text>
      <Text style={styles.stepSubtitle}>
        Bride and groom families share one login. After you send this, both
        sides open the same wedding: tap Bride to see her team, Groom to see
        his.
      </Text>
      <View style={styles.previewBox}>
        <Text style={styles.previewKicker}>WHAT EACH SIDE WILL SEE</Text>
        <Text style={styles.previewLine}>
          Bride tab — {brideName.trim() || 'bride'}&apos;s photographers
        </Text>
        <Text style={styles.previewLine}>
          Groom tab — {groomName.trim() || 'groom'}&apos;s photographers
        </Text>
      </View>

      <SectionLabel text="BRIDE" />
      <LabeledInput
        label="Bride Name"
        required
        value={brideName}
        onChangeText={setBrideName}
        placeholder="e.g. Ananya"
      />
      <LabeledInput
        label="Bride Side Contact"
        value={brideSideContact}
        onChangeText={(value) => setBrideSideContact(digitsOnly(value).slice(0, 10))}
        placeholder="10-digit mobile (optional)"
        keyboardType="phone-pad"
      />

      <SectionLabel text="GROOM" />
      <LabeledInput
        label="Groom Name"
        required
        value={groomName}
        onChangeText={setGroomName}
        placeholder="e.g. Rahul"
      />
      <LabeledInput
        label="Groom Side Contact"
        value={groomSideContact}
        onChangeText={(value) => setGroomSideContact(digitsOnly(value).slice(0, 10))}
        placeholder="10-digit mobile (optional)"
        keyboardType="phone-pad"
      />

      <SectionLabel text="WEDDING" />
      <Text style={styles.fieldLabel}>
        Main Wedding Date <Text style={{ color: COLORS.error }}>*</Text>
      </Text>
      <TouchableOpacity onPress={onPickDate} style={styles.datePickBtn}>
        <Ionicons name="calendar-outline" size={18} color={COLORS.accent} />
        <Text style={styles.datePickText}>
          {weddingDate ? formatDate(weddingDate) : 'Pick a date'}
        </Text>
      </TouchableOpacity>

      <View style={{ height: 16 }} />

      <LabeledInput
        label="Primary Venue / Location"
        required
        value={primaryLocation}
        onChangeText={setPrimaryLocation}
        placeholder="e.g. Taj Falaknuma, Hyderabad"
      />
    </View>
  );
}

function Step2({
  events,
  toggleEvent,
  expandedEvent,
  setExpandedEvent,
  openEventDate,
  updateEvent,
  deliverables,
  setDeliverables,
  primaryLocation,
}: {
  events: Record<WeddingEventType, EventDraft>;
  toggleEvent: (k: WeddingEventType) => void;
  expandedEvent: WeddingEventType | null;
  setExpandedEvent: (k: WeddingEventType | null) => void;
  openEventDate: (k: WeddingEventType) => void;
  updateEvent: <K extends keyof EventDraft>(
    k: WeddingEventType,
    field: K,
    value: EventDraft[K],
  ) => void;
  deliverables: {
    photos: boolean;
    videos: boolean;
    album: boolean;
    droneShots: boolean;
    cinematicFilm: boolean;
  };
  setDeliverables: React.Dispatch<
    React.SetStateAction<{
      photos: boolean;
      videos: boolean;
      album: boolean;
      droneShots: boolean;
      cinematicFilm: boolean;
    }>
  >;
  primaryLocation: string;
}) {
  return (
    <View>
      <Text style={styles.stepTitle}>Which events need coverage?</Text>
      <Text style={styles.stepSubtitle}>
        Select every function you want us to shoot. The main Wedding is
        included by default.
      </Text>

      {EVENT_ORDER.map((key) => {
        const draft = events[key];
        const checked = draft.enabled;
        const isRequired = key === 'wedding';
        return (
          <View
            key={key}
            style={[
              styles.eventCard,
              checked && styles.eventCardActive,
            ]}
          >
            <View style={styles.eventHeader}>
              <TouchableOpacity
                onPress={() => toggleEvent(key)}
                disabled={isRequired}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                accessibilityLabel={`Include ${WEDDING_EVENT_FULL_LABELS[key]}`}
                style={styles.eventCheckTouch}
              >
                <View
                style={[
                  styles.eventCheckbox,
                  checked && styles.eventCheckboxActive,
                ]}
                >
                  {checked && <Ionicons name="checkmark" size={14} color={COLORS.bg} />}
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.eventTitleTouch}
                onPress={() => checked ? setExpandedEvent(expandedEvent === key ? null : key) : toggleEvent(key)}
                accessibilityRole="button"
                accessibilityState={{ expanded: checked && expandedEvent === key }}
              >
              <Ionicons
                name={
                  WEDDING_EVENT_ICONS[key] as keyof typeof Ionicons.glyphMap
                }
                size={18}
                color={checked ? COLORS.accent : COLORS.textSecondary}
                style={{ marginRight: 10 }}
              />
              <Text
                style={[
                  styles.eventName,
                  checked && { color: COLORS.textPrimary },
                ]}
              >
                {WEDDING_EVENT_FULL_LABELS[key]}
              </Text>
              {isRequired && (
                <Text style={styles.requiredTag}>Required</Text>
              )}
              {checked && <Ionicons name={expandedEvent === key ? 'chevron-up' : 'chevron-down'} size={17} color={COLORS.textSecondary} />}
              </TouchableOpacity>
            </View>

            {checked && expandedEvent !== key && (
              <Text style={styles.eventSummary}>
                {draft.date ? formatDate(draft.date) : 'Date needed'}
                {draft.location.trim() ? ` · ${draft.location.trim()}` : ''}
              </Text>
            )}

            {checked && expandedEvent === key && (
              <View style={styles.eventInner}>
                {key === 'other' && <TextInput accessibilityLabel="Other event name" placeholder="Name your special event" placeholderTextColor={COLORS.textTertiary} value={draft.customLabel} maxLength={120} onChangeText={v=>updateEvent(key,'customLabel',v)} style={styles.input}/>}
                <ShootRequirements type={key} value={draft.serviceRequirements} onChange={v=>updateEvent(key,'serviceRequirements',v)} side={draft.coverageSide} onSideChange={v=>updateEvent(key,'coverageSide',v)}/>
                <Text style={styles.fieldLabelSmall}>Date</Text>
                <TouchableOpacity
                  onPress={() => openEventDate(key)}
                  style={styles.datePickBtnSmall}
                >
                  <Ionicons
                    name="calendar-outline"
                    size={14}
                    color={COLORS.accent}
                  />
                  <Text style={styles.datePickTextSmall}>
                    {draft.date ? formatDate(draft.date) : 'Pick date'}
                  </Text>
                </TouchableOpacity>

                <View style={styles.timeRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabelSmall}>Start</Text>
                    <TextInput
                      value={draft.startTime}
                      onChangeText={(v) => updateEvent(key, 'startTime', v)}
                      placeholder="14:00"
                      placeholderTextColor={COLORS.textTertiary}
                      style={styles.inputSmall}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabelSmall}>End</Text>
                    <TextInput
                      value={draft.endTime}
                      onChangeText={(v) => updateEvent(key, 'endTime', v)}
                      placeholder="22:00"
                      placeholderTextColor={COLORS.textTertiary}
                      style={styles.inputSmall}
                    />
                  </View>
                </View>
                <Text style={styles.fieldHintSmall}>
                  Times are optional. If known, enter both in 24-hour time, like 14:00.
                </Text>

                <Text style={styles.fieldLabelSmall}>Location</Text>
                <TextInput
                  value={draft.location}
                  onChangeText={(v) => updateEvent(key, 'location', v)}
                  placeholder={primaryLocation || 'Event location'}
                  placeholderTextColor={COLORS.textTertiary}
                  style={styles.input}
                />
              </View>
            )}
          </View>
        );
      })}

      <HelpCard context="Help me choose services and prepare my wedding quotation"/>
      <SectionLabel text="DELIVERABLES" />
      {(
        [
          ['photos', 'Photos'],
          ['videos', 'Videos'],
          ['album', 'Traditional Album'],
          ['droneShots', 'Drone Shots'],
          ['cinematicFilm', 'Cinematic Film'],
        ] as const
      ).map(([key, label]) => (
        <TouchableOpacity
          key={key}
          style={styles.deliverableRow}
          onPress={() =>
            setDeliverables((d) => ({ ...d, [key]: !d[key] }))
          }
          activeOpacity={0.85}
        >
          <View
            style={[
              styles.eventCheckbox,
              deliverables[key] && styles.eventCheckboxActive,
            ]}
          >
            {deliverables[key] && (
              <Ionicons name="checkmark" size={14} color={COLORS.bg} />
            )}
          </View>
          <Text style={styles.deliverableText}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function Step3({
  brideName,
  groomName,
  weddingDate,
  primaryLocation,
  events,
  deliverables,
}: {
  brideName: string;
  groomName: string;
  weddingDate: Date | null;
  primaryLocation: string;
  events: Record<WeddingEventType, EventDraft>;
  deliverables: {
    photos: boolean;
    videos: boolean;
    album: boolean;
    droneShots: boolean;
    cinematicFilm: boolean;
  };
}) {
  const chosen = EVENT_ORDER.filter((k) => events[k].enabled);
  const chosenDeliverables = Object.entries(deliverables)
    .filter(([, v]) => v)
    .map(([k]) => {
      switch (k) {
        case 'photos':
          return 'Photos';
        case 'videos':
          return 'Videos';
        case 'album':
          return 'Traditional Album';
        case 'droneShots':
          return 'Drone Shots';
        case 'cinematicFilm':
          return 'Cinematic Film';
        default:
          return k;
      }
    });

  return (
    <View>
      <Text style={styles.stepTitle}>Review your enquiry</Text>

      <View style={styles.reviewCard}>
        <Text style={styles.reviewLabel}>COUPLE</Text>
        <Text style={styles.reviewCouple}>
          {brideName} & {groomName}
        </Text>
        {weddingDate && (
          <Text style={styles.reviewSub}>
            Wedding on {formatDate(weddingDate)}
          </Text>
        )}
        <Text style={styles.reviewSub}>{primaryLocation}</Text>
      </View>

      <View style={styles.reviewCard}>
        <Text style={styles.reviewLabel}>EVENTS</Text>
        {chosen.map((k) => (
          <View key={k} style={styles.reviewEventRow}>
            <Ionicons
              name={
                WEDDING_EVENT_ICONS[k] as keyof typeof Ionicons.glyphMap
              }
              size={14}
              color={COLORS.accent}
            />
            <Text style={styles.reviewEventName}>
              {events[k].customLabel || WEDDING_EVENT_FULL_LABELS[k]}{'\n'}<Text style={styles.reviewSub}>{requirementsSummary(events[k].serviceRequirements)}{events[k].coverageSide ? ` · ${events[k].coverageSide} side` : ''}</Text>
            </Text>
            <Text style={styles.reviewEventDate}>
              {events[k].date ? formatDate(events[k].date!) : '—'}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.reviewCard}>
        <Text style={styles.reviewLabel}>DELIVERABLES</Text>
        <Text style={styles.reviewSub}>
          {chosenDeliverables.join(', ') || 'None selected'}
        </Text>
      </View>

      <View style={styles.noteBox}>
        <Ionicons name="sparkles" size={14} color={COLORS.accent} />
        <Text style={styles.noteText}>
          We&apos;ll send your price within 24 hours. You only pay after
          accepting it.
        </Text>
      </View>
    </View>
  );
}

// Presentational helpers

function SectionLabel({ text }: { text: string }) {
  return <Text style={styles.sectionLabel}>{text}</Text>;
}

function LabeledInput(props: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  required?: boolean;
  keyboardType?: 'default' | 'phone-pad' | 'email-address';
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.fieldLabel}>
        {props.label}
        {props.required && <Text style={{ color: COLORS.error }}> *</Text>}
      </Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor={COLORS.textTertiary}
        keyboardType={props.keyboardType ?? 'default'}
        style={styles.input}
      />
    </View>
  );
}

function DatePickerModal({
  value,
  onChange,
  onCancel,
  onConfirm,
}: {
  value: Date;
  onChange: (d: Date) => void;
  onCancel: () => void;
  onConfirm: (selectedDate?: Date) => void;
}) {
  if (Platform.OS === 'android') {
    return (
      <DateTimePicker
        value={value}
        mode="date"
        display="default"
        minimumDate={new Date()}
        onChange={(event, d) => {
          if (event.type === 'set' && d) onConfirm(d);
          else onCancel();
        }}
      />
    );
  }
  return (
    <Modal transparent animationType="slide" visible>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={onCancel}>
              <Text style={styles.modalCancel}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Select Date</Text>
            <TouchableOpacity onPress={() => onConfirm()}>
              <Text style={styles.modalDone}>Done</Text>
            </TouchableOpacity>
          </View>
          <DateTimePicker
            value={value}
            mode="date"
            display="spinner"
            textColor={COLORS.textPrimary}
            minimumDate={new Date()}
            onChange={(_, d) => {
              if (d) onChange(d);
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#080808' },
  ambient: {
    position: 'absolute',
    top: -120,
    left: -80,
    right: -80,
    height: 380,
  },
  scrollContent: { paddingHorizontal: 20, paddingVertical: 20, paddingBottom: 60 },

  progressWrap: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 8,
    gap: 8,
  },
  progressItem: { flex: 1, alignItems: 'center', gap: 6 },
  progressDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dotActive: { backgroundColor: COLORS.accent },
  dotInactive: { backgroundColor: '#1A1A26', borderWidth: 1, borderColor: '#2A2A3A' },
  dotText: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12,
  },
  dotTextActive: { color: COLORS.bg },
  progressLabel: {
    color: COLORS.textTertiary,
    fontFamily: FONTS.body,
    fontSize: 11,
  },
  progressLabelActive: { color: COLORS.textPrimary },

  stepTitle: {
    fontFamily: FONTS.heading,
    fontSize: 22,
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  stepSubtitle: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.textSecondary,
    marginBottom: 14,
    lineHeight: 20,
  },
  previewBox: {
    marginBottom: 18,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
  },
  previewKicker: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
    letterSpacing: 1,
    color: COLORS.accent,
    marginBottom: 8,
  },
  previewLine: {
    fontFamily: FONTS.body,
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.textPrimary,
    marginBottom: 4,
  },

  sectionLabel: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 11,
    color: COLORS.textSecondary,
    letterSpacing: 1.5,
    marginTop: 20,
    marginBottom: 10,
  },

  fieldLabel: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  fieldLabelSmall: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 4,
    marginTop: 8,
  },
  fieldHintSmall: {
    fontFamily: FONTS.body,
    fontSize: 11,
    color: COLORS.textTertiary,
    marginTop: 6,
  },
  input: {
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 14,
  },
  inputSmall: {
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 13,
  },

  datePickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  datePickText: { color: COLORS.textPrimary, fontFamily: FONTS.bodyMedium },
  datePickBtnSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  datePickTextSmall: { color: COLORS.textPrimary, fontFamily: FONTS.bodyMedium, fontSize: 13 },

  eventCard: {
    backgroundColor: 'rgba(18,18,26,0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    overflow: 'hidden',
  },
  eventCardActive: {
    borderColor: 'rgba(201,168,76,0.40)',
    backgroundColor: 'rgba(201,168,76,0.05)',
  },
  eventHeader: { flexDirection: 'row', alignItems: 'center' },
  eventCheckTouch: { minWidth: 38, minHeight: 42, justifyContent: 'center' },
  eventTitleTouch: { flex: 1, minHeight: 42, flexDirection: 'row', alignItems: 'center' },
  eventSummary: { color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 12, marginLeft: 38, marginTop: 2 },
  eventCheckbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#3A3A4A',
    marginRight: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  eventCheckboxActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  eventName: {
    flex: 1,
    color: COLORS.textSecondary,
    fontFamily: FONTS.bodyMedium,
    fontSize: 15,
  },
  requiredTag: {
    color: COLORS.accent,
    fontFamily: FONTS.bodyMedium,
    fontSize: 10,
    backgroundColor: 'rgba(201,168,76,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  eventInner: { marginTop: 12 },
  timeRow: { flexDirection: 'row', gap: 10 },

  deliverableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  deliverableText: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 14,
  },

  reviewCard: {
    backgroundColor: 'rgba(18,18,26,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 18,
    padding: 18,
    marginBottom: 12,
  },
  reviewLabel: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 10,
    color: COLORS.textSecondary,
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  reviewCouple: {
    fontFamily: FONTS.heading,
    fontSize: 20,
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  reviewSub: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  reviewEventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    gap: 10,
  },
  reviewEventName: {
    flex: 1,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
    fontSize: 14,
  },
  reviewEventDate: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 13,
  },

  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: 'rgba(201,168,76,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.25)',
    borderRadius: 12,
    padding: 14,
    marginTop: 8,
  },
  noteText: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
  },

  footer: {
    padding: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },

  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalCard: {
    backgroundColor: COLORS.bgCard,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: { color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold },
  modalCancel: { color: COLORS.textSecondary, fontFamily: FONTS.bodyMedium },
  modalDone: { color: COLORS.accent, fontFamily: FONTS.bodySemiBold },
});
