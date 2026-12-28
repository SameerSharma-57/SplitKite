import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SelectModal, type SelectOption } from '@/components/SelectModal';
import { Avatar, Card, Field, PrimaryButton, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import { updateMyProfile } from '@/lib/api';
import { SUPPORTED_CURRENCIES, getCurrencyInfo } from '@/lib/currency';
import { getFriendlyErrorMessage } from '@/lib/errors';

export default function AccountScreen() {
  const theme = useAppTheme();
  const { user, profile, refreshProfile, signOut } = useAuth();

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [currency, setCurrency] = useState(profile?.default_currency ?? 'INR');
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name);
      setCurrency(profile.default_currency);
    }
  }, [profile]);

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

  async function handleSave() {
    if (!user) return;
    setError(null);
    setMessage(null);
    if (!displayName.trim()) {
      setError('Display name cannot be empty.');
      return;
    }

    setSaving(true);
    try {
      await updateMyProfile(user.id, {
        display_name: displayName.trim(),
        default_currency: currency,
      });
      await refreshProfile();
      setMessage('Profile updated.');
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not save profile.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScreenScroll>
        <Card style={styles.headerCard}>
          <Avatar
            name={profile?.display_name ?? user?.email ?? '?'}
            uri={profile?.avatar_url}
            size={56}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { color: theme.text }]}>
              {profile?.display_name ?? 'Loading...'}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 13 }}>{user?.email}</Text>
          </View>
        </Card>

        <Card style={{ marginTop: 14 }}>
          <Field label="Display name" value={displayName} onChangeText={setDisplayName} />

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
            <Text style={{ color: theme.negative, fontSize: 13, marginBottom: 10 }}>{error}</Text>
          ) : null}
          {message ? (
            <Text style={{ color: theme.positive, fontSize: 13, marginBottom: 10 }}>{message}</Text>
          ) : null}

          <PrimaryButton title="Save changes" onPress={handleSave} loading={saving} />
        </Card>

        <Card style={{ marginTop: 14, gap: 8 }}>
          <Text style={[styles.label, { color: theme.textMuted, marginBottom: 2 }]}>About</Text>
          <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>SplitKite MVP v1.0</Text>
          <Text style={{ color: theme.textMuted, fontSize: 13, lineHeight: 19 }}>
            Powered by Expo, React Native, TypeScript, and Supabase PostgreSQL — single codebase for
            Android and Web.
          </Text>
        </Card>

        <PrimaryButton
          title="Sign out"
          variant="ghost"
          icon="log-out-outline"
          onPress={signOut}
          style={{ marginTop: 20 }}
        />
      </ScreenScroll>

      <SelectModal
        visible={currencyPickerOpen}
        title="Default currency"
        options={currencyOptions}
        selectedValue={currency}
        onSelect={setCurrency}
        onClose={() => setCurrencyPickerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  name: {
    fontSize: 19,
    fontWeight: '800',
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
});
