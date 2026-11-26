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
import { COLORS, FONTS, MAX_FONT_SCALE } from '../constants';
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
  title = 'Studio chat',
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
        accessible
        accessibilityLabel={`${mine ? 'You' : item.senderName || 'Studio'}: ${item.text}`}
      >
        <View
          style={[
            styles.bubble,
            mine ? styles.bubbleMine : styles.bubbleTheirs,
          ]}
        >
          {!mine && (
            <Text style={styles.senderName} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.senderName || 'Studio'}</Text>
          )}
          <Text style={styles.bubbleText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {item.text}
          </Text>
          {time && (
            <Text style={styles.bubbleTime} maxFontSizeMultiplier={MAX_FONT_SCALE}>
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
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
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
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                hitSlop={{ top: 4, bottom: 4 }}
              >
                <Text style={[styles.sideChipText, on && styles.sideChipTextOn]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {s === 'all' ? 'Both' : s === 'bride' ? 'Bride' : 'Groom'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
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
              <View style={styles.emptyIcon}>
                <Ionicons
                  name={readError ? 'cloud-offline-outline' : 'chatbubbles-outline'}
                  size={26}
                  color={readError ? COLORS.textSecondary : COLORS.textPrimary}
                />
              </View>
              <Text style={styles.emptyTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{readError ? 'Messages could not load' : 'No messages yet'}</Text>
              <Text style={styles.emptyBody} maxFontSizeMultiplier={MAX_FONT_SCALE}>{readError ? 'Check your connection and try again.' : emptyBody}</Text>
            </View>
          }
        />

        {error && (
          <View style={styles.errorBar}>
            <Ionicons name="alert-circle-outline" size={16} color={COLORS.error} />
            <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{error}</Text>
          </View>
        )}

        {readError && <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}><OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} /></View>}
        <View style={styles.composer}>
          <View style={styles.inputPill}>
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
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          />
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={sending ? 'Sending message' : 'Send message'}
            accessibilityState={{ disabled: sending || !text.trim(), busy: sending }}
            onPress={send}
            disabled={sending || !text.trim()}
            style={[styles.sendBtn, (!text.trim() || sending) && styles.sendBtnDisabled]}
          >
            <Ionicons name="arrow-up" size={22} color={!text.trim() || sending ? COLORS.textTertiary : COLORS.bg} />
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
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  sideChip: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: COLORS.bgElevated,
    justifyContent: 'center',
  },
  sideChipOn: {
    backgroundColor: COLORS.accentBg,
  },
  sideChipText: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  sideChipTextOn: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
  },
  listContent: { paddingHorizontal: 16, paddingVertical: 12, flexGrow: 1 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    marginTop: 80,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: 18,
    color: COLORS.textPrimary,
    marginTop: 16,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: FONTS.body,
    fontSize: 15,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  bubbleRow: { marginBottom: 10, flexDirection: 'column' },
  bubble: {
    maxWidth: '80%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
  },
  bubbleMine: {
    backgroundColor: COLORS.accentBg,
    borderBottomRightRadius: 6,
  },
  bubbleTheirs: {
    backgroundColor: COLORS.bgElevated,
    borderBottomLeftRadius: 6,
  },
  senderName: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    fontSize: 13,
    marginBottom: 3,
  },
  bubbleText: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 15.5,
    lineHeight: 22,
  },
  bubbleTime: {
    color: COLORS.textTertiary,
    fontFamily: FONTS.body,
    fontSize: 12.5,
    marginTop: 4,
    alignSelf: 'flex-end',
  },

  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  inputPill: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: COLORS.bgElevated,
    borderRadius: 24,
    paddingHorizontal: 18,
  },
  input: {
    maxHeight: 120,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 16,
    paddingTop: 12,
    paddingBottom: 12,
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: COLORS.bgElevated,
  },

  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: COLORS.errorBg,
  },
  errorText: {
    flex: 1,
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
  },
});
