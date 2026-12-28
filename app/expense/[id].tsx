import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, View } from 'react-native';

import { Avatar, Card, PrimaryButton, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchExpense,
  fetchProfilesByIds,
  restoreExpense,
  softDeleteExpense,
} from '@/lib/api';
import { getCategory } from '@/lib/categories';
import { formatMinor } from '@/lib/currency';
import { getFriendlyErrorMessage } from '@/lib/errors';
import type { Expense, Profile } from '@/lib/types';

export default function ExpenseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useAppTheme();
  const { user } = useAuth();

  const [expense, setExpense] = useState<Expense | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const exp = await fetchExpense(id);
      setExpense(exp);

      const ids = [
        exp.created_by,
        ...exp.payers.map((p) => p.user_id),
        ...exp.splits.map((s) => s.user_id),
      ];
      const map = await fetchProfilesByIds(ids);
      setProfiles(map);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Expense not found.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  function nameOf(userId: string) {
    if (userId === user?.id) return 'You';
    return profiles[userId]?.display_name ?? 'Member';
  }

  async function doDelete() {
    if (!expense) return;
    setBusy(true);
    try {
      await softDeleteExpense(expense.id);
      router.back();
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not delete expense.'));
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    if (Platform.OS === 'web') {
      if (window.confirm('Delete this expense? You can restore it later from Activity.')) {
        doDelete();
      }
      return;
    }
    Alert.alert(
      'Delete expense',
      'Balances will update immediately. You can restore it later from Activity.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: doDelete },
      ]
    );
  }

  async function handleRestore() {
    if (!expense) return;
    setBusy(true);
    try {
      await restoreExpense(expense.id);
      await load();
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not restore expense.'));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (!expense) {
    return (
      <ScreenScroll>
        <Card>
          <Text style={{ color: theme.negative, fontSize: 15 }}>
            {error ?? 'Expense not found.'}
          </Text>
        </Card>
      </ScreenScroll>
    );
  }

  const cat = getCategory(expense.category);

  return (
    <ScreenScroll>
      <Stack.Screen options={{ title: expense.is_settlement ? 'Payment' : 'Expense' }} />

      {expense.deleted_at ? (
        <View style={[styles.deletedBanner, { backgroundColor: theme.warningSoft }]}>
          <Text style={{ color: theme.warning, fontSize: 13, fontWeight: '600' }}>
            This expense is deleted and excluded from balances.
          </Text>
        </View>
      ) : null}

      <Card style={{ marginBottom: 14 }}>
        <View style={styles.headerRow}>
          <View
            style={[
              styles.iconBox,
              { backgroundColor: expense.is_settlement ? theme.positiveSoft : `${cat.color}20` },
            ]}>
            <Ionicons
              name={
                (expense.is_settlement
                  ? 'checkmark-done-outline'
                  : cat.icon) as keyof typeof Ionicons.glyphMap
              }
              size={28}
              color={expense.is_settlement ? theme.positive : cat.color}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>{expense.description}</Text>
            <Text style={[styles.amount, { color: theme.text }]}>
              {formatMinor(expense.amount_minor, expense.currency)}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
              {expense.expense_date} • {expense.is_settlement ? 'Settlement' : `${cat.label} • ${expense.split_type} split`}
            </Text>
          </View>
        </View>

        {expense.notes ? (
          <View style={[styles.notesBox, { backgroundColor: theme.surfaceAlt }]}>
            <Text style={{ color: theme.text, fontSize: 13, lineHeight: 19 }}>{expense.notes}</Text>
          </View>
        ) : null}
      </Card>

      <Card style={{ marginBottom: 14, gap: 10 }}>
        <Text style={[styles.label, { color: theme.textMuted }]}>Paid by</Text>
        {expense.payers.map((p) => (
          <View key={p.user_id} style={styles.personRow}>
            <Avatar name={nameOf(p.user_id)} uri={profiles[p.user_id]?.avatar_url} size={32} />
            <Text style={{ flex: 1, color: theme.text, fontWeight: '600' }}>
              {nameOf(p.user_id)}
            </Text>
            <Text style={{ color: theme.positive, fontWeight: '700' }}>
              {formatMinor(p.paid_minor, expense.currency)}
            </Text>
          </View>
        ))}
      </Card>

      <Card style={{ marginBottom: 18, gap: 10 }}>
        <Text style={[styles.label, { color: theme.textMuted }]}>
          {expense.is_settlement ? 'Received by' : 'Split between'}
        </Text>
        {expense.splits.map((s) => (
          <View key={s.user_id} style={styles.personRow}>
            <Avatar name={nameOf(s.user_id)} uri={profiles[s.user_id]?.avatar_url} size={32} />
            <Text style={{ flex: 1, color: theme.text, fontWeight: '600' }}>
              {nameOf(s.user_id)}
            </Text>
            <Text style={{ color: theme.negative, fontWeight: '700' }}>
              {formatMinor(s.owed_minor, expense.currency)}
            </Text>
          </View>
        ))}
      </Card>

      {error ? (
        <Text style={{ color: theme.negative, fontSize: 13, marginBottom: 12 }}>{error}</Text>
      ) : null}

      {expense.deleted_at ? (
        <PrimaryButton
          title="Restore expense"
          icon="refresh-outline"
          onPress={handleRestore}
          loading={busy}
        />
      ) : (
        <View style={{ gap: 10 }}>
          {!expense.is_settlement ? (
            <PrimaryButton
              title="Edit expense"
              icon="create-outline"
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/expense/new',
                  params: { expenseId: expense.id, groupId: expense.group_id ?? undefined },
                })
              }
            />
          ) : null}
          <PrimaryButton
            title="Delete expense"
            icon="trash-outline"
            variant="danger"
            onPress={confirmDelete}
            loading={busy}
          />
        </View>
      )}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deletedBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  amount: {
    fontSize: 26,
    fontWeight: '800',
    marginTop: 2,
  },
  notesBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
