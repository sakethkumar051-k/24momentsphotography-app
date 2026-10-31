'use client';

import { useEffect, useRef, useState } from 'react';
import {
  collection,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { callFn } from '@/lib/call-fn';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';
import { Loader2, Send } from 'lucide-react';

interface ChatMsg {
  id: string;
  senderId: string;
  senderRole: string;
  senderName: string;
  text: string;
  sentAt: { toDate?: () => Date } | null;
}

/**
 * Operational thread for one wedding event. Crew and the studio see it;
 * the couple does not.
 */
export default function EventCrewChat({
  weddingId,
  eventId,
}: {
  weddingId: string;
  eventId: string;
}) {
  const uid = useAdminAuthUid();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const parentId = `${weddingId}__${eventId}`;

  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  useEffect(() => {
    setLoadError(false);
    const q = query(
      collection(
        clientDb,
        'weddings',
        weddingId,
        'events',
        eventId,
        'messages',
      ),
      orderBy('sentAt', 'asc'),
    );
    const unsub = onSnapshot(q, (snap) => {
      setMessages(
        snap.docs.map((d) => ({ id: d.id, ...d.data() } as ChatMsg)),
      );
      setTimeout(
        () => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }),
        60,
      );
    }, () => setLoadError(true));
    return () => unsub();
  }, [weddingId, eventId, loadAttempt]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    const msg = text.trim();
    setSending(true);
    setError(null);
    try {
      await callFn('sendStudioMessage', {
        parentType: 'weddingEvent',
        parentId,
        text: msg,
      });
      setText(current => current.trim() === msg ? '' : current);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send');
    } finally {
      setSending(false);
    }
  }

  return (
    <div>
      {loadError && <div role="alert" className="p-3 text-sm text-red-300">Could not load messages. <button type="button" className="underline" onClick={() => setLoadAttempt(value => value + 1)}>Try again</button></div>}
      <p className="text-[11px] uppercase tracking-wider text-gold mb-1">
        Crew chat
      </p>
      <p className="text-[11px] text-[#A1A1AC] mb-2">
        Photographers and editors on this event. The couple cannot see this.
      </p>
      <div className="max-h-[220px] overflow-y-auto space-y-2 rounded-lg bg-black/20 p-2 border border-white/5">
        {messages.length === 0 ? (
          <p className="text-[12px] text-[#A1A1AC] px-1 py-3 text-center">
            No messages yet.
          </p>
        ) : (
          messages.map((m) => {
            const mine = uid != null && m.senderId === uid;
            return (
              <div
                key={m.id}
                className={`text-[12px] ${mine ? 'text-right' : 'text-left'}`}
              >
                <p className="text-[10px] text-[#A1A1AC] mb-0.5">
                  {m.senderName}
                </p>
                <span
                  className={`inline-block px-2.5 py-1.5 rounded-lg ${
                    mine
                      ? 'bg-gold/15 text-[#F5F2EA]'
                      : 'bg-white/5 text-[#F5F2EA]'
                  }`}
                >
                  {m.text}
                </span>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
      {error ? (
        <p className="text-[11px] text-error mt-1.5">{error}</p>
      ) : null}
      <form onSubmit={send} className="flex gap-2 mt-2">
        <input
          aria-label="Message to assigned crew"
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message the crew"
          className="input-field flex-1 text-[13px]"
        />
        <button
          type="submit"
          aria-label={sending ? "Sending crew message" : "Send crew message"}
          disabled={sending || !text.trim()}
          className="btn-gold px-3 disabled:opacity-40"
        >
          {sending ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
        </button>
      </form>
    </div>
  );
}
