import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, EmptyState, PrimaryButton } from '@/components/ui';
import { MAX_WEB_WIDTH, useAppTheme } from '@/constants/Theme';
import { formatMinor, getCurrencyInfo, parseAmountToMinor } from '@/lib/currency';
import { commitPayersDraft, getPayersDraft } from '@/lib/expenseDraft';

export default function MultiplePayersScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const draft = getPayersDraft();

  const [payerInputs, setPayerInputs] = useState<Record<string, string>>(draft?.payerInputs ?? {});

  if (!draft) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, justifyContent: 'center' }}>
        <Stack.Screen options={{ title: 'Who paid?' }} />
        <EmptyState
          icon="wallet-outline"
          title="No expense selected"
          subtitle="Open this screen from Add Expense to enter multiple payers."
          actionTitle="Go back"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const { amountMinor, currency, participants, currentUserId } = draft;
  const currencyInfo = getCurrencyInfo(currency);

  const summary = useMemo(() => {
    let entered = 0;
    let invalid = false;
    let count = 0;
    for (const p of participants) {
      const raw = (payerInputs[p.id] ?? '').trim();
      if (!raw) continue;
      const m = parseAmountToMinor(raw, currency);
      if (m === null) {
        invalid = true;
      } else if (m > 0) {
        entered += m;
        count += 1;
      }
    }
    const diff = amountMinor - entered;
    const valid = !invalid && count > 0 && (amountMinor <= 0 || diff === 0);
    return { entered, diff, invalid, count, valid };
  }, [participants, payerInputs, currency, amountMinor]);

  function nameOf(id: string) {
    if (id === currentUserId) return 'You';
    return participants.find((p) => p.id === id)?.display_name ?? 'Member';
  }

  function handleDone() {
    commitPayersDraft(payerInputs);
    router.back();
  }

  const canApply = amountMinor <= 0 ? summary.count > 0 && !summary.invalid : summary.valid;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          title: 'Enter paid amounts',
          headerRight: () => (
            <Pressable
              onPress={handleDone}
              disabled={!canApply}
              hitSlop={10}
              style={{ opacity: canApply ? 1 : 0.4, paddingRight: 4 }}>
              <Text style={{ color: theme.primary, fontSize: 16, fontWeight: '800' }}>Done</Text>
            </Pressable>
          ),
        }}
      />

      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}>
        <View style={styles.webInner}>
          <View style={styles.headingBox}>
            <Text style={[styles.heading, { color: theme.text }]}>Who paid?</Text>
            <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>
              Enter how much each person paid toward this bill.
            </Text>
          </View>

          {amountMinor <= 0 ? (
            <View style={[styles.noticeBanner, { backgroundColor: theme.warningSoft }]}>
              <Ionicons name="information-circle-outline" size={18} color={theme.warning} />
              <Text style={{ flex: 1, color: theme.warning, fontSize: 13 }}>
                Enter the total expense amount first to auto-check remaining balance.
              </Text>
            </View>
          ) : null}

          <View
            style={[
              styles.listCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}>
            {participants.map((p, idx) => {
              const isLast = idx === participants.length - 1;
              return (
                <View
                  key={p.id}
                  style={[
                    styles.personRow,
                    !isLast && { borderBottomWidth: 1, borderBottomColor: theme.border },
                  ]}>
                  <Avatar name={p.display_name} uri={p.avatar_url} size={40} />
                  <Text numberOfLines={1} style={[styles.personName, { color: theme.text }]}>
                    {nameOf(p.id)}
                  </Text>
                  <View
                    style={[
                      styles.inputWrap,
                      { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                    ]}>
                    <Text style={{ color: theme.textMuted, fontWeight: '700', fontSize: 14 }}>
                      {currencyInfo.symbol.trim()}
                    </Text>
                    <TextInput
                      value={payerInputs[p.id] ?? ''}
                      onChangeText={(val) =>
                        setPayerInputs((prev) => ({ ...prev, [p.id]: val }))
                      }
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor={theme.textMuted}
                      style={[styles.numInput, { color: theme.text }]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            paddingBottom: Math.max(16, insets.bottom + 10),
          },
        ]}>
        <View style={styles.webInner}>
          <View style={styles.footerInfo}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.footerPrimary, { color: theme.text }]}>
                {formatMinor(summary.entered, currency)}
                {amountMinor > 0 ? ` of ${formatMinor(amountMinor, currency)}` : ''}
              </Text>
              <Text
                style={{
                  color: canApply ? theme.positive : theme.negative,
                  fontSize: 13,
                  fontWeight: '700',
                  marginTop: 2,
                }}>
                {summary.invalid
                  ? 'Invalid amount entered'
                  : amountMinor <= 0
                    ? `${summary.count} payer(s)`
                    : summary.diff === 0
                      ? 'All matched!'
                      : summary.diff > 0
                        ? `${formatMinor(summary.diff, currency)} left`
                        : `${formatMinor(Math.abs(summary.diff), currency)} over`}
              </Text>
            </View>
            <PrimaryButton
              title="Apply"
              onPress={handleDone}
              disabled={!canApply}
              style={{ minWidth: 112 }}
            />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  webInner: {
    width: '100%',
    maxWidth: MAX_WEB_WIDTH,
    alignSelf: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  headingBox: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 18,
  },
  heading: {
    fontSize: 19,
    fontWeight: '800',
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  listCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
  },
  personName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 44,
    minWidth: 116,
    justifyContent: 'flex-end',
  },
  numInput: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'right',
    minWidth: 64,
    paddingVertical: 0,
  },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  footerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  footerPrimary: {
    fontSize: 16,
    fontWeight: '800',
  },
});
