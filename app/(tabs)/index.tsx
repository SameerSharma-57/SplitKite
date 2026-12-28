import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { SelectModal, type SelectOption } from '@/components/SelectModal';

import {
  BalanceLines,
  Card,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PrimaryButton,
  ScreenScroll,
} from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import { createGroup, fetchExpenses, fetchGroups, joinGroupByInviteCode } from '@/lib/api';
import { getUserNetByCurrency } from '@/lib/balances';
import { GROUP_TYPES } from '@/lib/categories';
import { SUPPORTED_CURRENCIES, formatMinor, getCurrencyInfo } from '@/lib/currency';
import { getFriendlyErrorMessage, isNetworkError } from '@/lib/errors';
import type { Expense, Group, GroupType } from '@/lib/types';

export default function GroupsScreen() {
  const theme = useAppTheme();
  const { user, profile } = useAuth();

  const [groups, setGroups] = useState<Group[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorIsNetwork, setErrorIsNetwork] = useState(false);

  const [createVisible, setCreateVisible] = useState(false);
  const [joinVisible, setJoinVisible] = useState(false);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<GroupType>('trip');
  const [newCurrency, setNewCurrency] = useState(profile?.default_currency ?? 'INR');
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const currencyOptions: SelectOption[] = useMemo(
    () =>
      SUPPORTED_CURRENCIES.map((c) => ({
        value: c.code,
        label: `${c.code} (${c.symbol.trim()})`,
        subtitle: c.name,
      })),
    []
  );
  const selectedCurrencyInfo = getCurrencyInfo(newCurrency);

  // Join form state
  const [inviteCode, setInviteCode] = useState('');

  const loadData = useCallback(async () => {
    try {
      setError(null);
      setErrorIsNetwork(false);
      const [g, e] = await Promise.all([fetchGroups(), fetchExpenses()]);
      setGroups(g);
      setExpenses(e);
      setHasLoaded(true);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to load groups.'));
      setErrorIsNetwork(isNetworkError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const overallBalances = useMemo(
    () => (user ? getUserNetByCurrency(expenses, user.id) : []),
    [expenses, user]
  );

  const balancesByGroup = useMemo(() => {
    if (!user) return new Map<string, ReturnType<typeof getUserNetByCurrency>>();
    const grouped = new Map<string, Expense[]>();
    const nonGroup: Expense[] = [];
    for (const exp of expenses) {
      if (!exp.group_id) {
        nonGroup.push(exp);
        continue;
      }
      const list = grouped.get(exp.group_id) ?? [];
      list.push(exp);
      grouped.set(exp.group_id, list);
    }
    const out = new Map<string, ReturnType<typeof getUserNetByCurrency>>();
    for (const [gid, list] of grouped.entries()) {
      out.set(gid, getUserNetByCurrency(list, user.id));
    }
    const selfGroup = groups.find((g) => g.is_self);
    if (selfGroup) {
      out.set(selfGroup.id, getUserNetByCurrency(nonGroup, user.id));
    }
    return out;
  }, [expenses, groups, user]);

  const orderedGroups = useMemo(() => {
    return [...groups].sort((a, b) => {
      if (Boolean(a.is_self) !== Boolean(b.is_self)) return a.is_self ? -1 : 1;
      return 0;
    });
  }, [groups]);

  async function handleCreateGroup() {
    setFormErr(null);
    if (!newName.trim()) {
      setFormErr('Enter a group name.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createGroup({
        name: newName.trim(),
        type: newType,
        defaultCurrency: newCurrency,
      });
      setCreateVisible(false);
      setNewName('');
      await loadData();
      router.push({ pathname: '/group/[id]', params: { id: created.id } });
    } catch (err) {
      setFormErr(getFriendlyErrorMessage(err, 'Could not create group.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinGroup() {
    setFormErr(null);
    if (!inviteCode.trim()) {
      setFormErr('Enter the invite code shared by your friend.');
      return;
    }
    setSubmitting(true);
    try {
      const joined = await joinGroupByInviteCode(inviteCode.trim());
      setJoinVisible(false);
      setInviteCode('');
      await loadData();
      router.push({ pathname: '/group/[id]', params: { id: joined.id } });
    } catch (err) {
      setFormErr(getFriendlyErrorMessage(err, 'Invalid invite code.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !hasLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <LoadingState message="Loading your groups..." />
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
            loadData();
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScreenScroll
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
            tintColor={theme.primary}
          />
        }
        contentContainerStyle={{ paddingBottom: 96 }}>
        {/* Overall summary card */}
        <Card style={styles.summaryCard}>
          <Text style={[styles.summaryLabel, { color: theme.textMuted }]}>Overall balance</Text>
          {overallBalances.length === 0 ? (
            <Text style={[styles.settledText, { color: theme.text }]}>
              You are all settled up
            </Text>
          ) : (
            <View style={{ gap: 6, marginTop: 4 }}>
              {overallBalances.map((b) => {
                const pos = b.amount_minor > 0;
                return (
                  <View key={b.currency} style={styles.summaryRow}>
                    <Text style={{ color: theme.textMuted, fontSize: 14 }}>
                      {pos ? 'Overall, you are owed' : 'Overall, you owe'}
                    </Text>
                    <Text
                      style={{
                        color: pos ? theme.positive : theme.negative,
                        fontSize: 19,
                        fontWeight: '800',
                      }}>
                      {formatMinor(Math.abs(b.amount_minor), b.currency)}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        {/* Action buttons */}
        <View style={styles.actionsRow}>
          <PrimaryButton
            title="New group"
            icon="add-circle-outline"
            onPress={() => {
              setFormErr(null);
              setNewCurrency(profile?.default_currency ?? 'INR');
              setCreateVisible(true);
            }}
            style={{ flex: 1 }}
          />
          <PrimaryButton
            title="Join code"
            icon="enter-outline"
            variant="secondary"
            onPress={() => {
              setFormErr(null);
              setJoinVisible(true);
            }}
            style={{ flex: 1 }}
          />
        </View>

        {error ? (
          <View style={[styles.errBanner, { backgroundColor: theme.negativeSoft }]}>
            <Text style={{ color: theme.negative, fontSize: 13 }}>{error}</Text>
          </View>
        ) : null}

        <Text style={[styles.sectionHeading, { color: theme.textMuted }]}>YOUR GROUPS</Text>

        {groups.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title="No groups yet"
            subtitle="Create a group for a trip, roommates, or a couple — or join one using an invite code."
            actionTitle="Create your first group"
            onAction={() => {
              setFormErr(null);
              setCreateVisible(true);
            }}
          />
        ) : (
          <View style={{ gap: 10 }}>
            {orderedGroups.map((g) => {
              const typeMeta = GROUP_TYPES.find((t) => t.id === g.type) ?? GROUP_TYPES[3];
              const gBalances = balancesByGroup.get(g.id) ?? [];
              const iconName = g.is_self
                ? 'person-outline'
                : (typeMeta.icon as keyof typeof Ionicons.glyphMap);
              return (
                <Pressable
                  key={g.id}
                  onPress={() => router.push({ pathname: '/group/[id]', params: { id: g.id } })}
                  style={({ pressed }) => [
                    styles.groupRow,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}>
                  <View style={[styles.groupIcon, { backgroundColor: theme.primarySoft }]}>
                    <Ionicons name={iconName} size={22} color={theme.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[styles.groupName, { color: theme.text }]}>
                      {g.name}
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                      {g.is_self
                        ? 'Private • 1:1 expenses'
                        : `${typeMeta.label} • ${g.default_currency}`}
                    </Text>
                  </View>
                  <BalanceLines balances={gBalances} />
                </Pressable>
              );
            })}
          </View>
        )}
      </ScreenScroll>

      {/* Floating Add Expense Button */}
      <Pressable
        onPress={() => router.push('/expense/new')}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: theme.primary,
            opacity: pressed ? 0.85 : 1,
          },
        ]}>
        <Ionicons name="add" size={24} color={theme.primaryText} />
        <Text style={[styles.fabText, { color: theme.primaryText }]}>Add expense</Text>
      </Pressable>

      {/* Create Group Modal */}
      <Modal
        visible={createVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCreateVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Create a group</Text>
              <Pressable onPress={() => setCreateVisible(false)}>
                <Ionicons name="close" size={24} color={theme.textMuted} />
              </Pressable>
            </View>

            <Field
              label="Group name"
              value={newName}
              onChangeText={setNewName}
              placeholder="Goa Trip, Flat 4B..."
            />

            <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>Type</Text>
            <View style={styles.typeGrid}>
              {GROUP_TYPES.map((t) => {
                const active = t.id === newType;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => setNewType(t.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}>
                    <Ionicons
                      name={t.icon as keyof typeof Ionicons.glyphMap}
                      size={16}
                      color={active ? theme.primaryText : theme.text}
                    />
                    <Text
                      style={{
                        color: active ? theme.primaryText : theme.text,
                        fontWeight: '600',
                        fontSize: 13,
                      }}>
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>Default currency</Text>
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

            {formErr ? (
              <Text style={{ color: theme.negative, fontSize: 13, marginBottom: 10 }}>{formErr}</Text>
            ) : null}

            <PrimaryButton title="Create group" onPress={handleCreateGroup} loading={submitting} />
          </View>
        </View>
      </Modal>

      {/* Join Group Modal */}
      <Modal
        visible={joinVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setJoinVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Join via invite code</Text>
              <Pressable onPress={() => setJoinVisible(false)}>
                <Ionicons name="close" size={24} color={theme.textMuted} />
              </Pressable>
            </View>

            <Field
              label="8-character invite code"
              value={inviteCode}
              onChangeText={(t) => setInviteCode(t.toUpperCase())}
              autoCapitalize="characters"
              placeholder="A1B2C3D4"
            />

            {formErr ? (
              <Text style={{ color: theme.negative, fontSize: 13, marginBottom: 10 }}>{formErr}</Text>
            ) : null}

            <PrimaryButton title="Join group" onPress={handleJoinGroup} loading={submitting} />
          </View>
        </View>
      </Modal>

      {/* Default Currency Dropdown */}
      <SelectModal
        visible={currencyPickerOpen}
        title="Default currency"
        options={currencyOptions}
        selectedValue={newCurrency}
        onSelect={setNewCurrency}
        onClose={() => setCurrencyPickerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    marginBottom: 14,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  settledText: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  errBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  groupIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupName: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 2,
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
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  fabText: {
    fontWeight: '700',
    fontSize: 15,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    paddingBottom: 32,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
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
