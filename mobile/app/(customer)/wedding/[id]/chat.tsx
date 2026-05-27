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
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  addDoc,
  collection,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { db } from '../../../../lib/firebase';
import { useAuth } from '../../../../hooks/useAuth';
import { ScreenHeader } from '../../../../components/ui';
import { COLORS, FONTS } from '../../../../constants';
import { log } from '@/lib/log';

interface ChatMsg {
  id: string;
  senderId: string;
  senderRole: 'admin' | 'customer';
  senderName: string;
  text: string;
  sentAt: { toDate?: () => Date } | null;
}

export default function WeddingChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, userDoc } = useAuth();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMsg>>(null);

  useEffect(() => {
    if (!id) return;
    const q = query(
      collection(db, 'weddings', id, 'messages'),
      orderBy('sentAt', 'asc'),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({ id: d.id, ...d.data() } as ChatMsg)),
        );
        setTimeout(
          () => listRef.current?.scrollToEnd({ animated: true }),
          80,
        );
      },
      (err) => {
        log.warn('chat listener error', err);
      },
    );
    return () => unsub();
  }, [id]);

  async function send() {
    if (!text.trim() || sending) return;
    if (!user || !userDoc || !id) {
      setError('Not signed in');
      return;
    }
    const msg = text.trim();
    setSending(true);
    setError(null);
    try {
      await addDoc(collection(db, 'weddings', id, 'messages'), {
        senderId: user.uid,
        senderRole: 'customer',
        senderName: userDoc.name,
        text: msg,
        sentAt: serverTimestamp(),
      });
      setText('');
      try {
        Haptics.selectionAsync();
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
    const mine = item.senderRole === 'customer';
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
            <Text style={styles.bubbleTime}>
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
      <ScreenHeader title="Studio Chat" onBack={() => router.back()} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
      >
        <FlatList
          ref={listRef}
          data={messages}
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
              <Text style={styles.emptyTitle}>No messages yet</Text>
              <Text style={styles.emptyBody}>
                Say hello — the studio team is here to help with anything about
                your wedding.
              </Text>
            </View>
          }
        />

        {error && (
          <View style={styles.errorBar}>
            <Ionicons name="alert-circle" size={12} color={COLORS.error} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <View style={styles.composer}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Message the studio"
            placeholderTextColor={COLORS.textTertiary}
            style={styles.input}
            multiline
          />
          <TouchableOpacity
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
    color: 'rgba(0,0,0,0.4)',
    fontSize: 10,
    marginTop: 3,
    alignSelf: 'flex-end',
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
