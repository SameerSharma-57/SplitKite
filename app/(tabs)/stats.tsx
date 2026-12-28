import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import {
  CategoryPieChart,
  CurrencyPills,
  GroupBreakdownList,
  MiniKpiStrip,
  MonthSwitcher,
  MonthlyBarChart,
  TopExpensesList,
} from '@/components/AnalyticsCharts';
import { Card, EmptyState, ErrorState, LoadingState, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchExpenses, fetchGroups } from '@/lib/api';
import {
  computeGroupBreakdown,
  computeMonthlySummary,
  computeMonthlyTrend,
  computeTopExpenses,
  currentMonthKey,
  getAvailableCurrencies,
  shiftMonthKey,
} from '@/lib/analytics';
import { formatMinor } from '@/lib/currency';
import { getFriendlyErrorMessage, isNetworkError } from '@/lib/errors';
import type { Expense, Group } from '@/lib/types';

export default function StatsScreen() {
  const theme = useAppTheme();
  const { user, profile } = useAuth();
  const maxMonth = useMemo(() => currentMonthKey(), []);

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorIsNetwork, setErrorIsNetwork] = useState(false);
  const [monthKey, setMonthKey] = useState(maxMonth);
  const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null);
  const [rangeMonths, setRangeMonths] = useState<6 | 12>(6);

  const load = useCallback(async () => {
    try {
      setError(null);
      setErrorIsNetwork(false);
      const [e, g] = await Promise.all([fetchExpenses(), fetchGroups()]);
      setExpenses(e);
      setGroups(g);
      setHasLoaded(true);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to load analytics.'));
      setErrorIsNetwork(isNetworkError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const userId = user?.id ?? '';

  const currencies = useMemo(
    () => getAvailableCurrencies(expenses, userId, 'share', profile?.default_currency ?? 'INR'),
    [expenses, userId, profile?.default_currency]
  );

  const currency =
    selectedCurrency && currencies.includes(selectedCurrency)
      ? selectedCurrency
      : currencies[0] ?? 'INR';

  const summary = useMemo(
    () => computeMonthlySummary(expenses, { userId, monthKey, currency, mode: 'share' }),
    [expenses, userId, monthKey, currency]
  );

  const trend = useMemo(
    () =>
      computeMonthlyTrend(expenses, {
        userId,
        endMonthKey: maxMonth,
        monthsCount: rangeMonths,
        currency,
        mode: 'share',
      }),
    [expenses, userId, maxMonth, rangeMonths, currency]
  );

  const groupBreakdown = useMemo(
    () => computeGroupBreakdown(expenses, groups, { userId, monthKey, currency, mode: 'share' }),
    [expenses, groups, userId, monthKey, currency]
  );

  const topExpenses = useMemo(
    () =>
      computeTopExpenses(expenses, {
        userId,
        monthKey,
        currency,
        mode: 'share',
        limit: 3,
      }),
    [expenses, userId, monthKey, currency]
  );

  function openCategory(categoryId: string) {
    router.push({
      pathname: '/analytics/category',
      params: {
        category: categoryId,
        currency,
        monthKey,
        mode: 'share',
      },
    });
  }

  if (loading && !hasLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <LoadingState message="Loading analytics..." />
      </View>
    );
  }

  if (error && !hasLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <ErrorState
          message={error}
          isNetwork={errorIsNetwork}
          onRetry={() => {
            setLoading(true);
            load();
          }}
        />
      </View>
    );
  }

  return (
    <ScreenScroll
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
          tintColor={theme.primary}
        />
      }>
      {error ? (
        <View style={[styles.errBanner, { backgroundColor: theme.negativeSoft }]}>
          <Text style={{ color: theme.negative, fontSize: 13 }}>{error}</Text>
        </View>
      ) : null}

      <MonthSwitcher
        monthKey={monthKey}
        maxMonthKey={maxMonth}
        onPrev={() => setMonthKey((m) => shiftMonthKey(m, -1))}
        onNext={() => setMonthKey((m) => (m < maxMonth ? shiftMonthKey(m, 1) : m))}
      />

      <CurrencyPills
        currencies={currencies}
        selected={currency}
        onSelect={setSelectedCurrency}
      />

      {/* Hero KPI Card + 3 Mini KPIs */}
      <Card style={{ marginBottom: 14 }}>
        <Text style={[styles.label, { color: theme.textMuted }]}>YOUR SHARE THIS MONTH</Text>
        <Text style={[styles.bigTotal, { color: theme.text }]}>
          {formatMinor(summary.totalMinor, currency)}
        </Text>
        <MiniKpiStrip
          changePct={summary.changePct}
          dailyAvgMinor={summary.dailyAvgMinor}
          expenseCount={summary.expenseCount}
          currency={currency}
        />
      </Card>

      {/* Monthly Trend with Dashed Average Line */}
      <Card style={{ marginBottom: 14 }}>
        <View style={styles.cardHeader}>
          <Text style={[styles.label, { color: theme.textMuted, marginBottom: 0 }]}>
            SPENDING TREND
          </Text>
          <View style={styles.rangeSwitch}>
            {([6, 12] as const).map((n) => {
              const active = rangeMonths === n;
              return (
                <Pressable
                  key={n}
                  onPress={() => setRangeMonths(n)}
                  style={[
                    styles.rangeBtn,
                    { backgroundColor: active ? theme.primarySoft : 'transparent' },
                  ]}>
                  <Text
                    style={{
                      color: active ? theme.primary : theme.textMuted,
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
          points={trend}
          currency={currency}
          selectedMonthKey={monthKey}
          onSelectMonth={setMonthKey}
        />
      </Card>

      {/* Category Pie Chart */}
      <Card style={{ marginBottom: 14 }}>
        <View style={styles.cardHeader}>
          <Text style={[styles.label, { color: theme.textMuted, marginBottom: 0 }]}>
            BY CATEGORY
          </Text>
          <Text style={{ color: theme.textMuted, fontSize: 11 }}>Tap slice for trend</Text>
        </View>

        {summary.categories.length === 0 ? (
          <EmptyState
            icon="bar-chart-outline"
            title="No spending in this month"
            subtitle="Try picking another month on the trend chart above, or add a new expense."
          />
        ) : (
          <CategoryPieChart
            categories={summary.categories}
            totalMinor={summary.totalMinor}
            currency={currency}
            resetKey={`${monthKey}|${currency}`}
            onSelectCategory={openCategory}
          />
        )}
      </Card>

      {/* Spend by Group */}
      {groupBreakdown.length > 0 ? (
        <Card style={{ marginBottom: 14 }}>
          <View style={styles.cardHeader}>
            <Text style={[styles.label, { color: theme.textMuted, marginBottom: 0 }]}>
              BY GROUP
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 11 }}>Tap to open</Text>
          </View>
          <GroupBreakdownList
            items={groupBreakdown}
            currency={currency}
            onSelectGroup={(item) => {
              if (item.groupId) {
                router.push({ pathname: '/group/analytics', params: { id: item.groupId } });
              }
            }}
          />
        </Card>
      ) : null}

      {/* Top 3 Biggest Expenses */}
      {topExpenses.length > 0 ? (
        <Card>
          <Text style={[styles.label, { color: theme.textMuted, marginBottom: 10 }]}>
            TOP EXPENSES
          </Text>
          <TopExpensesList
            items={topExpenses}
            currency={currency}
            onSelectExpense={(expenseId) =>
              router.push({ pathname: '/expense/[id]', params: { id: expenseId } })
            }
          />
        </Card>
      ) : null}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  bigTotal: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  rangeSwitch: {
    flexDirection: 'row',
    gap: 4,
  },
  rangeBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  errBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
});
