import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { MonthlyBarChart } from '@/components/AnalyticsCharts';
import { ExpenseRow } from '@/components/ExpenseRow';
import { Card, EmptyState, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchExpenses, fetchProfilesByIds } from '@/lib/api';
import {
  computeCategoryTrend,
  currentMonthKey,
  formatMonthLabel,
  getExpenseSpendAmount,
  type AnalyticsMode,
} from '@/lib/analytics';
import { getCategory } from '@/lib/categories';
import { formatMinor } from '@/lib/currency';
import { getFriendlyErrorMessage } from '@/lib/errors';
import type { Expense, Profile } from '@/lib/types';

export default function CategoryTrendScreen() {
  const params = useLocalSearchParams<{
    category?: string;
    currency?: string;
    monthKey?: string;
    mode?: string;
    groupId?: string;
    groupName?: string;
    isSelf?: string;
  }>();

  const theme = useAppTheme();
  const { user } = useAuth();
  const maxMonth = useMemo(() => currentMonthKey(), []);

  const categoryId = params.category ?? 'general';
  const cat = getCategory(categoryId);
  const currency = (params.currency ?? 'INR').toUpperCase();
  const mode: AnalyticsMode = params.mode === 'total' ? 'total' : 'share';

  const [selectedMonth, setSelectedMonth] = useState(params.monthKey ?? maxMonth);
  const [rangeMonths, setRangeMonths] = useState<6 | 12>(6);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const data =
        params.isSelf === '1'
          ? await fetchExpenses({ nonGroupOnly: true })
          : params.groupId
            ? await fetchExpenses({ groupId: params.groupId })
            : await fetchExpenses();
      setExpenses(data);

      const ids = new Set<string>();
      for (const exp of data) {
        exp.payers.forEach((p) => ids.add(p.user_id));
        exp.splits.forEach((s) => ids.add(s.user_id));
      }
      setProfiles(await fetchProfilesByIds(Array.from(ids)));
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not load category trend.'));
    } finally {
      setLoading(false);
    }
  }, [params.groupId, params.isSelf]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const trend = useMemo(
    () =>
      computeCategoryTrend(expenses, {
        userId: user?.id ?? '',
        categoryId,
        endMonthKey: maxMonth,
        monthsCount: rangeMonths,
        currency,
        mode,
      }),
    [expenses, user?.id, categoryId, maxMonth, rangeMonths, currency, mode]
  );

  const selectedMonthExpenses = useMemo(() => {
    const uid = user?.id ?? '';
    return expenses.filter(
      (exp) =>
        !exp.deleted_at &&
        !exp.is_settlement &&
        exp.currency.toUpperCase() === currency &&
        exp.category === categoryId &&
        exp.expense_date.slice(0, 7) === selectedMonth &&
        getExpenseSpendAmount(exp, uid, mode) > 0
    );
  }, [selectedMonth, expenses, currency, categoryId, user?.id, mode]);

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <Stack.Screen options={{ title: cat.label }} />
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <ScreenScroll>
      <Stack.Screen options={{ title: cat.label }} />

      {error ? (
        <View style={[styles.errBanner, { backgroundColor: theme.negativeSoft }]}>
          <Text style={{ color: theme.negative, fontSize: 13 }}>{error}</Text>
        </View>
      ) : null}

      {/* Header Pill */}
      <Card style={styles.headerCard}>
        <View style={[styles.iconBox, { backgroundColor: `${cat.color}24` }]}>
          <Ionicons
            name={cat.icon as keyof typeof Ionicons.glyphMap}
            size={24}
            color={cat.color}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800' }}>{cat.label}</Text>
          <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
            {params.groupName ? `${params.groupName} • ` : 'Overall • '}
            {mode === 'total' ? 'Group total' : 'Your share'} • {currency}
          </Text>
        </View>
      </Card>

      {/* Summary Stats */}
      <View style={styles.kpiRow}>
        <Card style={styles.kpiTile}>
          <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>{rangeMonths}M TOTAL</Text>
          <Text style={[styles.kpiVal, { color: theme.text }]}>
            {formatMinor(trend.totalMinor, currency)}
          </Text>
        </Card>
        <Card style={styles.kpiTile}>
          <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>MONTHLY AVG</Text>
          <Text style={[styles.kpiVal, { color: theme.text }]}>
            {formatMinor(trend.avgMinor, currency)}
          </Text>
        </Card>
      </View>

      {trend.highestPoint ? (
        <View style={[styles.peakBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>Highest month</Text>
          <Text style={{ color: cat.color, fontSize: 13, fontWeight: '800' }}>
            {trend.highestPoint.fullLabel} • {formatMinor(trend.highestPoint.totalMinor, currency)}
          </Text>
        </View>
      ) : null}

      {/* Monthly Bar Chart */}
      <Card style={{ marginBottom: 16 }}>
        <View style={styles.cardHeader}>
          <Text style={[styles.kpiLabel, { color: theme.textMuted, marginBottom: 0 }]}>
            OVER MONTHS
          </Text>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {([6, 12] as const).map((n) => {
              const active = rangeMonths === n;
              return (
                <Pressable
                  key={n}
                  onPress={() => setRangeMonths(n)}
                  style={[
                    styles.rangeBtn,
                    { backgroundColor: active ? `${cat.color}24` : 'transparent' },
                  ]}>
                  <Text
                    style={{
                      color: active ? cat.color : theme.textMuted,
                      fontSize: 11,
                      fontWeight: '700',
                    }}>
                    {n}M
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <MonthlyBarChart
          points={trend.points}
          currency={currency}
          selectedMonthKey={selectedMonth}
          accentColor={cat.color}
          onSelectMonth={setSelectedMonth}
        />
      </Card>

      {/* Expenses for Selected Month */}
      <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
        {formatMonthLabel(selectedMonth, 'full').toUpperCase()} ({selectedMonthExpenses.length})
      </Text>

      {selectedMonthExpenses.length === 0 ? (
        <EmptyState
          icon="receipt-outline"
          title="No expenses in this month"
          subtitle="Tap another bar in the chart above to view that month's expenses."
        />
      ) : (
        <View style={{ gap: 10 }}>
          {selectedMonthExpenses.map((exp) => (
            <ExpenseRow
              key={exp.id}
              expense={exp}
              currentUserId={user?.id ?? ''}
              profiles={profiles}
              onPress={() => router.push({ pathname: '/expense/[id]', params: { id: exp.id } })}
            />
          ))}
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
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  kpiTile: {
    flex: 1,
    paddingVertical: 14,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  kpiVal: {
    fontSize: 19,
    fontWeight: '800',
  },
  peakBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  rangeBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  errBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
});
