'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { X, ArrowRight, CircleHelp, Volume2, Square } from 'lucide-react';
const guides: Record<string, { title: string; steps: string[]; tip: string }> = {
  '/operations': { title: 'Track costs and your team', steps: ['Choose a project to review its costs and estimated profit.', 'Add freelancer fees, salary records or travel expenses. Record payments only after paying the person.', 'Review attendance and approve or decline leave requests.'], tip: 'Profit uses agreed revenue and costs. Money received and money paid are shown separately.' },
  '/': { title: 'Start your day here', steps: ['Choose one of the large action cards to add a booking or check your calendar.', 'Look at “What needs doing” to see jobs waiting for your attention.', 'Open a job to see its details and the next step.'], tip: 'You can always return here by choosing Home in the menu.' },
  '/bookings': { title: 'Manage a booking', steps: ['Search for the customer’s name or phone number.', 'Open their booking to see the event, price, payments, and delivery.', 'Use the tabs to make a price quote, assign your team, record money received, or deliver photos.'], tip: 'Recording a payment should only happen after you receive the money.' },
  '/weddings': { title: 'Manage a wedding', steps: ['Open the couple’s wedding from the list.', 'In Events, add each function with its date and location, then choose the team.', 'Make the price quote in Quotation. Track money in Payments and send photos from Delivery.'], tip: 'A wedding can have several functions. Add each function only once.' },
  '/schedule': { title: 'Check your calendar', steps: ['Choose the day or week you want to see.', 'Open an event to check its customer, location, and team.', 'Review assignments so everyone knows their work.'], tip: 'Event dates saved on bookings and weddings appear here automatically.' },
  '/photographers': { title: 'Manage your team', steps: ['Add a team member with their contact details.', 'Choose what they do: photography, video, editing, or team lead.', 'Open their profile to review assignments and work.'], tip: 'Assign team members from the booking or wedding they will work on.' },
  '/customers': { title: 'Find a customer', steps: ['Search by name or phone number.', 'Open the customer to see their contact details and booking history.', 'To book a new job, choose Add a booking and select the customer.'], tip: 'The booking form also lets you save a new walk-in customer.' },
  '/storage': { title: 'Keep track of files and equipment', steps: ['Choose the files or equipment section you need.', 'Record which drive or folder contains a job’s files.', 'Record equipment going out and mark it returned when it comes back.'], tip: 'Write the physical location clearly so another person can find the drive.' },
  '/reports': { title: 'Understand your money', steps: ['Choose the date range you want to review.', 'Check money received and the balance customers still owe.', 'Open the relevant job to review or record a payment.'], tip: 'A price quote is an agreed price. It does not mean money has been received.' },
  '/settings': { title: 'Update your studio details', steps: ['Check your studio name and contact details.', 'Make the changes you need.', 'Choose Save and wait for the confirmation.'], tip: 'These details may be used in customer documents. Check them before saving.' },
  '/new': { title: 'Add a booking in three steps', steps: ['Choose an existing customer or enter a new customer’s name and phone.', 'Choose the type of job, date, and location.', 'Check the summary and save. You can add the price and team afterwards.'], tip: 'Saving a new booking does not send a message or request a payment.' },
};
export default function StudioGuide({ pathname, onClose }: { pathname: string; onClose: () => void }) {
  const guide = guides[pathname] || guides['/'];
  const dialog = useRef<HTMLDivElement>(null);
  const [canListen, setCanListen] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    setCanListen('speechSynthesis' in window);
    return () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); };
  }, []);
  function listen() {
    window.speechSynthesis.cancel();
    if (speaking) { setSpeaking(false); return; }
    const speech = new SpeechSynthesisUtterance(`${guide.title}. ${guide.steps.map((step, index) => `Step ${index + 1}. ${step}`).join(' ')}. ${guide.tip}`);
    speech.lang = 'en-IN';
    speech.rate = 0.85;
    speech.onend = () => setSpeaking(false);
    speech.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(speech);
  }
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        const elements = dialog.current?.querySelectorAll<HTMLElement>('button, a');
        if (!elements?.length) return;
        const first = elements[0], last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', keyboard);
    return () => { document.removeEventListener('keydown', keyboard); previous?.focus(); };
  }, [onClose]);
  return <div className="studio-dialog-backdrop" onClick={onClose}><div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="guide-title" className="studio-guide" onClick={e => e.stopPropagation()}><div className="flex items-center justify-between"><CircleHelp size={28} /><button aria-label="Close help" onClick={onClose}><X size={24} /></button></div><h2 id="guide-title">{guide.title}</h2><p className="studio-muted">Take it one step at a time.</p>{canListen && <button className="btn-subtle mt-4" onClick={listen}>{speaking ? <Square size={17} /> : <Volume2 size={19} />}{speaking ? 'Stop listening' : 'Listen to these steps'}</button>}<ol>{guide.steps.map((step, i) => <li key={step}><span>{i + 1}</span><p>{step}</p></li>)}</ol><div className="studio-tip">{guide.tip}</div><Link href="/new" className="studio-add" onClick={onClose}>Add a booking <ArrowRight size={18} /></Link></div></div>;
}
