import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar, Card, EmptyState, PrimaryButton, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchProfilesByIds, saveExpense } from '@/lib/api';
import {
  formatMinor,
  getCurrencyInfo,
  minorToInputString,
  parseAmountToMinor,
} from '@/lib/currency';
import { getFriendlyErrorMessage } from '@/lib/errors';

function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function SettleUpScreen() {
  const params = useLocalSearchParams<{
    groupId?: string;
    groupName?: string;
    payerId?: string;
    payerName?: string;
    payeeId?: string;
    payeeName?: string;
    amountMinor?: string;
    currency?: string;
  }>();

  const theme = useAppTheme();
  const { user } = useAuth();

  const payerId = params.payerId ?? '';
  const payeeId = params.payeeId ?? '';
  const currency = (params.currency ?? 'INR').toUpperCase();
  const currencyInfo = getCurrencyInfo(currency);
  const fullAmountMinor = Number(params.amountMinor ?? 0);
  const groupId = params.groupId || null;

  const [payerLabel, setPayerLabel] = useState(
    params.payerName || (payerId && payerId === user?.id ? 'You' : 'Member')
  );
  const [payeeLabel, setPayeeLabel] = useState(
    params.payeeName || (payeeId && payeeId === user?.id ? 'You' : 'Member')
  );
  const [payerAvatar, setPayerAvatar] = useState<string | null>(null);
  const [payeeAvatar, setPayeeAvatar] = useState<string | null>(null);

  // Partial payment / inline edit amount state
  const [editingAmount, setEditingAmount] = useState(false);
  const [amountInput, setAmountInput] = useState(
    fullAmountMinor > 0 ? minorToInputString(fullAmountMinor, currency) : ''
  );

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Fetch avatars (and fill in names if caller didn't pass them explicitly)
  useEffect(() => {
    if (!payerId || !payeeId) return;

    fetchProfilesByIds([payerId, payeeId])
      .then((map) => {
        setPayerAvatar(map[payerId]?.avatar_url ?? null);
        setPayeeAvatar(map[payeeId]?.avatar_url ?? null);
        if (!params.payerName) {
          setPayerLabel(payerId === user?.id ? 'You' : map[payerId]?.display_name ?? 'Member');
        }
        if (!params.payeeName) {
          setPayeeLabel(payeeId === user?.id ? 'You' : map[payeeId]?.display_name ?? 'Member');
        }
      })
      .catch(() => {});
  }, [payerId, payeeId, params.payerName, params.payeeName, user?.id]);

  const parsedMinor = useMemo(
    () => parseAmountToMinor(amountInput, currency),
    [amountInput, currency]
  );

  const amountError = useMemo(() => {
    if (!editingAmount) return null;
    if (!amountInput.trim()) return 'Enter an amount.';
    if (parsedMinor === null) {
      return currencyInfo.decimals === 0
        ? 'Enter a valid whole number.'
        : `Enter a valid amount (up to ${currencyInfo.decimals} decimals).`;
    }
    if (parsedMinor <= 0) return 'Amount must be greater than zero.';
    return null;
  }, [editingAmount, amountInput, parsedMinor, currencyInfo.decimals]);

  const effectiveAmountMinor =
    parsedMinor !== null && parsedMinor > 0 ? parsedMinor : fullAmountMinor;
  const isPartial =
    parsedMinor !== null && parsedMinor > 0 && parsedMinor < fullAmountMinor;
  const isOverpayment =
    parsedMinor !== null && parsedMinor > fullAmountMinor;
  const remainingMinor = fullAmountMinor - (parsedMinor ?? 0);

  if (!payerId || !payeeId || fullAmountMinor <= 0 || payerId === payeeId) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, justifyContent: 'center' }}>
        <Stack.Screen options={{ title: 'Confirm payment' }} />
        <EmptyState
          icon="swap-horizontal-outline"
          title="Select a balance to settle"
          subtitle="Tap the Settle button next to a balance in any group or on the Friends tab."
          actionTitle="Go back"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  function handleStartEdit() {
    setError(null);
    setAmountInput(minorToInputString(effectiveAmountMinor, currency));
    setEditingAmount(true);
  }

  function handleUseFullBalance() {
    setError(null);
    setAmountInput(minorToInputString(fullAmountMinor, currency));
  }

  async function handleConfirm() {
    setError(null);
    const amountToSave = parseAmountToMinor(amountInput, currency);
    if (amountToSave === null || amountToSave <= 0) {
      setError('Enter a valid payment amount greater than zero.');
      return;
    }

    setSaving(true);
    try {
      const note =
        amountToSave < fullAmountMinor
          ? 'Recorded as a partial external payment outside SplitKite'
          : amountToSave > fullAmountMinor
            ? 'Recorded as an external payment outside SplitKite (exceeded balance)'
            : 'Recorded as an external payment outside SplitKite';

      await saveExpense({
        groupId,
        description: `${payerLabel} paid ${payeeLabel}`,
        amountMinor: amountToSave,
        currency,
        category: 'general',
        splitType: 'settlement',
        expenseDate: todayISO(),
        notes: note,
        isSettlement: true,
        payers: [{ user_id: payerId, paid_minor: amountToSave }],
        splits: [{ user_id: payeeId, owed_minor: amountToSave, split_value: 1 }],
      });
      router.back();
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not record payment.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScreenScroll contentContainerStyle={styles.center}>
      <Stack.Screen options={{ title: 'Confirm payment' }} />

      <Card style={styles.confirmCard}>
        {params.groupName ? (
          <View style={[styles.groupPill, { backgroundColor: theme.surfaceAlt }]}>
            <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '700' }}>
              {params.groupName}
            </Text>
          </View>
        ) : null}

        {/* Visual Transfer Diagram */}
        <View style={styles.transferRow}>
          <View style={styles.avatarCol}>
            <Avatar name={payerLabel} uri={payerAvatar} size={56} />
            <Text numberOfLines={1} style={[styles.personName, { color: theme.text }]}>
              {payerLabel}
            </Text>
          </View>

          <View style={styles.arrowCol}>
            <Ionicons name="arrow-forward" size={26} color={theme.primary} />
          </View>

          <View style={styles.avatarCol}>
            <Avatar name={payeeLabel} uri={payeeAvatar} size={56} />
            <Text numberOfLines={1} style={[styles.personName, { color: theme.text }]}>
              {payeeLabel}
            </Text>
          </View>
        </View>

        <Text style={[styles.sentence, { color: theme.textMuted }]}>
          <Text style={{ color: theme.text, fontWeight: '700' }}>{payerLabel}</Text> paid{' '}
          <Text style={{ color: theme.text, fontWeight: '700' }}>{payeeLabel}</Text>
        </Text>

        {!editingAmount ? (
          <View style={styles.amountBlock}>
            <Text style={[styles.amount, { color: theme.positive }]}>
              {formatMinor(effectiveAmountMinor, currency)}
            </Text>
            {isPartial ? (
              <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                Partial payment · Remaining {formatMinor(remainingMinor, currency)}
              </Text>
            ) : isOverpayment ? (
              <Text style={{ color: theme.warning, fontSize: 12, marginTop: 2 }}>
                Exceeds balance by {formatMinor(Math.abs(remainingMinor), currency)}
              </Text>
            ) : null}
            <Pressable
              onPress={handleStartEdit}
              style={({ pressed }) => [
                styles.editAmountBtn,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}>
              <Ionicons name="pencil-outline" size={14} color={theme.primary} />
              <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '700' }}>
                Edit amount
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.editAmountWrap}>
            <View
              style={[
                styles.amountInputRow,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: amountError ? theme.negative : theme.primary,
                },
              ]}>
              <Text style={[styles.currencyPrefix, { color: theme.textMuted }]}>
                {currencyInfo.symbol.trim()}
              </Text>
              <TextInput
                value={amountInput}
                onChangeText={(val) => {
                  setError(null);
                  setAmountInput(val);
                }}
                keyboardType="decimal-pad"
                autoFocus
                placeholder={minorToInputString(fullAmountMinor, currency)}
                placeholderTextColor={theme.textMuted}
                selectTextOnFocus
                style={[styles.amountInput, { color: theme.text }]}
              />
            </View>

            {amountError ? (
              <Text style={[styles.helperText, { color: theme.negative }]}>{amountError}</Text>
            ) : isPartial ? (
              <Text style={[styles.helperText, { color: theme.textMuted }]}>
                Partial payment · Remaining balance:{' '}
                <Text style={{ color: theme.text, fontWeight: '700' }}>
                  {formatMinor(remainingMinor, currency)}
                </Text>
              </Text>
            ) : isOverpayment ? (
              <Text style={[styles.helperText, { color: theme.warning }]}>
                Exceeds current balance by {formatMinor(Math.abs(remainingMinor), currency)} (reverses
                who owes whom)
              </Text>
            ) : (
              <Text style={[styles.helperText, { color: theme.positive }]}>
                Full balance ({formatMinor(fullAmountMinor, currency)})
              </Text>
            )}

            <View style={styles.editActionsRow}>
              {effectiveAmountMinor !== fullAmountMinor || amountError ? (
                <Pressable onPress={handleUseFullBalance} hitSlop={6}>
                  <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
                    Use full balance
                  </Text>
                </Pressable>
              ) : (
                <View />
              )}
              <Pressable
                onPress={() => {
                  if (!amountError) setEditingAmount(false);
                }}
                disabled={Boolean(amountError)}
                hitSlop={6}>
                <Text
                  style={{
                    color: amountError ? theme.textMuted : theme.primary,
                    fontSize: 13,
                    fontWeight: '700',
                  }}>
                  Done
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* External Payment Warning */}
        <View
          style={[
            styles.warningBox,
            { backgroundColor: theme.warningSoft, borderColor: `${theme.warning}55` },
          ]}>
          <Ionicons name="warning-outline" size={20} color={theme.warning} />
          <Text style={[styles.warningText, { color: theme.warning }]}>
            This confirms a payment happened outside of SplitKite (e.g., cash, UPI, or bank
            transfer). SplitKite does not transfer real money.
          </Text>
        </View>

        {error ? (
          <View style={[styles.errBanner, { backgroundColor: theme.negativeSoft }]}>
            <Text style={{ color: theme.negative, fontSize: 13 }}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          <PrimaryButton
            title={
              isPartial
                ? `Record partial (${formatMinor(effectiveAmountMinor, currency)})`
                : 'Confirm payment recorded'
            }
            icon="checkmark-circle-outline"
            onPress={handleConfirm}
            loading={saving}
            disabled={Boolean(amountError)}
          />
          <PrimaryButton
            title="Cancel"
            variant="secondary"
            onPress={() => router.back()}
            disabled={saving}
          />
        </View>
      </Card>
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  center: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 28,
  },
  confirmCard: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  groupPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    marginBottom: 20,
  },
  transferRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 18,
  },
  avatarCol: {
    alignItems: 'center',
    width: 96,
    gap: 8,
  },
  arrowCol: {
    paddingBottom: 22,
  },
  personName: {
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  sentence: {
    fontSize: 15,
    marginBottom: 6,
  },
  amountBlock: {
    alignItems: 'center',
    marginBottom: 20,
  },
  amount: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  editAmountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 10,
  },
  editAmountWrap: {
    width: '100%',
    marginTop: 6,
    marginBottom: 20,
    gap: 8,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    gap: 6,
  },
  currencyPrefix: {
    fontSize: 22,
    fontWeight: '700',
  },
  amountInput: {
    fontSize: 28,
    fontWeight: '800',
    minWidth: 110,
    textAlign: 'center',
  },
  helperText: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  editActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    width: '100%',
    marginBottom: 20,
  },
  warningText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
  },
  errBanner: {
    padding: 10,
    borderRadius: 10,
    width: '100%',
    marginBottom: 14,
  },
  actions: {
    width: '100%',
    gap: 10,
  },
});
