import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../hooks/useAuth';
import { signOutAndClearPush } from '../lib/session';
import { OutlineButton } from '../components/ui';
import { COLORS, FONTS } from '../constants';

/**
 * Entry route ("/"). Role routing lives in one place: the AuthProvider
 * (hooks/useAuth) replaces this screen with the login screen or the role's
 * home group as soon as auth resolves; accounts with a role the app does not
 * serve are signed out there with a message on the login screen. This screen
 * only shows progress meanwhile, plus a way out if the profile never loads.
 */
export default function Index() {
  const { loading, user, userDoc } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  if (loading || (user && !userDoc && !signingOut)) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        {!loading ? (
          <>
            <Text style={styles.body}>Still loading your account…</Text>
            <OutlineButton
              title="Sign out"
              onPress={() => {
                setSigningOut(true);
                void signOutAndClearPush().catch(() => setSigningOut(false));
              }}
              style={{ marginTop: 16 }}
            />
          </>
        ) : null}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.center}>
      <ActivityIndicator size="large" color={COLORS.accent} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  body: {
    marginTop: 16,
    fontFamily: FONTS.body,
    fontSize: 15,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
});
