import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/constants/Theme';
import { getExpenseUserDelta } from '@/lib/balances';
import { getCategory } from '@/lib/categories';
import { formatMinor } from '@/lib/currency';
import type { Expense, Profile } from '@/lib/types';

function formatShortDate(isoDate: string): { month: string; day: string } {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return { month: '', day: isoDate };
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  const month = date.toLocaleString('en-US', { month: 'short' }).toUpperCase();
  return { month, day: String(Number(parts[2])) };
}

export function ExpenseRow({
  expense,
  currentUserId,
  profiles,
  onPress,
}: {
  expense: Expense;
  currentUserId: string;
  profiles: Record<string, Profile>;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  const cat = getCategory(expense.category);
  const delta = getExpenseUserDelta(expense, currentUserId);
  const { month, day } = formatShortDate(expense.expense_date);

  const payerNames = expense.payers
    .filter((p) => p.paid_minor > 0)
    .map((p) => (p.user_id === currentUserId ? 'You' : profiles[p.user_id]?.display_name ?? 'Member'));

  const subtitle = expense.is_settlement
    ? `${payerNames.join(', ')} paid ${formatMinor(expense.amount_minor, expense.currency)}`
    : `${payerNames.length > 1 ? `${payerNames.length} people` : payerNames[0] ?? 'Someone'} paid ${formatMinor(expense.amount_minor, expense.currency)}`;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? 0.78 : expense.deleted_at ? 0.5 : 1,
        },
      ]}>
      <View style={styles.dateCol}>
        <Text style={[styles.monthText, { color: theme.textMuted }]}>{month}</Text>
        <Text style={[styles.dayText, { color: theme.text }]}>{day}</Text>
      </View>

      <View
        style={[
          styles.iconBox,
          {
            backgroundColor: expense.is_settlement ? theme.positiveSoft : `${cat.color}28`,
          },
        ]}>
        <Ionicons
          name={
            (expense.is_settlement
              ? 'checkmark-done-outline'
              : cat.icon) as keyof typeof Ionicons.glyphMap
          }
          size={20}
          color={expense.is_settlement ? theme.positive : cat.color}
        />
      </View>

      <View style={styles.midCol}>
        <Text
          numberOfLines={1}
          style={[
            styles.title,
            {
              color: theme.text,
              textDecorationLine: expense.deleted_at ? 'line-through' : 'none',
            },
          ]}>
          {expense.description}
        </Text>
        <Text numberOfLines={1} style={[styles.subtitle, { color: theme.textMuted }]}>
          {subtitle}
        </Text>
      </View>

      <View style={styles.rightCol}>
        {delta === 0 ? (
          <Text style={[styles.deltaLabel, { color: theme.textMuted }]}>not involved</Text>
        ) : (
          <>
            <Text
              style={[
                styles.deltaLabel,
                { color: delta > 0 ? theme.positive : theme.negative },
              ]}>
              {expense.is_settlement
                ? delta > 0
                  ? 'you paid'
                  : 'you received'
                : delta > 0
                  ? 'you lent'
                  : 'you borrowed'}
            </Text>
            <Text
              style={[
                styles.deltaAmt,
                { color: delta > 0 ? theme.positive : theme.negative },
              ]}>
              {formatMinor(Math.abs(delta), expense.currency)}
            </Text>
          </>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  dateCol: {
    width: 34,
    alignItems: 'center',
  },
  monthText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  dayText: {
    fontSize: 16,
    fontWeight: '700',
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  midCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 12,
  },
  rightCol: {
    alignItems: 'flex-end',
    minWidth: 78,
  },
  deltaLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  deltaAmt: {
    fontSize: 14,
    fontWeight: '700',
  },
});
