'use client';

import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { callFn } from '@/lib/call-fn';
import { nameError, phoneError } from '@/lib/validators';
import AdminTopbar from '@/components/ui/AdminTopbar';
import NotificationDeliveryStatus from '@/components/NotificationDeliveryStatus';
import LoadError from '@/components/studio/LoadError';
import { Panel, PanelHeader } from '@/components/ui/AdminPanel';
import { Loader2, Check, Phone, MessageCircle, Building2 } from 'lucide-react';

interface StudioSettings {
  name: string;
  phone: string;
  whatsapp: string;
  hours: string;
  upiId: string;
  ownerName: string;
  aboutText: string;
  addressLine: string;
  gstin: string;
  state: string;
  stateCode: string;
  defaultAdvancePct: number;
  invoicePrefix: string;
}

const DEFAULTS: StudioSettings = {
  name: '24 Moments',
  phone: '',
  whatsapp: '',
  hours: 'Every day, 9 AM to 8 PM',
  upiId: '',
  ownerName: '',
  aboutText: '',
  addressLine: '',
  gstin: '',
  state: 'Telangana',
  stateCode: '36',
  defaultAdvancePct: 30,
  invoicePrefix: 'TM',
};

function useStudioSettings() {
  return useQuery({
    queryKey: ['studio-settings'],
    queryFn: async (): Promise<StudioSettings> => {
      const snap = await getDoc(doc(clientDb, 'settings', 'studio'));
      if (!snap.exists()) return { ...DEFAULTS };
      return { ...DEFAULTS, ...(snap.data() as Partial<StudioSettings>) };
    },
  });
}

export default function SettingsPage() {
  const { data, isLoading, isError, refetch } = useStudioSettings();
  const [form, setForm] = useState<StudioSettings>(DEFAULTS);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  function set<K extends keyof StudioSettings>(key: K, value: StudioSettings[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  async function handleSave() {
    if (saving || isLoading || isError) return;
    const nameErr = nameError(form.name);
    const phoneErr = phoneError(form.phone, { optional: true });
    const waErr = phoneError(form.whatsapp, { optional: true });
    const upi = form.upiId.trim();
    const upiErr = upi && !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(upi) ? 'Enter a UPI ID such as studio@bank, without a payment link' : null;
    const first = nameErr || phoneErr || waErr || upiErr || (!Number.isInteger(form.defaultAdvancePct) || form.defaultAdvancePct < 5 || form.defaultAdvancePct > 80 ? 'Enter an advance percentage from 5 to 80.' : null);
    if (first) {
      setError(first);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await callFn('saveStudioSettings', {
        name: form.name,
        phone: form.phone,
        whatsapp: form.whatsapp,
        hours: form.hours,
        upiId: form.upiId,
        ownerName: form.ownerName,
        aboutText: form.aboutText,
        addressLine: form.addressLine,
        gstin: form.gstin,
        state: form.state,
        stateCode: form.stateCode,
        defaultAdvancePct: form.defaultAdvancePct,
        invoicePrefix: form.invoicePrefix,
      });
      setSaved(true);
      await refetch();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AdminTopbar
        title="Settings"
        sub="Studio details and support contact"
        actions={
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || isLoading || isError}
            aria-live="polite"
            className="btn-primary h-[32px] px-[14px] text-[12px] disabled:opacity-50 inline-flex items-center gap-2"
          >
            {saving ? (
              <Loader2 className="w-[13px] h-[13px] animate-spin" />
            ) : saved ? (
              <Check className="w-[13px] h-[13px]" />
            ) : null}
            {saved ? 'Saved' : 'Save changes'}
          </button>
        }
      />

      <div className="p-[28px] space-y-[18px] max-w-[900px]">
        <NotificationDeliveryStatus />
        {isError && <LoadError subject="your saved studio settings" retry={() => { void refetch(); }} />}
        {error && (
          <div role="alert" className="panel p-[14px] border-error/30 text-[12.5px] text-error">
            {error}
          </div>
        )}

        <fieldset disabled={saving || isLoading || isError} className="space-y-[18px] min-w-0">
        <Panel>
          <PanelHeader
            title="Support contact"
            sub="Shown on the “Need help?” card in the customer app. Changing it here updates the app immediately — no new release needed."
          />
          <div className="p-[18px] grid gap-[14px] sm:grid-cols-2">
            <Field
              label="Phone number customers call"
              icon={<Phone className="w-[13px] h-[13px]" />}
              value={form.phone}
              onChange={(v) => set('phone', v)}
              placeholder="+91 98765 43210"
              hint="Include the country code."
            />
            <Field
              label="WhatsApp number"
              icon={<MessageCircle className="w-[13px] h-[13px]" />}
              value={form.whatsapp}
              onChange={(v) => set('whatsapp', v)}
              placeholder="Leave blank to use the phone number"
            />
            <Field
              label="When you are available"
              value={form.hours}
              onChange={(v) => set('hours', v)}
              placeholder="Every day, 9 AM to 8 PM"
              hint="Plain words — customers read this directly."
            />
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="About you" sub="Introduce yourself near the top of the customer home page and your studio dashboard." />
          <div className="p-[18px] space-y-4">
            <Field label="Your name" value={form.ownerName} onChange={value => set('ownerName', value)} placeholder="Name of the studio owner" />
            <div>
              <label htmlFor="studio-about" className="eyebrow block mb-2">Your introduction</label>
              <textarea id="studio-about" className="input-field w-full min-h-32" maxLength={1200} value={form.aboutText} onChange={event => set('aboutText', event.target.value)} placeholder="Tell clients about yourself, your approach and the moments you love photographing." />
              <p className="text-xs text-[#8A8A95] mt-2">{form.aboutText.length}/1200 characters. Leave blank to hide the introduction.</p>
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Studio UPI ID"
            sub="Displayed as text in customer payment details."
          />
          <div className="p-[18px]">
            <Field
              label="UPI ID (optional)"
              value={form.upiId}
              onChange={(value) => set('upiId', value)}
              placeholder="studio@bank"
              hint="Enter your studio’s UPI ID, not a link. Leave blank to hide it. Payment status changes only after the studio confirms receipt."
            />
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Studio identity"
            sub="Used on receipts and customer-facing messages"
          />
          <div className="p-[18px] grid gap-[14px] sm:grid-cols-2">
            <Field
              label="Studio name"
              icon={<Building2 className="w-[13px] h-[13px]" />}
              value={form.name}
              onChange={(v) => set('name', v)}
              placeholder="24 Moments"
            />
            <div className="sm:col-span-2">
              <Field
                label="Address"
                value={form.addressLine}
                onChange={(v) => set('addressLine', v)}
                placeholder="Street, city, state, PIN"
              />
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Billing defaults"
            sub="Starting value when you set a cash advance"
          />
          <div className="p-[18px] grid gap-[14px] sm:grid-cols-2">
            <div>
              <label htmlFor="studio-advance-percentage" className="eyebrow block mb-[6px]">
                Default advance percentage
              </label>
              <input
                id="studio-advance-percentage"
                type="number"
                min={5}
                max={80}
                value={form.defaultAdvancePct}
                onChange={(e) =>
                  set('defaultAdvancePct', Number(e.target.value))
                }
                className="input-field w-full"
              />
              <p className="text-[10.5px] text-[#8A8A95] mt-[5px]">
                Pre-filled when you set a cash advance. You can still change it
                per booking.
              </p>
            </div>
          </div>
        </Panel>
        </fieldset>
      </div>
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  hint,
  icon,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
  icon?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="eyebrow flex items-center gap-[6px] mb-[6px]">
        {icon}
        {label}
      </label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="input-field w-full"
      />
      {hint && (
        <p className="text-[10.5px] text-[#8A8A95] mt-[5px]">{hint}</p>
      )}
    </div>
  );
}
