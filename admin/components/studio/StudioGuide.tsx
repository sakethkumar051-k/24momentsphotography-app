'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { X, ArrowRight, CircleHelp, Volume2, Square } from 'lucide-react';
const guides: Record<string, { title: string; steps: string[]; tip: string }> = {
  '/operations': { title: 'Track costs and your team', steps: ['Choose a project to review its costs and estimated profit.', 'Add freelancer fees, salary records or travel expenses. Record payments only after paying the person.', 'Review attendance and approve or decline leave requests.'], tip: 'Profit uses agreed revenue and costs. Money received and money paid are shown separately.' },
  '/': { title: 'Start your day here', steps: ['Read “What needs doing” from top to bottom. Each open job shows its one next step.', 'Click a line to open that job. The gold card at the top of the job tells you exactly what to do.', 'Grey lines are waiting on the customer. Use Shortcuts at the bottom to add a booking or check the calendar.'], tip: 'Every job follows the same order: quote → advance → team → shoot day → delivery.' },
  '/bookings': { title: 'Manage a booking', steps: ['Search for the customer’s name or phone number, or filter by status.', 'Open the booking. The card at the top shows the next step and has a button for it.', 'The numbered tabs follow the job: 1 Overview, 2 Quote & payments, 3 Team, 4 Shoot day, 5 Photos & delivery.'], tip: 'If a customer agrees to a price in person or by phone, use “Customer agreed — mark accepted”. Record a payment only after you receive the money.' },
  '/weddings': { title: 'Manage a wedding', steps: ['Open the couple’s wedding. “Your next step” at the top tells you what to do.', 'In Events, add each function (haldi, sangeet, wedding…) with its date and place, then choose the bride-side and groom-side team.', 'Send the price in Price quote, track money in Payments, and deliver photos and albums from step 4 inside each function.'], tip: 'A wedding can have several functions. Add each function only once.' },
  '/schedule': { title: 'Check your calendar', steps: ['Use the arrows or Today to move between months and see the shoots on each day.', 'Open an event to check its customer, location, and team.', 'Review assignments so everyone knows their work.'], tip: 'Event dates saved on bookings and weddings appear here automatically.' },
  '/photographers': { title: 'Manage your team', steps: ['Add a team member with their contact details.', 'Choose what they do: photography, video, editing, or team lead.', 'Use Edit to change their role or contact details, or archive people who have left.'], tip: 'Assign team members from the booking or wedding they will work on.' },
  '/customers': { title: 'Find a customer', steps: ['Search by name or phone number.', 'Open the customer to see their contact details and booking history.', 'To book a new job, choose Add a booking and select the customer.'], tip: 'The booking form also lets you save a new walk-in customer.' },
  '/storage': { title: 'Keep track of files and equipment', steps: ['Choose the files or equipment section you need.', 'Record which drive or folder contains a job’s files.', 'Record equipment going out and mark it returned when it comes back.'], tip: 'Write the physical location clearly so another person can find the drive.' },
  '/reports': { title: 'Understand your money', steps: ['Choose the date range you want to review.', 'Check money received and the balance customers still owe.', 'Open the job from Bookings or Weddings to record a payment.'], tip: 'A price quote is an agreed price. It does not mean money has been received.' },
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
