'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, User, CalendarDays, Heart, Camera, Loader2, MapPin } from 'lucide-react';
import AdminTopbar from '@/components/ui/AdminTopbar';
import { adminGet, adminSend } from '@/lib/admin-fetch';
import ShootRequirements from '@/components/ShootRequirements';
import { SHOOT_LABELS, requirementsSummary, type ServiceRequirements } from '@/lib/shoot-catalogue';
import { newJobSchema } from '@/lib/new-job';

interface Customer { id: string; name: string; phone: string }
const services = Object.entries(SHOOT_LABELS).filter(([key]) => key !== 'wedding');
export default function NewJobPage() {
  const router = useRouter();
  const params = useSearchParams();
  const cache = useQueryClient();
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<'existing' | 'new'>('new');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<'booking' | 'wedding'>(params.get('kind') === 'wedding' ? 'wedding' : 'booking');
  const [serviceRequirements, setServiceRequirements] = useState<ServiceRequirements>({});
  const [form, setForm] = useState({ customerId: '', customerName: '', customerPhone: '', serviceType: 'portrait', date: '', time: '', location: '', notes: '', brideName: '', groomName: '', customLabel: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const requestId = useRef('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { requestId.current = crypto.randomUUID(); }, []);
  useEffect(() => { if (step > 0) heading.current?.focus(); }, [step]);
  const customers = useQuery({ queryKey: ['new-job-customers'], queryFn: async () => {
    const res = await adminGet('/api/admin/new-job');
    if (!res.ok) throw new Error('Could not load your customers. Try again.');
    return (await res.json()).customers as Customer[];
  } });
  function update(field: keyof typeof form, value: string) { setForm(prev => ({ ...prev, [field]: value })); setError(''); }
  function payload() { return { ...form, customLabel: kind === 'booking' && form.serviceType === 'other' ? form.customLabel : undefined, ...(kind === 'booking' ? {serviceRequirements} : {}), kind, time: kind === 'booking' && form.time ? form.time : undefined, serviceType: kind === 'wedding' ? 'wedding' : form.serviceType, customerId: mode === 'existing' ? form.customerId || undefined : undefined, requestId: requestId.current }; }
  function next() {
    if (step === 0) {
      if (mode === 'existing' && !form.customerId) { setError('Choose a customer from the list.'); return; }
      if (form.customerName.trim().length < 2) { setError('Enter the customer’s name.'); return; }
      if (!/^(?:\+91)?[6-9]\d{9}$/.test(form.customerPhone.trim())) { setError('Enter a 10-digit Indian mobile number, for example 9876543210.'); return; }
    } else {
      const result = newJobSchema.safeParse(payload());
      if (!result.success) { setError(result.error.issues[0].message); return; }
    }
    setError(''); setStep(step + 1);
  }
  async function save() {
    if (saving) return;
    const result = newJobSchema.safeParse(payload());
    if (!result.success) { setError(result.error.issues[0].message); return; }
    setSaving(true); setError('');
    try {
      const res = await adminSend('/api/admin/new-job', { method: 'POST', json: result.data });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not save. Please try again.');
      await cache.invalidateQueries();
      router.push(body.href);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save. Please try again.'); setSaving(false); }
  }
  const selected = customers.data?.find(customer => customer.id === form.customerId);
  return <div><AdminTopbar title="Add a booking" sub="Three small steps. We’ll take care of the setup." /><div className="studio-wizard">
    <ol className="studio-wizard-steps" aria-label="Booking progress">{['Customer', 'Event details', 'Check & save'].map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined} className={index <= step ? 'active' : ''}><span>{index < step ? <Check size={18} /> : index + 1}</span><strong>{label}</strong></li>)}</ol>
    <form className="studio-wizard-card" onSubmit={event => { event.preventDefault(); step < 2 ? next() : save(); }}>
      <span className="studio-kicker">STEP {step + 1} OF 3</span><h2 ref={heading} tabIndex={-1}>{['Who is the booking for?', 'Tell us about the event.', 'Everything look right?'][step]}</h2><p className="studio-muted">{['Enter their name and phone, or find a customer you already know.', 'Start with the basics. Add prices, your team, and delivery later.', 'Check these details before saving. No payment or message will be sent.'][step]}</p>
      {error && <div className="studio-error" role="alert">{error}</div>}
      {step === 0 && <div className="studio-form-fields"><div className="studio-segment"><button type="button" aria-pressed={mode === 'new'} onClick={() => { setMode('new'); setForm(prev => ({ ...prev, customerId: '', customerName: '', customerPhone: '' })); setError(''); }}>New customer</button><button type="button" aria-pressed={mode === 'existing'} onClick={() => { setMode('existing'); setForm(prev => ({ ...prev, customerId: '', customerName: '', customerPhone: '' })); setError(''); }}>Existing customer</button></div>{mode === 'existing' ? <><label htmlFor="customer-search">Find by name or phone</label><input id="customer-search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Start typing a name or mobile number" className="input-base" />{customers.isLoading ? <p role="status">Loading customers…</p> : customers.isError ? <div className="studio-error">Couldn’t load customers.<button type="button" onClick={() => customers.refetch()}>Try again</button></div> : <div className="studio-customer-options">{customers.data?.filter(c => `${c.name} ${c.phone}`.toLowerCase().includes(search.toLowerCase())).slice(0, 30).map(customer => <button type="button" key={customer.id} aria-pressed={form.customerId === customer.id} onClick={() => setForm(prev => ({ ...prev, customerId: customer.id, customerName: customer.name, customerPhone: customer.phone.replace(/[\s()-]/g, '') }))}><User size={20} /><span><strong>{customer.name}</strong><small>{customer.phone}</small></span>{customer.id === form.customerId && <CheckCircle2 size={20} />}</button>)}{!customers.data?.some(c => `${c.name} ${c.phone}`.toLowerCase().includes(search.toLowerCase())) && <p>No customers found. Choose New customer to add one.</p>}</div>}{selected && <p className="studio-tip">Selected: {selected.name} · {selected.phone}</p>}</> : <><label htmlFor="customer-name">Customer’s name</label><input id="customer-name" autoComplete="name" required value={form.customerName} onChange={e => update('customerName', e.target.value)} placeholder="For example, Ravi Kumar" className="input-base" maxLength={120} /><label htmlFor="customer-phone">Mobile number</label><input id="customer-phone" type="tel" autoComplete="tel" required value={form.customerPhone} onChange={e => update('customerPhone', e.target.value.replace(/[\s()-]/g, ''))} placeholder="9876543210" className="input-base" /><p className="studio-field-help">We’ll reuse their profile if this number is already saved. A new walk-in profile stores contact details; it does not create an app login.</p></>}</div>}
      {step === 1 && <div className="studio-form-fields"><label>What are you booking?</label><div className="studio-kind-options"><button type="button" aria-pressed={kind === 'booking'} onClick={() => setKind('booking')}><Camera size={26} /><strong>A shoot or event</strong><small>Portrait, birthday, business, and more</small></button><button type="button" aria-pressed={kind === 'wedding'} onClick={() => setKind('wedding')}><Heart size={26} /><strong>A wedding</strong><small>One couple, several functions</small></button></div>{kind === 'booking' ? <><label htmlFor="service">Type of shoot</label><select id="service" className="input-base" value={form.serviceType} onChange={e => update('serviceType', e.target.value)}>{services.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>{form.serviceType === 'other' && <><label htmlFor="custom-event">Special event name</label><input id="custom-event" className="input-base" value={form.customLabel} onChange={e=>update('customLabel',e.target.value)} maxLength={120} required/></>}<ShootRequirements type={form.serviceType} value={serviceRequirements} onChange={setServiceRequirements}/></> : <div className="studio-form-row"><div><label htmlFor="bride">Bride’s name</label><input id="bride" className="input-base" required value={form.brideName} onChange={e => update('brideName', e.target.value)} maxLength={120} /></div><div><label htmlFor="groom">Groom’s name</label><input id="groom" className="input-base" required value={form.groomName} onChange={e => update('groomName', e.target.value)} maxLength={120} /></div></div>}<label htmlFor="event-date">{kind === 'wedding' ? 'Wedding date' : 'Event date'}</label><input id="event-date" type="date" className="input-base" required value={form.date} onChange={e => update('date', e.target.value)} />{kind === 'booking' && <><label htmlFor="event-time">Start time <span className="studio-muted">(optional)</span></label><input id="event-time" type="time" className="input-base" value={form.time} onChange={e => update('time', e.target.value)} /></>}<label htmlFor="location">Venue or address</label><input id="location" className="input-base" required value={form.location} onChange={e => update('location', e.target.value)} placeholder="Venue name, area, and city" maxLength={500} /><label htmlFor="notes">Anything else we should know? <span className="studio-muted">(optional)</span></label><textarea id="notes" className="input-base" rows={3} value={form.notes} onChange={e => update('notes', e.target.value)} maxLength={2000} placeholder="Special requests or details for your team" /></div>}
      {step === 2 && <div className="studio-review"><div><User size={22} /><span><small>CUSTOMER</small><strong>{form.customerName}</strong><p>{form.customerPhone}</p></span><button type="button" onClick={() => setStep(0)}>Edit</button></div><div><CalendarDays size={22} /><span><small>{kind === 'wedding' ? 'WEDDING' : 'SHOOT / EVENT'}</small><strong>{kind === 'wedding' ? `${form.brideName} & ${form.groomName}` : services.find(s => s[0] === form.serviceType)?.[1]}</strong><p>{new Date(`${form.date}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}{kind === 'booking' && form.time ? ` · ${form.time}` : ''}</p></span><button type="button" onClick={() => setStep(1)}>Edit</button></div><div><MapPin size={22} /><span><small>LOCATION</small><strong>{form.location}</strong>{form.notes && <p>{form.notes}</p>}{kind === 'booking' && <>{form.serviceType === 'other' && <p>{form.customLabel}</p>}<p>{requirementsSummary(serviceRequirements)}</p></>}</span></div><p className="studio-tip"><CheckCircle2 size={20} />We’ll create the job and save the customer details. Next, you can make a price quote and choose your team.</p></div>}
      <div className="studio-wizard-footer"><button type="button" className="btn-subtle" disabled={saving} onClick={() => { setError(''); step > 0 ? setStep(step - 1) : router.push('/'); }}><ArrowLeft size={18} />{step === 0 ? 'Cancel' : 'Back'}</button><button type="submit" className="btn-primary" disabled={saving}>{saving ? <><Loader2 size={18} className="animate-spin" />Saving…</> : step === 2 ? <><Check size={18} />Save {kind === 'wedding' ? 'wedding' : 'booking'}</> : <>Continue<ArrowRight size={18} /></>}</button></div>
    </form><p className="studio-wizard-reassurance">After saving, the booking opens with its next step: send the price quote, take the advance, then choose the team.</p>
  </div></div>;
}
