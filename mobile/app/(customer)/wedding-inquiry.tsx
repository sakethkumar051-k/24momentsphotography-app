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

import { db } from '../../lib/firebase';
import { useAuth } from '../../hooks/useAuth';
import { callFn } from '../../lib/callFn';
import { ScreenHeader, GoldButton } from '../../components/ui';
import ProgressBar from '../../components/ui/ProgressBar';
import {
  COLORS,
  FONTS,
  MAX_FONT_SCALE,
  RADIUS,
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
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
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
            title="Continue"
            onPress={proceed}
            icon="arrow-forward"
            size="lg"
          />
        ) : (
          <GoldButton
            title={userDoc ? 'Submit enquiry' : 'Loading your profile…'}
            onPress={handleSubmit}
            loading={submitting || !userDoc}
            icon="send"
            size="lg"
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

const STEP_NAMES: Record<Step, string> = {
  1: 'The couple',
  2: 'Functions',
  3: 'Review',
};

/** "Step 2 of 3 · Functions" with a thin progress bar. */
function ProgressPills({ step }: { step: Step }) {
  return (
    <View style={styles.progressWrap}>
      <ProgressBar step={step} total={3} label={STEP_NAMES[step]} />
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
      <Text style={styles.stepTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Tell us about the couple</Text>
      <Text style={styles.stepSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Bride and groom families share one login. After you send this, both
        sides open the same wedding: tap Bride to see her team, Groom to see
        his.
      </Text>
      <View style={styles.previewBox}>
        <Text style={styles.previewKicker} maxFontSizeMultiplier={MAX_FONT_SCALE}>What each side will see</Text>
        <View style={styles.previewRow}>
          <Ionicons name="person-outline" size={17} color={COLORS.textSecondary} />
          <Text style={styles.previewLine} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Bride tab — {brideName.trim() || 'bride'}&apos;s photographers
          </Text>
        </View>
        <View style={styles.previewRow}>
          <Ionicons name="person-outline" size={17} color={COLORS.textSecondary} />
          <Text style={styles.previewLine} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Groom tab — {groomName.trim() || 'groom'}&apos;s photographers
          </Text>
        </View>
      </View>

      <SectionLabel text="Bride" />
      <LabeledInput
        label="Bride name"
        required
        value={brideName}
        onChangeText={setBrideName}
        placeholder="e.g. Ananya"
      />
      <LabeledInput
        label="Bride side contact"
        value={brideSideContact}
        onChangeText={(value) => setBrideSideContact(digitsOnly(value).slice(0, 10))}
        placeholder="10-digit mobile (optional)"
        keyboardType="phone-pad"
      />

      <SectionLabel text="Groom" />
      <LabeledInput
        label="Groom name"
        required
        value={groomName}
        onChangeText={setGroomName}
        placeholder="e.g. Rahul"
      />
      <LabeledInput
        label="Groom side contact"
        value={groomSideContact}
        onChangeText={(value) => setGroomSideContact(digitsOnly(value).slice(0, 10))}
        placeholder="10-digit mobile (optional)"
        keyboardType="phone-pad"
      />

      <SectionLabel text="Wedding" />
      <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Main wedding date <Text style={{ color: COLORS.error }}>*</Text>
      </Text>
      <TouchableOpacity
        onPress={onPickDate}
        style={styles.datePickBtn}
        accessibilityRole="button"
        accessibilityLabel={weddingDate ? `Main wedding date, ${formatDate(weddingDate)}. Change date` : 'Pick the main wedding date'}
      >
        <Ionicons name="calendar-outline" size={20} color={COLORS.textPrimary} />
        <Text
          style={[styles.datePickText, !weddingDate && { color: COLORS.textTertiary }]}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {weddingDate ? formatDate(weddingDate) : 'Pick a date'}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
      </TouchableOpacity>

      <View style={{ height: 16 }} />

      <LabeledInput
        label="Main venue or location"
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
      <Text style={styles.stepTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Which events need coverage?</Text>
      <Text style={styles.stepSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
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
                  {checked && <Ionicons name="checkmark" size={16} color={COLORS.bg} />}
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.eventTitleTouch}
                onPress={() => checked ? setExpandedEvent(expandedEvent === key ? null : key) : toggleEvent(key)}
                accessibilityRole="button"
                accessibilityState={{ expanded: checked && expandedEvent === key }}
              >
              <View style={[styles.eventIconTile, checked && styles.eventIconTileOn]}>
                <Ionicons
                  name={
                    WEDDING_EVENT_ICONS[key] as keyof typeof Ionicons.glyphMap
                  }
                  size={19}
                  color={checked ? COLORS.accent : COLORS.textPrimary}
                />
              </View>
              <Text
                style={[
                  styles.eventName,
                  checked && { color: COLORS.textPrimary },
                ]}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
              >
                {WEDDING_EVENT_FULL_LABELS[key]}
              </Text>
              {isRequired && (
                <Text style={styles.requiredTag} maxFontSizeMultiplier={MAX_FONT_SCALE}>Required</Text>
              )}
              {checked && <Ionicons name={expandedEvent === key ? 'chevron-up' : 'chevron-down'} size={20} color={COLORS.textTertiary} />}
              </TouchableOpacity>
            </View>

            {checked && expandedEvent !== key && (
              <Text style={[styles.eventSummary, !draft.date && { color: COLORS.warning }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {draft.date ? formatDate(draft.date) : 'Date needed'}
                {draft.location.trim() ? ` · ${draft.location.trim()}` : ''}
              </Text>
            )}

            {checked && expandedEvent === key && (
              <View style={styles.eventInner}>
                {key === 'other' && <TextInput accessibilityLabel="Other event name" placeholder="Name your special event" placeholderTextColor={COLORS.textTertiary} value={draft.customLabel} maxLength={120} onChangeText={v=>updateEvent(key,'customLabel',v)} style={styles.input}/>}
                <ShootRequirements type={key} value={draft.serviceRequirements} onChange={v=>updateEvent(key,'serviceRequirements',v)} side={draft.coverageSide} onSideChange={v=>updateEvent(key,'coverageSide',v)}/>
                <Text style={styles.fieldLabelSmall} maxFontSizeMultiplier={MAX_FONT_SCALE}>Date</Text>
                <TouchableOpacity
                  onPress={() => openEventDate(key)}
                  style={styles.datePickBtnSmall}
                  accessibilityRole="button"
                  accessibilityLabel={`${WEDDING_EVENT_FULL_LABELS[key]} date, ${draft.date ? formatDate(draft.date) : 'not set'}`}
                >
                  <Ionicons
                    name="calendar-outline"
                    size={19}
                    color={COLORS.textPrimary}
                  />
                  <Text
                    style={[styles.datePickTextSmall, !draft.date && { color: COLORS.textTertiary }]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                  >
                    {draft.date ? formatDate(draft.date) : 'Pick date'}
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
                </TouchableOpacity>

                <View style={styles.timeRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabelSmall} maxFontSizeMultiplier={MAX_FONT_SCALE}>Start</Text>
                    <TextInput
                      value={draft.startTime}
                      onChangeText={(v) => updateEvent(key, 'startTime', v)}
                      placeholder="14:00"
                      placeholderTextColor={COLORS.textTertiary}
                      style={styles.inputSmall}
                      accessibilityLabel="Start time"
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabelSmall} maxFontSizeMultiplier={MAX_FONT_SCALE}>End</Text>
                    <TextInput
                      value={draft.endTime}
                      onChangeText={(v) => updateEvent(key, 'endTime', v)}
                      placeholder="22:00"
                      placeholderTextColor={COLORS.textTertiary}
                      style={styles.inputSmall}
                      accessibilityLabel="End time"
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                    />
                  </View>
                </View>
                <Text style={styles.fieldHintSmall} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  Times are optional. If known, enter both in 24-hour time, like 14:00.
                </Text>

                <Text style={styles.fieldLabelSmall} maxFontSizeMultiplier={MAX_FONT_SCALE}>Location</Text>
                <TextInput
                  value={draft.location}
                  onChangeText={(v) => updateEvent(key, 'location', v)}
                  placeholder={primaryLocation || 'Event location'}
                  placeholderTextColor={COLORS.textTertiary}
                  style={styles.input}
                  accessibilityLabel={`${WEDDING_EVENT_FULL_LABELS[key]} location`}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                />
              </View>
            )}
          </View>
        );
      })}

      <HelpCard context="Help me choose services and prepare my wedding quotation"/>
      <SectionLabel text="What you would like delivered" />
      {(
        [
          ['photos', 'Photos', 'camera-outline'],
          ['videos', 'Videos', 'videocam-outline'],
          ['album', 'Traditional album', 'book-outline'],
          ['droneShots', 'Drone shots', 'paper-plane-outline'],
          ['cinematicFilm', 'Cinematic film', 'film-outline'],
        ] as const
      ).map(([key, label, icon]) => {
        const on = deliverables[key];
        return (
          <TouchableOpacity
            key={key}
            style={[styles.deliverableRow, on && styles.optionOn]}
            onPress={() =>
              setDeliverables((d) => ({ ...d, [key]: !d[key] }))
            }
            activeOpacity={0.85}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={label}
          >
            <View style={[styles.eventIconTile, on && styles.eventIconTileOn]}>
              <Ionicons
                name={icon as keyof typeof Ionicons.glyphMap}
                size={19}
                color={on ? COLORS.accent : COLORS.textPrimary}
              />
            </View>
            <Text style={styles.deliverableText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
            <View
              style={[
                styles.eventCheckbox,
                styles.checkboxTrailing,
                on && styles.eventCheckboxActive,
              ]}
            >
              {on && (
                <Ionicons name="checkmark" size={16} color={COLORS.bg} />
              )}
            </View>
          </TouchableOpacity>
        );
      })}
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
          return 'Traditional album';
        case 'droneShots':
          return 'Drone shots';
        case 'cinematicFilm':
          return 'Cinematic film';
        default:
          return k;
      }
    });

  return (
    <View>
      <Text style={styles.stepTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Review your enquiry</Text>
      <Text style={styles.stepSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Check the details below, then send. You can still change things with the studio later.
      </Text>

      <View style={styles.reviewCard}>
        <Text style={styles.reviewLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>The couple</Text>
        <Text style={styles.reviewCouple} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {brideName} & {groomName}
        </Text>
        {weddingDate && (
          <View style={styles.reviewMetaRow}>
            <Ionicons name="calendar-outline" size={16} color={COLORS.textSecondary} />
            <Text style={styles.reviewSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Wedding on {formatDate(weddingDate)}
            </Text>
          </View>
        )}
        <View style={styles.reviewMetaRow}>
          <Ionicons name="location-outline" size={16} color={COLORS.textSecondary} />
          <Text style={[styles.reviewSub, { flex: 1 }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{primaryLocation}</Text>
        </View>
      </View>

      <View style={styles.reviewCard}>
        <Text style={styles.reviewLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Functions</Text>
        {chosen.map((k, index) => (
          <View key={k} style={[styles.reviewEventRow, index > 0 && styles.reviewDivider]}>
            <View style={styles.eventIconTile}>
              <Ionicons
                name={
                  WEDDING_EVENT_ICONS[k] as keyof typeof Ionicons.glyphMap
                }
                size={18}
                color={COLORS.textPrimary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.reviewEventName} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {events[k].customLabel || WEDDING_EVENT_FULL_LABELS[k]}
              </Text>
              <Text style={styles.reviewSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {requirementsSummary(events[k].serviceRequirements)}{events[k].coverageSide ? ` · ${events[k].coverageSide} side` : ''}
              </Text>
            </View>
            <Text style={styles.reviewEventDate} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {events[k].date ? formatDate(events[k].date!) : '—'}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.reviewCard}>
        <Text style={styles.reviewLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Deliverables</Text>
        <Text style={styles.reviewBody} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {chosenDeliverables.join(', ') || 'None selected'}
        </Text>
      </View>

      <View style={styles.noteBox}>
        <Ionicons name="information-circle-outline" size={20} color={COLORS.textSecondary} />
        <Text style={styles.noteText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          We&apos;ll send your price within 24 hours. You only pay after
          accepting it.
        </Text>
      </View>
    </View>
  );
}

// Presentational helpers

function SectionLabel({ text }: { text: string }) {
  return (
    <Text style={styles.sectionLabel} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
      {text}
    </Text>
  );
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
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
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
        accessibilityLabel={props.label}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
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
            <TouchableOpacity onPress={onCancel} style={styles.modalBtn} accessibilityRole="button">
              <Text style={styles.modalCancel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Select date</Text>
            <TouchableOpacity onPress={() => onConfirm()} style={[styles.modalBtn, { alignItems: 'flex-end' }]} accessibilityRole="button">
              <Text style={styles.modalDone} maxFontSizeMultiplier={MAX_FONT_SCALE}>Done</Text>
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
  container: { flex: 1, backgroundColor: COLORS.bg },
  scrollContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },

  progressWrap: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },

  stepTitle: {
    fontFamily: FONTS.heading,
    fontSize: 24,
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  stepSubtitle: {
    fontFamily: FONTS.body,
    fontSize: 15.5,
    color: COLORS.textSecondary,
    marginBottom: 18,
    lineHeight: 22,
  },
  previewBox: {
    marginBottom: 8,
    padding: 16,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    gap: 8,
  },
  previewKicker: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  previewLine: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 14.5,
    lineHeight: 21,
    color: COLORS.textSecondary,
  },

  sectionLabel: {
    fontFamily: FONTS.headingMedium,
    fontSize: 18,
    color: COLORS.textPrimary,
    marginTop: 24,
    marginBottom: 12,
  },

  fieldLabel: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  fieldLabelSmall: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: 8,
    marginTop: 14,
  },
  fieldHintSmall: {
    fontFamily: FONTS.body,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textTertiary,
    marginTop: 8,
  },
  input: {
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 16,
    minHeight: 52,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 16,
  },
  inputSmall: {
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    minHeight: 52,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 16,
  },

  datePickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 16,
    minHeight: 56,
  },
  datePickText: { flex: 1, color: COLORS.textPrimary, fontFamily: FONTS.bodyMedium, fontSize: 16 },
  datePickBtnSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 16,
    minHeight: 52,
  },
  datePickTextSmall: { flex: 1, color: COLORS.textPrimary, fontFamily: FONTS.bodyMedium, fontSize: 16 },

  // Option cards: tonal surface, gold border + tint when selected.
  eventCard: {
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
  },
  eventCardActive: {
    borderColor: 'rgba(201,168,76,0.45)',
    backgroundColor: COLORS.accentBgSofter,
  },
  eventHeader: { flexDirection: 'row', alignItems: 'center' },
  eventCheckTouch: { minWidth: 40, minHeight: 52, justifyContent: 'center' },
  eventTitleTouch: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  eventSummary: { color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 14, marginLeft: 92, marginBottom: 6 },
  eventIconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventIconTileOn: { backgroundColor: COLORS.accentBg },
  eventCheckbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxTrailing: { marginRight: 0, marginLeft: 'auto' },
  eventCheckboxActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  eventName: {
    flex: 1,
    color: COLORS.textSecondary,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 16,
  },
  requiredTag: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
    backgroundColor: COLORS.bgElevated,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  eventInner: { marginTop: 6, marginBottom: 8 },
  timeRow: { flexDirection: 'row', gap: 10 },

  deliverableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 14,
    minHeight: 64,
    marginBottom: 10,
  },
  optionOn: {
    borderColor: 'rgba(201,168,76,0.45)',
    backgroundColor: COLORS.accentBgSofter,
  },
  deliverableText: {
    flex: 1,
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 16,
  },

  reviewCard: {
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    padding: 18,
    marginBottom: 12,
  },
  reviewLabel: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  reviewCouple: {
    fontFamily: FONTS.heading,
    fontSize: 22,
    letterSpacing: -0.3,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  reviewMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  reviewSub: {
    fontFamily: FONTS.body,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  reviewBody: {
    fontFamily: FONTS.body,
    fontSize: 15.5,
    lineHeight: 22,
    color: COLORS.textPrimary,
  },
  reviewEventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  reviewDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  reviewEventName: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    fontSize: 15.5,
  },
  reviewEventDate: {
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    fontSize: 14,
  },

  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: COLORS.bgElevated,
    borderRadius: RADIUS.md,
    padding: 16,
    marginTop: 4,
  },
  noteText: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 15,
    color: COLORS.textSecondary,
    lineHeight: 21,
  },

  // Sticky bottom action
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },

  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: COLORS.bgOverlay },
  modalCard: {
    backgroundColor: COLORS.bgCard,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: 16,
    paddingBottom: 28,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalBtn: { minWidth: 72, minHeight: 48, justifyContent: 'center' },
  modalTitle: { color: COLORS.textPrimary, fontFamily: FONTS.headingMedium, fontSize: 17 },
  modalCancel: { color: COLORS.textSecondary, fontFamily: FONTS.bodyMedium, fontSize: 16 },
  modalDone: { color: COLORS.accent, fontFamily: FONTS.bodySemiBold, fontSize: 16 },
});
