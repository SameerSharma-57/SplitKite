import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActivityEntryList } from '@/components/ActivityEntryList';
import { ExpenseRow } from '@/components/ExpenseRow';
import { GroupAnalyticsView } from '@/components/GroupAnalyticsView';
import {
  type ActiveFilterChip,
  FilterChips,
  FilterMultiChips,
  FilterSection,
  FilterSheetModal,
  SearchFilterBar,
} from '@/components/SearchFilterBar';
import { Card, EmptyState, ErrorState, LoadingState, ScreenScroll } from '@/components/ui';
import { MAX_WEB_WIDTH, useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  ACTION_OPTIONS,
  ACTIVITY_DATE_OPTIONS,
  ACTOR_OPTIONS,
  type ActionFilter,
  type ActivityDateFilter,
  type ActorFilter,
  matchesAction,
  matchesActivityDate,
} from '@/lib/activity';
import {
  fetchActivity,
  fetchExpenses,
  fetchGroup,
  fetchGroupMembers,
  fetchProfilesByIds,
} from '@/lib/api';
import {
  computePairwiseDebts,
  getExpenseUserDelta,
  getUserNetByCurrency,
  simplifyDebts,
} from '@/lib/balances';
import { EXPENSE_CATEGORIES, getCategory } from '@/lib/categories';
import { formatMinor } from '@/lib/currency';
import { getFriendlyErrorMessage, isNetworkError } from '@/lib/errors';
import type { ActivityLogEntry, Expense, Group, GroupMember, Profile } from '@/lib/types';

type GroupTab = 'expenses' | 'analytics' | 'activity';

type TypeFilter = 'all' | 'expenses' | 'settlements';
type InvolvementFilter = 'all' | 'paid_by_me' | 'i_owe' | 'i_am_owed';
type ExpenseDateFilter = 'all' | 'this_month' | 'last_month' | 'last_30_days';
type SortOption = 'newest' | 'oldest' | 'highest' | 'lowest';

const GROUP_TABS: { id: GroupTab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'expenses', label: 'Expenses', icon: 'receipt-outline' },
  { id: 'analytics', label: 'Analytics', icon: 'bar-chart-outline' },
  { id: 'activity', label: 'Activity', icon: 'pulse-outline' },
];

const TYPE_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'expenses', label: 'Expenses only' },
  { value: 'settlements', label: 'Settlements only' },
];

const INVOLVEMENT_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'paid_by_me', label: 'Paid by me' },
  { value: 'i_owe', label: 'I owe' },
  { value: 'i_am_owed', label: "I'm owed" },
];

const DATE_OPTIONS = [
  { value: 'all', label: 'All time' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'last_30_days', label: 'Last 30 days' },
];

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'highest', label: 'Highest amount' },
  { value: 'lowest', label: 'Lowest amount' },
];

function toLocalYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function matchesExpenseDate(expenseDate: string, filter: ExpenseDateFilter): boolean {
  if (filter === 'all') return true;
  const datePart = expenseDate.slice(0, 10);
  const now = new Date();
  if (filter === 'this_month') {
    const start = toLocalYMD(new Date(now.getFullYear(), now.getMonth(), 1));
    return datePart >= start;
  }
  if (filter === 'last_month') {
    const start = toLocalYMD(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    const end = toLocalYMD(new Date(now.getFullYear(), now.getMonth(), 0));
    return datePart >= start && datePart <= end;
  }
  const start = toLocalYMD(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29));
  return datePart >= start;
}

export default function GroupDetailScreen() {
  const { id, tab: initialTabParam } = useLocalSearchParams<{ id: string; tab?: string }>();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const initialTab: GroupTab =
    initialTabParam === 'analytics' || initialTabParam === 'activity'
      ? initialTabParam
      : 'expenses';
  const [activeTab, setActiveTab] = useState<GroupTab>(initialTab);

  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [extraProfiles, setExtraProfiles] = useState<Record<string, Profile>>({});
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [activityItems, setActivityItems] = useState<ActivityLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorIsNetwork, setErrorIsNetwork] = useState(false);

  // Expenses Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterVisible, setFilterVisible] = useState(false);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [involvementFilter, setInvolvementFilter] = useState<InvolvementFilter>('all');
  const [paidByFilter, setPaidByFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string[]>([]);
  const [dateFilter, setDateFilter] = useState<ExpenseDateFilter>('all');
  const [currencyFilter, setCurrencyFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  // Activity Search & Filter state
  const [actSearchQuery, setActSearchQuery] = useState('');
  const [actFilterVisible, setActFilterVisible] = useState(false);
  const [actActionFilter, setActActionFilter] = useState<ActionFilter>('all');
  const [actActorFilter, setActActorFilter] = useState<ActorFilter>('all');
  const [actDateFilter, setActDateFilter] = useState<ActivityDateFilter>('all');

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      setErrorIsNetwork(false);
      const g = await fetchGroup(id);
      setGroup(g);

      if (g.is_self) {
        const [m, e, act] = await Promise.all([
          fetchGroupMembers(id),
          fetchExpenses({ nonGroupOnly: true }),
          fetchActivity({ nonGroupOnly: true, limit: 60 }),
        ]);
        setMembers(m);
        setExpenses(e);
        setActivityItems(act);

        const ids = new Set<string>();
        for (const exp of e) {
          exp.payers.forEach((p) => ids.add(p.user_id));
          exp.splits.forEach((s) => ids.add(s.user_id));
        }
        const profileMap = await fetchProfilesByIds(Array.from(ids));
        setExtraProfiles(profileMap);
      } else {
        const [m, e, act] = await Promise.all([
          fetchGroupMembers(id),
          fetchExpenses({ groupId: id }),
          fetchActivity({ groupId: id, limit: 60 }),
        ]);
        setMembers(m);
        setExpenses(e);
        setActivityItems(act);
        setExtraProfiles({});
      }
      setHasLoaded(true);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not load group.'));
      setErrorIsNetwork(isNetworkError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const profilesMap = useMemo(() => {
    const map: Record<string, Profile> = { ...extraProfiles };
    for (const m of members) {
      if (m.profile) map[m.user_id] = m.profile;
    }
    return map;
  }, [members, extraProfiles]);

  const myBalances = useMemo(
    () => (user ? getUserNetByCurrency(expenses, user.id) : []),
    [expenses, user]
  );

  const debts = useMemo(() => {
    if (!group) return [];
    return group.simplify_debts ? simplifyDebts(expenses) : computePairwiseDebts(expenses);
  }, [group, expenses]);

  const nameOf = useCallback(
    (userId: string) => {
      if (userId === user?.id) return 'You';
      return profilesMap[userId]?.display_name ?? 'Member';
    },
    [profilesMap, user?.id]
  );

  // ---- Expenses filter logic ----
  const availableCurrencies = useMemo(() => {
    const set = new Set<string>();
    for (const exp of expenses) set.add(exp.currency.toUpperCase());
    return Array.from(set).sort();
  }, [expenses]);

  const paidByOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const exp of expenses) {
      for (const p of exp.payers) {
        if (p.paid_minor > 0) ids.add(p.user_id);
      }
    }
    for (const m of members) ids.add(m.user_id);
    const list = Array.from(ids).map((uid) => ({
      value: uid,
      label: uid === user?.id ? 'You' : profilesMap[uid]?.display_name ?? 'Member',
    }));
    list.sort((a, b) => {
      if (a.value === user?.id) return -1;
      if (b.value === user?.id) return 1;
      return a.label.localeCompare(b.label);
    });
    return [{ value: 'all', label: 'Anyone' }, ...list];
  }, [expenses, members, profilesMap, user?.id]);

  const resetFilters = useCallback(() => {
    setTypeFilter('all');
    setInvolvementFilter('all');
    setPaidByFilter('all');
    setCategoryFilter([]);
    setDateFilter('all');
    setCurrencyFilter('all');
    setSortBy('newest');
  }, []);

  const clearAllSearchAndFilters = useCallback(() => {
    setSearchQuery('');
    resetFilters();
  }, [resetFilters]);

  const toggleCategory = useCallback((catId: string) => {
    setCategoryFilter((prev) =>
      prev.includes(catId) ? prev.filter((cid) => cid !== catId) : [...prev, catId]
    );
  }, []);

  const activeChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];
    if (typeFilter !== 'all') {
      const label = TYPE_OPTIONS.find((o) => o.value === typeFilter)?.label ?? typeFilter;
      chips.push({ id: 'type', label, onRemove: () => setTypeFilter('all') });
    }
    if (involvementFilter !== 'all') {
      const label =
        INVOLVEMENT_OPTIONS.find((o) => o.value === involvementFilter)?.label ?? involvementFilter;
      chips.push({ id: 'involvement', label, onRemove: () => setInvolvementFilter('all') });
    }
    if (paidByFilter !== 'all') {
      chips.push({
        id: 'paidBy',
        label: `Paid by ${nameOf(paidByFilter)}`,
        onRemove: () => setPaidByFilter('all'),
      });
    }
    for (const catId of categoryFilter) {
      chips.push({
        id: `cat-${catId}`,
        label: getCategory(catId).label,
        onRemove: () => setCategoryFilter((prev) => prev.filter((cid) => cid !== catId)),
      });
    }
    if (dateFilter !== 'all') {
      const label = DATE_OPTIONS.find((o) => o.value === dateFilter)?.label ?? dateFilter;
      chips.push({ id: 'date', label, onRemove: () => setDateFilter('all') });
    }
    if (currencyFilter !== 'all') {
      chips.push({
        id: 'currency',
        label: currencyFilter,
        onRemove: () => setCurrencyFilter('all'),
      });
    }
    if (sortBy !== 'newest') {
      const label = SORT_OPTIONS.find((o) => o.value === sortBy)?.label ?? sortBy;
      chips.push({ id: 'sort', label, onRemove: () => setSortBy('newest') });
    }
    return chips;
  }, [
    typeFilter,
    involvementFilter,
    paidByFilter,
    categoryFilter,
    dateFilter,
    currencyFilter,
    sortBy,
    nameOf,
  ]);

  const hasActiveFilter = searchQuery.trim().length > 0 || activeChips.length > 0;

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = expenses.filter((exp) => {
      if (typeFilter === 'expenses' && exp.is_settlement) return false;
      if (typeFilter === 'settlements' && !exp.is_settlement) return false;

      if (involvementFilter !== 'all' && user) {
        if (
          involvementFilter === 'paid_by_me' &&
          !exp.payers.some((p) => p.user_id === user.id && p.paid_minor > 0)
        ) {
          return false;
        }
        if (involvementFilter === 'i_owe' && getExpenseUserDelta(exp, user.id) >= 0) {
          return false;
        }
        if (involvementFilter === 'i_am_owed' && getExpenseUserDelta(exp, user.id) <= 0) {
          return false;
        }
      }

      if (paidByFilter !== 'all') {
        if (!exp.payers.some((p) => p.user_id === paidByFilter && p.paid_minor > 0)) {
          return false;
        }
      }

      if (categoryFilter.length > 0) {
        if (exp.is_settlement || !categoryFilter.includes(exp.category)) {
          return false;
        }
      }

      if (!matchesExpenseDate(exp.expense_date, dateFilter)) return false;

      if (currencyFilter !== 'all' && exp.currency.toUpperCase() !== currencyFilter) {
        return false;
      }

      if (q.length > 0) {
        const descMatch = exp.description.toLowerCase().includes(q);
        const notesMatch = (exp.notes ?? '').toLowerCase().includes(q);
        const participantMatch =
          exp.payers.some((p) => nameOf(p.user_id).toLowerCase().includes(q)) ||
          exp.splits.some((s) => nameOf(s.user_id).toLowerCase().includes(q));
        if (!descMatch && !notesMatch && !participantMatch) return false;
      }

      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'oldest') {
        return (
          a.expense_date.localeCompare(b.expense_date) ||
          a.created_at.localeCompare(b.created_at)
        );
      }
      if (sortBy === 'highest') {
        return b.amount_minor - a.amount_minor;
      }
      if (sortBy === 'lowest') {
        return a.amount_minor - b.amount_minor;
      }
      return (
        b.expense_date.localeCompare(a.expense_date) ||
        b.created_at.localeCompare(a.created_at)
      );
    });
    return sorted;
  }, [
    expenses,
    searchQuery,
    typeFilter,
    involvementFilter,
    paidByFilter,
    categoryFilter,
    dateFilter,
    currencyFilter,
    sortBy,
    user,
    nameOf,
  ]);

  // ---- Activity filter logic ----
  const resetActFilters = useCallback(() => {
    setActActionFilter('all');
    setActActorFilter('all');
    setActDateFilter('all');
  }, []);

  const clearAllActSearchAndFilters = useCallback(() => {
    setActSearchQuery('');
    resetActFilters();
  }, [resetActFilters]);

  const actActiveChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];
    if (actActionFilter !== 'all') {
      const label =
        ACTION_OPTIONS.find((o) => o.value === actActionFilter)?.label ?? actActionFilter;
      chips.push({ id: 'action', label, onRemove: () => setActActionFilter('all') });
    }
    if (actActorFilter !== 'all') {
      const label =
        ACTOR_OPTIONS.find((o) => o.value === actActorFilter)?.label ?? actActorFilter;
      chips.push({ id: 'actor', label, onRemove: () => setActActorFilter('all') });
    }
    if (actDateFilter !== 'all') {
      const label =
        ACTIVITY_DATE_OPTIONS.find((o) => o.value === actDateFilter)?.label ?? actDateFilter;
      chips.push({ id: 'date', label, onRemove: () => setActDateFilter('all') });
    }
    return chips;
  }, [actActionFilter, actActorFilter, actDateFilter]);

  const filteredActivity = useMemo(() => {
    const q = actSearchQuery.trim().toLowerCase();
    return activityItems.filter((item) => {
      if (!matchesAction(item.action, actActionFilter)) return false;
      if (actActorFilter === 'me' && item.actor_id !== user?.id) return false;
      if (actActorFilter === 'others' && item.actor_id === user?.id) return false;
      if (!matchesActivityDate(item.created_at, actDateFilter)) return false;

      if (q.length > 0) {
        const actorName =
          item.actor_id === user?.id
            ? 'you'
            : (item.actor?.display_name ?? 'someone').toLowerCase();
        if (!item.summary.toLowerCase().includes(q) && !actorName.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [activityItems, actSearchQuery, actActionFilter, actActorFilter, actDateFilter, user?.id]);

  function openAddExpense() {
    if (group?.is_self) {
      router.push({ pathname: '/expense/new', params: { mode: 'self' } });
    } else if (group?.id) {
      router.push({ pathname: '/expense/new', params: { groupId: group.id } });
    }
  }

  if (loading && !hasLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Stack.Screen options={{ title: 'Group' }} />
        <LoadingState message="Loading group..." />
      </View>
    );
  }

  if (error && !hasLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Stack.Screen options={{ title: 'Group' }} />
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
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Stack.Screen
        options={{
          title: group?.name ?? 'Group',
          headerRight: () =>
            group && !group.is_self ? (
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/group/settings', params: { id: group.id } })
                }
                hitSlop={10}
                style={{ paddingRight: 4 }}>
                <Ionicons name="settings-outline" size={22} color={theme.text} />
              </Pressable>
            ) : null,
        }}
      />

      {/* Sticky Top Tab Bar */}
      <View
        style={[
          styles.tabBarOuter,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
        ]}>
        <View style={styles.tabBarInner}>
          {GROUP_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => setActiveTab(t.id)}
                style={styles.tabItem}>
                <View style={styles.tabLabelRow}>
                  <Ionicons
                    name={t.icon}
                    size={15}
                    color={active ? theme.primary : theme.textMuted}
                  />
                  <Text
                    style={[
                      styles.tabLabel,
                      {
                        color: active ? theme.primary : theme.textMuted,
                        fontWeight: active ? '800' : '600',
                      },
                    ]}>
                    {t.label}
                  </Text>
                </View>
                <View
                  style={[
                    styles.tabIndicator,
                    { backgroundColor: active ? theme.primary : 'transparent' },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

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
        }
        contentContainerStyle={{
          paddingBottom: activeTab === 'expenses' ? Math.max(96, insets.bottom + 88) : Math.max(32, insets.bottom + 20),
        }}>
        {error ? (
          <View style={[styles.errBanner, { backgroundColor: theme.negativeSoft }]}>
            <Text style={{ color: theme.negative, fontSize: 13 }}>{error}</Text>
          </View>
        ) : null}

        {activeTab === 'expenses' ? (
          <>
            {/* Group Summary */}
            <Card style={{ marginBottom: 14 }}>
              <Text style={[styles.label, { color: theme.textMuted }]}>
                {group?.is_self ? 'Your 1:1 balance' : 'Your balance in this group'}
              </Text>
              {myBalances.length === 0 ? (
                <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700', marginTop: 4 }}>
                  All settled up
                </Text>
              ) : (
                <View style={{ gap: 4, marginTop: 4 }}>
                  {myBalances.map((b) => {
                    const pos = b.amount_minor > 0;
                    return (
                      <Text
                        key={b.currency}
                        style={{
                          color: pos ? theme.positive : theme.negative,
                          fontSize: 20,
                          fontWeight: '800',
                        }}>
                        {pos ? 'You are owed ' : 'You owe '}
                        {formatMinor(Math.abs(b.amount_minor), b.currency)}
                      </Text>
                    );
                  })}
                </View>
              )}
            </Card>

            {/* Individual Balances & Per-Person Settle Pills */}
            {debts.length > 0 ? (
              <Card style={{ marginBottom: 18 }}>
                <Text style={[styles.label, { color: theme.textMuted, marginBottom: 10 }]}>
                  {group?.is_self ? '1:1 BALANCES' : 'BALANCES'}
                </Text>
                <View style={{ gap: 8 }}>
                  {debts.map((edge) => (
                    <View
                      key={`${edge.from}-${edge.to}-${edge.currency}`}
                      style={[styles.debtRow, { backgroundColor: theme.surfaceAlt }]}>
                      <Text style={{ flex: 1, color: theme.text, fontSize: 13 }}>
                        <Text style={{ fontWeight: '700' }}>{nameOf(edge.from)}</Text> owes{' '}
                        <Text style={{ fontWeight: '700' }}>{nameOf(edge.to)}</Text>{' '}
                        <Text style={{ fontWeight: '800', color: theme.primary }}>
                          {formatMinor(edge.amount_minor, edge.currency)}
                        </Text>
                      </Text>
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: '/settle',
                            params: {
                              ...(group?.is_self ? {} : { groupId: group?.id }),
                              groupName: group?.is_self ? 'Self (1:1)' : group?.name ?? '',
                              payerId: edge.from,
                              payerName: nameOf(edge.from),
                              payeeId: edge.to,
                              payeeName: nameOf(edge.to),
                              amountMinor: String(edge.amount_minor),
                              currency: edge.currency,
                            },
                          })
                        }
                        style={[styles.settlePill, { backgroundColor: theme.primarySoft }]}>
                        <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '700' }}>
                          Settle
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              </Card>
            ) : null}

            {group?.is_self ? (
              <View
                style={[
                  styles.privateHint,
                  { borderColor: theme.border, backgroundColor: theme.surface },
                ]}>
                <Ionicons name="lock-closed-outline" size={16} color={theme.primary} />
                <Text style={{ flex: 1, color: theme.textMuted, fontSize: 12 }}>
                  Private group for your 1:1 expenses with friends.
                </Text>
              </View>
            ) : null}

            {/* Expenses */}
            <Text style={[styles.label, { color: theme.textMuted, marginBottom: 10 }]}>
              {hasActiveFilter
                ? `EXPENSES (${filteredExpenses.length} OF ${expenses.length})`
                : `EXPENSES (${expenses.length})`}
            </Text>

            {expenses.length > 0 ? (
              <SearchFilterBar
                query={searchQuery}
                onQueryChange={setSearchQuery}
                placeholder="Search description, notes, or person..."
                activeCount={activeChips.length}
                onOpenFilter={() => setFilterVisible(true)}
                activeChips={activeChips}
                onClearAll={clearAllSearchAndFilters}
              />
            ) : null}

            {expenses.length === 0 ? (
              <EmptyState
                icon="receipt-outline"
                title="No expenses yet"
                subtitle={
                  group?.is_self
                    ? 'Tap + Add expense below to log a 1:1 expense with a friend.'
                    : 'Tap + Add expense below to start tracking shared bills in this group.'
                }
              />
            ) : filteredExpenses.length === 0 ? (
              <EmptyState
                icon="search-outline"
                title="No matching expenses"
                subtitle="Try adjusting your search or clearing some filters."
                actionTitle="Clear filters"
                onAction={clearAllSearchAndFilters}
              />
            ) : (
              <View style={{ gap: 10 }}>
                {filteredExpenses.map((exp) => (
                  <ExpenseRow
                    key={exp.id}
                    expense={exp}
                    currentUserId={user?.id ?? ''}
                    profiles={profilesMap}
                    onPress={() => router.push({ pathname: '/expense/[id]', params: { id: exp.id } })}
                  />
                ))}
              </View>
            )}
          </>
        ) : null}

        {activeTab === 'analytics' ? (
          <GroupAnalyticsView
            group={group}
            expenses={expenses}
            profilesMap={profilesMap}
            userId={user?.id ?? ''}
          />
        ) : null}

        {activeTab === 'activity' ? (
          <>
            {activityItems.length > 0 ? (
              <SearchFilterBar
                query={actSearchQuery}
                onQueryChange={setActSearchQuery}
                placeholder="Search summary or person..."
                activeCount={actActiveChips.length}
                onOpenFilter={() => setActFilterVisible(true)}
                activeChips={actActiveChips}
                onClearAll={clearAllActSearchAndFilters}
              />
            ) : null}

            {activityItems.length === 0 ? (
              <EmptyState
                icon="pulse-outline"
                title="No activity yet"
                subtitle={
                  group?.is_self
                    ? 'Your 1:1 expense and settlement updates will appear here.'
                    : 'Expenses, settlements, and member updates for this group will appear here.'
                }
              />
            ) : filteredActivity.length === 0 ? (
              <EmptyState
                icon="search-outline"
                title="No matching activity"
                subtitle="Try adjusting your search or clearing some filters."
                actionTitle="Clear filters"
                onAction={clearAllActSearchAndFilters}
              />
            ) : (
              <ActivityEntryList
                items={filteredActivity}
                currentUserId={user?.id}
                showGroupName={false}
              />
            )}
          </>
        ) : null}
      </ScreenScroll>

      {/* Expenses Filter Sheet */}
      <FilterSheetModal
        visible={filterVisible}
        title="Filter expenses"
        onClose={() => setFilterVisible(false)}
        onReset={resetFilters}>
        <FilterSection title="Type">
          <FilterChips
            options={TYPE_OPTIONS}
            selectedValue={typeFilter}
            onSelect={(v) => {
              const next = v as TypeFilter;
              setTypeFilter(next);
              if (next === 'settlements') setCategoryFilter([]);
            }}
          />
        </FilterSection>

        <FilterSection title="Involvement">
          <FilterChips
            options={INVOLVEMENT_OPTIONS}
            selectedValue={involvementFilter}
            onSelect={(v) => setInvolvementFilter(v as InvolvementFilter)}
          />
        </FilterSection>

        {paidByOptions.length > 2 ? (
          <FilterSection title="Paid by">
            <FilterChips
              options={paidByOptions}
              selectedValue={paidByFilter}
              onSelect={setPaidByFilter}
            />
          </FilterSection>
        ) : null}

        {typeFilter !== 'settlements' ? (
          <FilterSection title="Category">
            <FilterMultiChips
              options={EXPENSE_CATEGORIES.map((c) => ({
                value: c.id,
                label: c.label,
                dotColor: c.color,
              }))}
              selectedValues={categoryFilter}
              onToggle={toggleCategory}
            />
          </FilterSection>
        ) : null}

        <FilterSection title="Date range">
          <FilterChips
            options={DATE_OPTIONS}
            selectedValue={dateFilter}
            onSelect={(v) => setDateFilter(v as ExpenseDateFilter)}
          />
        </FilterSection>

        {availableCurrencies.length > 1 ? (
          <FilterSection title="Currency">
            <FilterChips
              options={[
                { value: 'all', label: 'All' },
                ...availableCurrencies.map((c) => ({ value: c, label: c })),
              ]}
              selectedValue={currencyFilter}
              onSelect={setCurrencyFilter}
            />
          </FilterSection>
        ) : null}

        <FilterSection title="Sort by">
          <FilterChips
            options={SORT_OPTIONS}
            selectedValue={sortBy}
            onSelect={(v) => setSortBy(v as SortOption)}
          />
        </FilterSection>
      </FilterSheetModal>

      {/* Activity Filter Sheet */}
      <FilterSheetModal
        visible={actFilterVisible}
        title="Filter activity"
        onClose={() => setActFilterVisible(false)}
        onReset={resetActFilters}>
        <FilterSection title="Action type">
          <FilterChips
            options={ACTION_OPTIONS}
            selectedValue={actActionFilter}
            onSelect={(v) => setActActionFilter(v as ActionFilter)}
          />
        </FilterSection>

        <FilterSection title="By who">
          <FilterChips
            options={ACTOR_OPTIONS}
            selectedValue={actActorFilter}
            onSelect={(v) => setActActorFilter(v as ActorFilter)}
          />
        </FilterSection>

        <FilterSection title="Date range">
          <FilterChips
            options={ACTIVITY_DATE_OPTIONS}
            selectedValue={actDateFilter}
            onSelect={(v) => setActDateFilter(v as ActivityDateFilter)}
          />
        </FilterSection>
      </FilterSheetModal>

      {/* Floating Add Expense Button — Expenses tab only */}
      {activeTab === 'expenses' ? (
        <Pressable
          onPress={openAddExpense}
          style={({ pressed }) => [
            styles.fab,
            {
              backgroundColor: theme.primary,
              bottom: Math.max(18, insets.bottom + 14),
              opacity: pressed ? 0.85 : 1,
            },
          ]}>
          <Ionicons name="add" size={24} color={theme.primaryText} />
          <Text style={[styles.fabText, { color: theme.primaryText }]}>Add expense</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBarOuter: {
    borderBottomWidth: 1,
    alignItems: 'center',
  },
  tabBarInner: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: MAX_WEB_WIDTH,
    paddingHorizontal: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 12,
  },
  tabLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingBottom: 10,
  },
  tabLabel: {
    fontSize: 13,
  },
  tabIndicator: {
    height: 3,
    width: '72%',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  debtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 8,
  },
  settlePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  privateHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  errBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 28,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  fabText: {
    fontWeight: '700',
    fontSize: 15,
  },
});
