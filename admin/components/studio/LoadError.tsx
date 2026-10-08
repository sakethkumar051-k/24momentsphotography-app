'use client';
import { RefreshCw } from 'lucide-react';
export default function LoadError({ subject, retry }: { subject: string; retry: () => void }) {
  return <div className="studio-error" role="alert"><span>We couldn’t load {subject}. Please try again.</span><button type="button" onClick={retry}><RefreshCw size={16} />Try again</button></div>;
}
