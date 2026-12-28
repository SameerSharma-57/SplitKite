import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExpenseRow } from '@/components/ExpenseRow';
import { Avatar, Card, EmptyState, ErrorState, LoadingState, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchExpenses, fetchGroups, fetchProfilesByIds } from '@/lib/api';
import { getUserFriendBalances } from '@/lib/balances';
import { formatMinor } from '@/lib/currency';
import { getFriendlyErrorMessage, isNetworkError } from '@/lib/errors';
import type { CurrencyAmount, Expense, Group, Profile } from '@/lib/types';

type ExpenseFilter = 'all' | 'direct' | 'group';

function involvesUser(exp: Expense, userId: string): boolean {
  return (
    exp.payers.some((p) => p.user_id === userId && p.paid_minor > 0) ||
    exp.splits.some((s) => s.user_id === userId && s.owed_minor > 0)
  );
}

export default function FriendDetailScreen() {
  const { id, name: paramName } = useLocalSearchParams<{ id: string; name?: string }>();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [friend, setFriend] = useState<Profile | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [groups, setGroups] = useState<Group[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [filter, setFilter] = useState<ExpenseFilter>('all');
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorIsNetwork, setErrorIsNetwork] = useState(false);

  const load = useCallback(async () => {
    if (!user || !id) return;
    try {
      setError(null);
      setErrorIsNetwork(false);
      const [allExpenses, allGroups] = await Promise.all([fetchExpenses(), fetchGroups()]);
      setGroups(allGroups);

      // Keep expenses where both the current user and this friend participated
      const shared = allExpenses.filter(
        (exp) => involvesUser(exp, user.id) && involvesUser(exp, id)
      );
      setExpenses(shared);

      const userIds = new Set<string>([user.id, id]);
      for (const exp of shared) {
        exp.payers.forEach((p) => userIds.add(p.user_id));
        exp.splits.forEach((s) => userIds.add(s.user_id));
      }
      const profileMap = await fetchProfilesByIds(Array.from(userIds));
      setProfiles(profileMap);
      setFriend(profileMap[id] ?? null);
      setHasLoaded(true);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not load friend details.'));
      setErrorIsNetwork(isNetworkError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const displayName = friend?.display_name ?? paramName ?? 'Friend';

  const combinedBalances: CurrencyAmount[] = useMemo(() => {
    if (!user || !id) return [];
    const map = getUserFriendBalances(expenses, user.id, false);
    return map.get(id) ?? [];
  }, [expenses, user, id]);

  const groupLookup = useMemo(() => {
    const map = new Map<string, Group>();
    for (const g of groups) map.set(g.id, g);
    return map;
  }, [groups]);

  // Per-group breakdown of balance between you and this friend (including Self 1:1)
  const balanceByContext = useMemo(() => {
    if (!user || !id) return [];
    const buckets = new Map<string, Expense[]>();
    for (const exp of expenses) {
      const key = exp.group_id ?? '__SELF__';
      const list = buckets.get(key) ?? [];
      list.push(exp);
      buckets.set(key, list);
    }
    const selfGroup = groups.find((g) => g.is_self);
    const out: {
      key: string;
      groupId: string | null;
      name: string;
      isSelf: boolean;
      balances: CurrencyAmount[];
    }[] = [];

    for (const [key, list] of buckets.entries()) {
      const bMap = getUserFriendBalances(list, user.id, false);
      const balances = bMap.get(id) ?? [];
      if (balances.length === 0) continue;
      const isSelf = key === '__SELF__';
      out.push({
        key,
        groupId: isSelf ? selfGroup?.id ?? null : key,
        name: isSelf ? 'Self (1:1)' : groupLookup.get(key)?.name ?? 'Group',
        isSelf,
        balances,
      });
    }
    return out;
  }, [expenses, groups, groupLookup, user, id]);

  const filteredExpenses = useMemo(() => {
    if (filter === 'direct') return expenses.filter((e) => e.group_id === null);
    if (filter === 'group') return expenses.filter((e) => e.group_id !== null);
    return expenses;
  }, [expenses, filter]);

  function openAddExpense() {
    if (!id) return;
    router.push({
      pathname: '/expense/new',
      params: { mode: 'self', friendId: id },
    });
  }

  if (loading && !hasLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Stack.Screen options={{ title: displayName }} />
        <LoadingState message={`Loading ${displayName}...`} />
      </View>
    );
  }

  if (error && !hasLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Stack.Screen options={{ title: displayName }} />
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
      <Stack.Screen options={{ title: displayName }} />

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
        contentContainerStyle={{ paddingBottom: Math.max(96, insets.bottom + 88) }}>
        {error ? (
          <View style={[styles.errBanner, { backgroundColor: theme.negativeSoft }]}>
            <Text style={{ color: theme.negative, fontSize: 13 }}>{error}</Text>
          </View>
        ) : null}

        {/* Profile & Overall Balance Card */}
        <Card style={{ marginBottom: 14 }}>
          <View style={styles.profileRow}>
            <Avatar name={displayName} uri={friend?.avatar_url} size={50} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>
                {displayName}
              </Text>
              {friend?.email ? (
                <Text numberOfLines={1} style={{ color: theme.textMuted, fontSize: 12 }}>
                  {friend.email}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          {combinedBalances.length === 0 ? (
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>
              All settled up
            </Text>
          ) : (
            <View style={{ gap: 8 }}>
              {combinedBalances.map((b) => {
                const pos = b.amount_minor > 0;
                return (
                  <View key={b.currency} style={styles.balRow}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          color: pos ? theme.positive : theme.negative,
                          fontSize: 12,
                          fontWeight: '600',
                        }}>
                        {pos ? `${displayName} owes you` : `You owe ${displayName}`}
                      </Text>
                      <Text
                        style={{
                          color: pos ? theme.positive : theme.negative,
                          fontSize: 22,
                          fontWeight: '800',
                        }}>
                        {formatMinor(Math.abs(b.amount_minor), b.currency)}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/settle',
                          params: {
                            payerId: pos ? id : user?.id,
                            payerName: pos ? displayName : 'You',
                            payeeId: pos ? user?.id : id,
                            payeeName: pos ? 'You' : displayName,
                            amountMinor: String(Math.abs(b.amount_minor)),
                            currency: b.currency,
                          },
                        })
                      }
                      style={[styles.settlePill, { backgroundColor: theme.primarySoft }]}>
                      <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>
                        Settle up
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        {/* Breakdown Across Groups & 1:1 */}
        {balanceByContext.length > 0 ? (
          <Card style={{ marginBottom: 16, gap: 10 }}>
            <Text style={[styles.label, { color: theme.textMuted }]}>WHERE BALANCES ARE</Text>
            {balanceByContext.map((ctx) => (
              <Pressable
                key={ctx.key}
                disabled={!ctx.groupId}
                onPress={() => {
                  if (ctx.groupId) {
                    router.push({ pathname: '/group/[id]', params: { id: ctx.groupId } });
                  }
                }}
                style={({ pressed }) => [
                  styles.ctxRow,
                  { backgroundColor: theme.surfaceAlt, opacity: pressed ? 0.78 : 1 },
                ]}>
                <Ionicons
                  name={ctx.isSelf ? 'person-outline' : 'people-outline'}
                  size={16}
                  color={theme.primary}
                />
                <Text numberOfLines={1} style={{ flex: 1, color: theme.text, fontSize: 14, fontWeight: '600' }}>
                  {ctx.name}
                </Text>
                <View style={{ alignItems: 'flex-end' }}>
                  {ctx.balances.map((b) => {
                    const pos = b.amount_minor > 0;
                    return (
                      <Text
                        key={b.currency}
                        style={{
                          color: pos ? theme.positive : theme.negative,
                          fontSize: 12,
                          fontWeight: '700',
                        }}>
                        {pos ? 'lent ' : 'owe '}
                        {formatMinor(Math.abs(b.amount_minor), b.currency)}
                      </Text>
                    );
                  })}
                </View>
                {ctx.groupId ? (
                  <Ionicons name="chevron-forward" size={15} color={theme.textMuted} />
                ) : null}
              </Pressable>
            ))}
          </Card>
        ) : null}

        {/* Filter Chips */}
        <View style={styles.filterHeader}>
          <Text style={[styles.label, { color: theme.textMuted, marginBottom: 0 }]}>
            EXPENSES ({filteredExpenses.length})
          </Text>
          <View style={[styles.filterBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'direct', label: '1:1' },
                { id: 'group', label: 'Groups' },
              ] as const
            ).map((opt) => {
              const active = filter === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setFilter(opt.id)}
                  style={[
                    styles.filterPill,
                    { backgroundColor: active ? theme.primarySoft : 'transparent' },
                  ]}>
                  <Text
                    style={{
                      color: active ? theme.primary : theme.textMuted,
                      fontSize: 11,
                      fontWeight: active ? '800' : '600',
                    }}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {filteredExpenses.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            title="No expenses here"
            subtitle={
              filter === 'direct'
                ? `Tap + Add expense below to log a 1:1 expense with ${displayName}.`
                : `No shared expenses with ${displayName} match this filter yet.`
            }
          />
        ) : (
          <View style={{ gap: 10 }}>
            {filteredExpenses.map((exp) => (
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

      {/* Quick 1:1 Add Expense FAB */}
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
    </View>
  );
}

const styles = StyleSheet.create({
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  name: {
    fontSize: 19,
    fontWeight: '800',
  },
  divider: {
    height: 1,
    marginVertical: 14,
  },
  balRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  settlePill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  ctxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  filterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  filterBar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 7,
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
