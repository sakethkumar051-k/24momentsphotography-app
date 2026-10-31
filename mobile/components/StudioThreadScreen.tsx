import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  collection,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { db } from '../lib/firebase';
import { useAuth } from '../hooks/useAuth';
import { callFn } from '../lib/callFn';
import { ScreenHeader, OutlineButton } from './ui';
import { COLORS, FONTS } from '../constants';
import { log } from '@/lib/log';

interface ChatMsg {
  id: string;
  senderId: string;
  senderRole: string;
  senderName: string;
  text: string;
  sentAt: { toDate?: () => Date } | null;
}

export default function StudioThreadScreen({
  parentType,
  parentId,
  emptyBody,
  title = 'Studio Chat',
  familyFilter = false,
}: {
  parentType: 'wedding' | 'booking' | 'weddingEvent';
  parentId: string;
  emptyBody: string;
  title?: string;
  familyFilter?: boolean;
}) {
  const router = useRouter();
  const { user, userDoc } = useAuth();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [readError, setReadError] = useState(false);
  const [side, setSide] = useState<'all' | 'bride' | 'groom'>('all');
  const listRef = useRef<FlatList<ChatMsg>>(null);

  useEffect(() => {
    setError(null);
    setReadError(false);
    setMessages([]);
    if (!parentId) { setError('This conversation is unavailable.'); setReadError(true); return; }
    let cancelled = false;
    let colRef;
    if (parentType === 'weddingEvent') {
      const split = parentId.indexOf('__');
      if (split <= 0 || split === parentId.length - 2) { setError('This conversation is unavailable.'); setReadError(true); return; }
      const weddingId = parentId.slice(0, split);
      const eventId = parentId.slice(split + 2);
      colRef = collection(
        db,
        'weddings',
        weddingId,
        'events',
        eventId,
        'messages',
      );
    } else {
      const col = parentType === 'wedding' ? 'weddings' : 'bookings';
      colRef = collection(db, col, parentId, 'messages');
    }
    const q = query(colRef, orderBy('sentAt', 'asc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (cancelled) return;
        setReadError(false);
        setError(null);
        setMessages(
          snap.docs.map((d) => ({ id: d.id, ...d.data() } as ChatMsg)),
        );
        setTimeout(
          () => listRef.current?.scrollToEnd({ animated: true }),
          80,
        );
      },
      (err) => {
        if (cancelled) return;
        setReadError(true);
        log.warn('chat listener error', err);
        setError(
          parentType === 'weddingEvent'
            ? 'Could not load crew chat. Ask the studio to assign you to this event.'
            : 'Could not load messages.',
        );
      },
    );
    return () => { cancelled = true; unsub(); };
  }, [parentType, parentId, retry]);

  async function send() {
    if (!text.trim() || sending) return;
    if (!user || !userDoc || !parentId) {
      setError('Not signed in');
      return;
    }
    const msg = text.trim();
    setSending(true);
    setError(null);
    try {
      const tagged =
        familyFilter && side !== 'all'
          ? `[${side === 'bride' ? 'Bride' : 'Groom'}] ${msg}`
          : msg;
      if (tagged.length > 2000) { setError('Keep your message within 2,000 characters, including the family label.'); return; }
      await callFn('sendStudioMessage', {
        parentType,
        parentId,
        text: tagged,
      });
      setText(current => current.trim() === msg ? '' : current);
      try {
        void Haptics.selectionAsync().catch(() => {});
      } catch {
        /* noop */
      }
    } catch {
      setError('Could not send — please try again');
    } finally {
      setSending(false);
    }
  }

  const renderItem = ({ item }: { item: ChatMsg }) => {
    const mine = item.senderId === user?.uid;
    const time = item.sentAt?.toDate?.();
    return (
      <View
        style={[
          styles.bubbleRow,
          mine ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' },
        ]}
      >
        <View
          style={[
            styles.bubble,
            mine ? styles.bubbleMine : styles.bubbleTheirs,
          ]}
        >
          {!mine && (
            <Text style={styles.senderName}>{item.senderName || 'Studio'}</Text>
          )}
          <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>
            {item.text}
          </Text>
          {time && (
            <Text style={[styles.bubbleTime, mine && styles.bubbleTimeMine]}>
              {time.toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title={title} onBack={() => router.back()} />
      {familyFilter ? (
        <View style={styles.sideRow}>
          {(['all', 'bride', 'groom'] as const).map((s) => {
            const on = side === s;
            return (
              <TouchableOpacity
                key={s}
                onPress={() => setSide(s)}
                style={[styles.sideChip, on && styles.sideChipOn]}
              >
                <Text style={[styles.sideChipText, on && styles.sideChipTextOn]}>
                  {s === 'all' ? 'Both' : s === 'bride' ? 'Bride' : 'Groom'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
      >
        <FlatList
          ref={listRef}
          data={
            familyFilter && side !== 'all'
              ? messages.filter((m) =>
                  m.text.startsWith(
                    side === 'bride' ? '[Bride]' : '[Groom]',
                  ),
                )
              : messages
          }
          keyExtractor={(m) => m.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          onContentSizeChange={() =>
            listRef.current?.scrollToEnd({ animated: false })
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons
                name="chatbubbles-outline"
                size={32}
                color={COLORS.textTertiary}
              />
              <Text style={styles.emptyTitle}>{readError ? 'Messages could not load' : 'No messages yet'}</Text>
              <Text style={styles.emptyBody}>{readError ? 'Check your connection and try again.' : emptyBody}</Text>
            </View>
          }
        />

        {error && (
          <View style={styles.errorBar}>
            <Ionicons name="alert-circle" size={12} color={COLORS.error} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {readError && <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}><OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} /></View>}
        <View style={styles.composer}>
          <TextInput
            accessibilityLabel="Message"
            maxLength={familyFilter && side !== 'all' ? 1992 : 2000}
            value={text}
            onChangeText={setText}
            placeholder={
              parentType === 'weddingEvent'
                ? 'Message the studio and crew'
                : 'Message the studio'
            }
            placeholderTextColor={COLORS.textTertiary}
            style={styles.input}
            multiline
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={sending ? 'Sending message' : 'Send message'}
            accessibilityState={{ disabled: sending || !text.trim(), busy: sending }}
            onPress={send}
            disabled={sending || !text.trim()}
            style={[styles.sendBtn, (!text.trim() || sending) && { opacity: 0.4 }]}
          >
            <Ionicons name="send" size={16} color={COLORS.bg} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  sideRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  sideChip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    justifyContent: 'center',
  },
  sideChipOn: {
    borderColor: 'rgba(201,168,76,0.4)',
    backgroundColor: 'rgba(201,168,76,0.12)',
  },
  sideChipText: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  sideChipTextOn: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
  },
  listContent: { padding: 16, flexGrow: 1 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    marginTop: 80,
  },
  emptyTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: 16,
    color: COLORS.textPrimary,
    marginTop: 10,
    marginBottom: 4,
  },
  emptyBody: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  bubbleRow: { marginBottom: 8, flexDirection: 'column' },
  bubble: {
    maxWidth: '80%',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  bubbleMine: {
    backgroundColor: COLORS.accent,
    borderBottomRightRadius: 4,
  },
  bubbleTheirs: {
    backgroundColor: COLORS.bgElevated,
    borderBottomLeftRadius: 4,
  },
  senderName: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
    fontSize: 10,
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  bubbleText: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 14,
    lineHeight: 20,
  },
  bubbleTextMine: {
    color: COLORS.bg,
  },
  bubbleTime: {
    color: 'rgba(245,242,234,0.35)',
    fontSize: 10,
    marginTop: 3,
    alignSelf: 'flex-end',
  },
  bubbleTimeMine: {
    color: 'rgba(0,0,0,0.4)',
  },

  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 40,
    backgroundColor: COLORS.bgCard,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },

  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: 'rgba(239,68,68,0.1)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(239,68,68,0.2)',
  },
  errorText: {
    color: COLORS.error,
    fontFamily: FONTS.body,
    fontSize: 11,
  },
});
