import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { GoogleSignInButton, OrDivider } from '@/components/GoogleSignInButton';
import { Card, Field, PrimaryButton, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { getFriendlyErrorMessage } from '@/lib/errors';
import { signInWithGoogle } from '@/lib/oauth';
import { supabase } from '@/lib/supabase';

export default function LoginScreen() {
  const theme = useAppTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Forgot password modal state
  const [resetVisible, setResetVisible] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [resetLoading, setResetLoading] = useState(false);

  async function handleGoogle() {
    setError(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Unable to sign in with Google.'));
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleLogin() {
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    setLoading(true);
    try {
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (authErr) throw authErr;
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Unable to sign in.'));
    } finally {
      setLoading(false);
    }
  }

  function openResetModal() {
    setResetEmail(email.trim());
    setResetError(null);
    setResetSuccess(null);
    setResetVisible(true);
  }

  async function handleSendReset() {
    setResetError(null);
    setResetSuccess(null);
    const target = resetEmail.trim().toLowerCase();
    if (!target) {
      setResetError('Enter your registered email address.');
      return;
    }

    setResetLoading(true);
    try {
      const redirectTo =
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? window.location.origin
          : 'splitkite://auth/callback';
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(target, {
        redirectTo,
      });
      if (resetErr) throw resetErr;
      setResetSuccess('Password reset link sent! Check your email inbox.');
    } catch (err) {
      setResetError(
        getFriendlyErrorMessage(err, 'Could not send reset email. Please try again.')
      );
    } finally {
      setResetLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenScroll contentContainerStyle={styles.center}>
        <View style={styles.brand}>
          <Image
            source={require('@/assets/images/splash-icon.png')}
            style={styles.logoImg}
            resizeMode="contain"
          />
          <Text style={[styles.title, { color: theme.text }]}>SplitKite</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Split bills effortlessly with roommates, trips, and friends.
          </Text>
        </View>

        <Card>
          <GoogleSignInButton
            title="Continue with Google"
            onPress={handleGoogle}
            loading={googleLoading}
            disabled={loading}
          />
          <OrDivider />

          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="you@example.com"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            placeholder="••••••••"
          />

          <View style={styles.forgotRow}>
            <Pressable onPress={openResetModal} hitSlop={8}>
              <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '600' }}>
                Forgot password?
              </Text>
            </Pressable>
          </View>

          {error ? (
            <View style={[styles.banner, { backgroundColor: theme.negativeSoft }]}>
              <Text style={{ color: theme.negative, fontSize: 13, fontWeight: '500' }}>{error}</Text>
            </View>
          ) : null}
          <PrimaryButton title="Sign in" onPress={handleLogin} loading={loading} />

          <View style={styles.footerRow}>
            <Text style={{ color: theme.textMuted, fontSize: 14 }}>New here? </Text>
            <Link href="/(auth)/signup" style={{ color: theme.primary, fontWeight: '700', fontSize: 14 }}>
              Create an account
            </Link>
          </View>
        </Card>
      </ScreenScroll>

      {/* Forgot Password Modal */}
      <Modal
        visible={resetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setResetVisible(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setResetVisible(false)}>
          <Pressable
            style={[styles.modalSheet, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Reset password</Text>
              <Pressable onPress={() => setResetVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={theme.textMuted} />
              </Pressable>
            </View>

            <Text style={{ color: theme.textMuted, fontSize: 14, lineHeight: 20, marginBottom: 14 }}>
              Enter your account email and we'll send you a link to set a new password.
            </Text>

            <Field
              label="Email"
              value={resetEmail}
              onChangeText={setResetEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              placeholder="you@example.com"
            />

            {resetError ? (
              <View style={[styles.banner, { backgroundColor: theme.negativeSoft }]}>
                <Text style={{ color: theme.negative, fontSize: 13, fontWeight: '500' }}>
                  {resetError}
                </Text>
              </View>
            ) : null}

            {resetSuccess ? (
              <View style={[styles.banner, { backgroundColor: theme.positiveSoft }]}>
                <Text style={{ color: theme.positive, fontSize: 13, fontWeight: '500' }}>
                  {resetSuccess}
                </Text>
              </View>
            ) : null}

            <PrimaryButton
              title={resetSuccess ? 'Send again' : 'Send reset link'}
              onPress={handleSendReset}
              loading={resetLoading}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 40,
  },
  brand: {
    alignItems: 'center',
    marginBottom: 28,
  },
  logoImg: {
    width: 78,
    height: 78,
    marginBottom: 10,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    marginTop: 6,
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 20,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: -6,
    marginBottom: 14,
  },
  banner: {
    padding: 10,
    borderRadius: 10,
    marginBottom: 14,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 18,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    padding: 20,
    paddingBottom: 32,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
});
