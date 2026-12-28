import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  CategoryPieChart,
  CurrencyPills,
  MemberContributionList,
  MiniKpiStrip,
  MonthSwitcher,
  MonthlyBarChart,
  TopExpensesList,
} from '@/components/AnalyticsCharts';
import { Card, EmptyState } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import {
  computeMemberContributions,
  computeMonthlySummary,
  computeMonthlyTrend,
  computeTopExpenses,
  currentMonthKey,
  getAvailableCurrencies,
  shiftMonthKey,
  type AnalyticsMode,
  type AnalyticsTimeframe,
} from '@/lib/analytics';
import { formatMinor } from '@/lib/currency';
import type { Expense, Group, Profile } from '@/lib/types';

export function GroupAnalyticsView({
  group,
  expenses,
  profilesMap,
  userId,
}: {
  group: Group | null;
  expenses: Expense[];
  profilesMap: Record<string, Profile>;
  userId: string;
}) {
  const theme = useAppTheme();
  const maxMonth = useMemo(() => currentMonthKey(), []);
  const isSelf = Boolean(group?.is_self);

  const [mode, setMode] = useState<AnalyticsMode>(isSelf ? 'share' : 'total');
  const effectiveMode: AnalyticsMode = isSelf ? 'share' : mode;
  const [timeframe, setTimeframe] = useState<AnalyticsTimeframe>('month');
  const [monthKey, setMonthKey] = useState(maxMonth);
  const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null);
  const [rangeMonths, setRangeMonths] = useState<6 | 12>(6);

  const currencies = useMemo(
    () =>
      getAvailableCurrencies(
        expenses,
        userId,
        effectiveMode,
        group?.default_currency ?? 'INR'
      ),
    [expenses, userId, effectiveMode, group?.default_currency]
  );

  const currency =
    selectedCurrency && currencies.includes(selectedCurrency)
      ? selectedCurrency
      : currencies[0] ?? group?.default_currency ?? 'INR';

  const summary = useMemo(
    () =>
      computeMonthlySummary(expenses, {
        userId,
        monthKey,
        currency,
        mode: effectiveMode,
        timeframe,
      }),
    [expenses, userId, monthKey, currency, effectiveMode, timeframe]
  );

  const trend = useMemo(
    () =>
      computeMonthlyTrend(expenses, {
        userId,
        endMonthKey: maxMonth,
        monthsCount: rangeMonths,
        currency,
        mode: effectiveMode,
      }),
    [expenses, userId, maxMonth, rangeMonths, currency, effectiveMode]
  );

  const memberContribs = useMemo(
    () => computeMemberContributions(expenses, { monthKey, currency, timeframe }),
    [expenses, monthKey, currency, timeframe]
  );

  const topExpenses = useMemo(
    () =>
      computeTopExpenses(expenses, {
        userId,
        monthKey,
        currency,
        mode: effectiveMode,
        timeframe,
        limit: 3,
      }),
    [expenses, userId, monthKey, currency, effectiveMode, timeframe]
  );

  function openCategory(categoryId: string) {
    if (!group) return;
    router.push({
      pathname: '/analytics/category',
      params: {
        category: categoryId,
        currency,
        monthKey,
        mode: effectiveMode,
        groupId: group.id,
        groupName: group.is_self ? 'Self (1:1)' : group.name,
        isSelf: group.is_self ? '1' : '0',
      },
    });
  }

  return (
    <View>
      {/* Total vs My share toggle (short mobile-friendly labels) */}
      {group && !group.is_self ? (
        <View
          style={[
            styles.modeBar,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}>
          {(
            [
              { id: 'total', label: 'Group total' },
              { id: 'share', label: 'My share' },
            ] as const
          ).map((opt) => {
            const active = effectiveMode === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => setMode(opt.id)}
                style={[
                  styles.modeBtn,
                  { backgroundColor: active ? theme.primary : 'transparent' },
                ]}>
                <Text
                  style={{
                    color: active ? theme.primaryText : theme.textMuted,
                    fontSize: 13,
                    fontWeight: '700',
                  }}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* Month switcher with compact All time toggle pill */}
      <View style={styles.periodRow}>
        <View style={{ flex: 1 }}>
          {timeframe === 'month' ? (
            <MonthSwitcher
              monthKey={monthKey}
              maxMonthKey={maxMonth}
              onPrev={() => setMonthKey((m) => shiftMonthKey(m, -1))}
              onNext={() => setMonthKey((m) => (m < maxMonth ? shiftMonthKey(m, 1) : m))}
            />
          ) : (
            <View style={styles.allTimeLabelWrap}>
              <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>
                All time
              </Text>
            </View>
          )}
        </View>

        <Pressable
          onPress={() => setTimeframe((t) => (t === 'all' ? 'month' : 'all'))}
          style={({ pressed }) => [
            styles.allTimeToggle,
            {
              backgroundColor: timeframe === 'all' ? theme.primarySoft : theme.surface,
              borderColor: timeframe === 'all' ? theme.primary : theme.border,
              opacity: pressed ? 0.78 : 1,
            },
          ]}>
          <Text
            style={{
              color: timeframe === 'all' ? theme.primary : theme.textMuted,
              fontSize: 12,
              fontWeight: '700',
            }}>
            {timeframe === 'all' ? 'Monthly' : 'All time'}
          </Text>
        </Pressable>
      </View>

      <CurrencyPills
        currencies={currencies}
        selected={currency}
        onSelect={setSelectedCurrency}
      />

      {/* Hero KPI Summary */}
      <Card style={{ marginBottom: 14 }}>
        <Text style={[styles.label, { color: theme.textMuted }]}>
          {timeframe === 'all'
            ? effectiveMode === 'total'
              ? 'TOTAL GROUP SPEND (ALL TIME)'
              : 'YOUR SHARE (ALL TIME)'
            : effectiveMode === 'total'
              ? 'GROUP TOTAL THIS MONTH'
              : 'YOUR SHARE THIS MONTH'}
        </Text>
        <Text style={[styles.bigTotal, { color: theme.text }]}>
          {formatMinor(summary.totalMinor, currency)}
        </Text>
        <MiniKpiStrip
          changePct={summary.changePct}
          dailyAvgMinor={summary.dailyAvgMinor}
          expenseCount={summary.expenseCount}
          currency={currency}
          showChange={timeframe === 'month'}
        />
      </Card>

      {/* Trend */}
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
          selectedMonthKey={timeframe === 'month' ? monthKey : undefined}
          onSelectMonth={(mk) => {
            setTimeframe('month');
            setMonthKey(mk);
          }}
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
            title={timeframe === 'all' ? 'No expenses yet' : 'No spending in this month'}
            subtitle={
              timeframe === 'all'
                ? 'Add expenses in this group to see category analytics.'
                : 'Switch to All time above or pick another month on the trend chart.'
            }
          />
        ) : (
          <CategoryPieChart
            categories={summary.categories}
            totalMinor={summary.totalMinor}
            currency={currency}
            resetKey={`${timeframe}|${monthKey}|${currency}|${effectiveMode}`}
            onSelectCategory={openCategory}
          />
        )}
      </Card>

      {/* Top 3 Expenses */}
      {topExpenses.length > 0 ? (
        <Card style={{ marginBottom: 14 }}>
          <Text style={[styles.label, { color: theme.textMuted, marginBottom: 10 }]}>
            {timeframe === 'all' ? 'BIGGEST EXPENSES (ALL TIME)' : 'TOP EXPENSES'}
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

      {/* Member Paid vs Share */}
      {group && !group.is_self && memberContribs.length > 0 ? (
        <Card>
          <Text style={[styles.label, { color: theme.textMuted, marginBottom: 12 }]}>
            {timeframe === 'all' ? 'PAID VS. SHARE (ALL TIME)' : 'PAID VS. SHARE THIS MONTH'}
          </Text>
          <MemberContributionList
            items={memberContribs}
            currency={currency}
            currentUserId={userId}
            profiles={profilesMap}
          />
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  modeBar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 12,
    padding: 4,
    marginBottom: 12,
    gap: 4,
  },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  allTimeLabelWrap: {
    height: 38,
    justifyContent: 'center',
    marginBottom: 12,
    paddingLeft: 4,
  },
  allTimeToggle: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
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
});
