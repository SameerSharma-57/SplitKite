import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { GoogleSignInButton, OrDivider } from '@/components/GoogleSignInButton';
import { SelectModal, type SelectOption } from '@/components/SelectModal';
import { Card, Field, PrimaryButton, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { SUPPORTED_CURRENCIES, getCurrencyInfo } from '@/lib/currency';
import { getFriendlyErrorMessage } from '@/lib/errors';
import { signInWithGoogle } from '@/lib/oauth';
import { supabase } from '@/lib/supabase';

export default function SignupScreen() {
  const theme = useAppTheme();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const currencyOptions: SelectOption[] = useMemo(
    () =>
      SUPPORTED_CURRENCIES.map((c) => ({
        value: c.code,
        label: `${c.code} (${c.symbol.trim()})`,
        subtitle: c.name,
      })),
    []
  );

  const selectedCurrencyInfo = getCurrencyInfo(currency);

  async function handleGoogle() {
    setError(null);
    setInfo(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Unable to continue with Google.'));
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleSignup() {
    setError(null);
    setInfo(null);

    if (!name.trim()) {
      setError('Enter your display name.');
      return;
    }
    if (!email.trim()) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const { data, error: authErr } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            display_name: name.trim(),
            default_currency: currency,
          },
        },
      });
      if (authErr) throw authErr;

      if (!data.session) {
        setInfo(
          'Account created! Check your email to confirm your address, then sign in. (You can also disable email confirmation in Supabase Auth settings for faster testing.)'
        );
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Unable to create account.'));
    } finally {
      setLoading(false);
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
          <Text style={[styles.title, { color: theme.text }]}>Create account</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Start tracking shared expenses in seconds.
          </Text>
        </View>

        <Card>
          <GoogleSignInButton
            title="Sign up with Google"
            onPress={handleGoogle}
            loading={googleLoading}
            disabled={loading}
          />
          <OrDivider />

          <Field
            label="Full name"
            value={name}
            onChangeText={setName}
            placeholder="Alex Sharma"
          />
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
            placeholder="At least 6 characters"
          />

          <Text style={[styles.label, { color: theme.textMuted }]}>Default currency</Text>
          <Pressable
            onPress={() => setCurrencyPickerOpen(true)}
            style={({ pressed }) => [
              styles.selectBtn,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>
              {selectedCurrencyInfo.symbol.trim()} {selectedCurrencyInfo.code}{' '}
              <Text style={{ color: theme.textMuted, fontWeight: '400', fontSize: 13 }}>
                · {selectedCurrencyInfo.name}
              </Text>
            </Text>
            <Ionicons name="chevron-down" size={18} color={theme.textMuted} />
          </Pressable>

          {error ? (
            <View style={[styles.banner, { backgroundColor: theme.negativeSoft }]}>
              <Text style={{ color: theme.negative, fontSize: 13, fontWeight: '500' }}>{error}</Text>
            </View>
          ) : null}
          {info ? (
            <View style={[styles.banner, { backgroundColor: theme.positiveSoft }]}>
              <Text style={{ color: theme.positive, fontSize: 13, fontWeight: '500' }}>{info}</Text>
            </View>
          ) : null}

          <PrimaryButton title="Sign up" onPress={handleSignup} loading={loading} />

          <View style={styles.footerRow}>
            <Text style={{ color: theme.textMuted, fontSize: 14 }}>Already have an account? </Text>
            <Link href="/(auth)/login" style={{ color: theme.primary, fontWeight: '700', fontSize: 14 }}>
              Sign in
            </Link>
          </View>
        </Card>
      </ScreenScroll>

      <SelectModal
        visible={currencyPickerOpen}
        title="Default currency"
        options={currencyOptions}
        selectedValue={currency}
        onSelect={setCurrency}
        onClose={() => setCurrencyPickerOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 32,
  },
  brand: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoImg: {
    width: 74,
    height: 74,
    marginBottom: 10,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 14,
    marginTop: 4,
    textAlign: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  selectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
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
});
