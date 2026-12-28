import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { SelectModal, type SelectOption } from '@/components/SelectModal';
import { Card, Field, PrimaryButton, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchExpense,
  fetchFriends,
  fetchGroupMembers,
  fetchGroups,
  fetchProfilesByIds,
  saveExpense,
} from '@/lib/api';
import {
  EXPENSE_CATEGORIES,
  GROUP_TYPES,
  autoCategorizeExpense,
  getCategory,
} from '@/lib/categories';
import {
  SUPPORTED_CURRENCIES,
  formatMinor,
  getCurrencyInfo,
  minorToInputString,
  parseAmountToMinor,
} from '@/lib/currency';
import { getFriendlyErrorMessage } from '@/lib/errors';
import {
  consumePayersResult,
  consumeSplitResult,
  setPayersDraft,
  setSplitDraft,
} from '@/lib/expenseDraft';
import { computeSplits } from '@/lib/splits';
import type { Group, Profile, SplitType } from '@/lib/types';

const SELF_OPTION_VALUE = '__SELF__';
const MULTI_PAYER_OPTION_VALUE = '__MULTI__';

function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatReadOnlyTimestamp(isoDate: string, showCurrentTime: boolean): string {
  const parts = isoDate.split('-');
  const dateObj =
    parts.length === 3
      ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
      : new Date();
  const dateLabel = dateObj.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  if (!showCurrentTime) return dateLabel;
  const timeLabel = new Date().toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${dateLabel}, ${timeLabel}`;
}

export default function AddEditExpenseScreen() {
  const params = useLocalSearchParams<{
    groupId?: string;
    expenseId?: string;
    mode?: string;
    friendId?: string;
  }>();
  const isEditing = Boolean(params.expenseId);
  const lockedToContext = Boolean(params.groupId || params.mode === 'self');

  const theme = useAppTheme();
  const { user, profile } = useAuth();

  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<Group[]>([]);
  const [friends, setFriends] = useState<Profile[]>([]);
  const [participants, setParticipants] = useState<Profile[]>([]);

  // `null` represents the user's private Self (1:1 non-group) bucket in the DB.
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(
    params.mode === 'self' ? null : params.groupId ?? null
  );
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [currency, setCurrency] = useState(profile?.default_currency ?? 'INR');
  const [category, setCategory] = useState('general');
  const [categoryOverridden, setCategoryOverridden] = useState(isEditing);
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [notes, setNotes] = useState('');

  // Dropdown modal visibility
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [payerPickerOpen, setPayerPickerOpen] = useState(false);

  // Payers
  const [multiPayer, setMultiPayer] = useState(false);
  const [singlePayerId, setSinglePayerId] = useState(user?.id ?? '');
  const [payerInputs, setPayerInputs] = useState<Record<string, string>>({});

  // Splits (edited on the dedicated /expense/split screen)
  const [splitType, setSplitType] = useState<Exclude<SplitType, 'settlement'>>('equal');
  const [includedIds, setIncludedIds] = useState<string[]>([]);
  const [splitInputs, setSplitInputs] = useState<Record<string, string>>({});

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Pick up results when returning from /expense/split or /expense/payers
  useFocusEffect(
    useCallback(() => {
      const splitRes = consumeSplitResult();
      if (splitRes) {
        setSplitType(splitRes.splitType);
        setIncludedIds(splitRes.includedIds);
        setSplitInputs(splitRes.splitInputs);
      }
      const payersRes = consumePayersResult();
      if (payersRes) {
        setMultiPayer(true);
        setPayerInputs(payersRes);
      }
    }, [])
  );

  // Initial load
  useEffect(() => {
    if (!user) return;
    let active = true;

    async function init() {
      try {
        const [g, f] = await Promise.all([fetchGroups(), fetchFriends(user!.id)]);
        if (!active) return;
        const realGroups = g.filter((item) => !item.is_self);
        setGroups(realGroups);
        setFriends(f);

        if (params.expenseId) {
          const existing = await fetchExpense(params.expenseId);
          if (!active) return;
          setSelectedGroupId(existing.group_id);
          setDescription(existing.description);
          setCurrency(existing.currency);
          setAmountInput(minorToInputString(existing.amount_minor, existing.currency));
          setCategory(existing.category);
          setCategoryOverridden(true);
          setExpenseDate(existing.expense_date);
          setNotes(existing.notes ?? '');

          if (existing.payers.length > 1) {
            setMultiPayer(true);
            const pMap: Record<string, string> = {};
            for (const p of existing.payers) {
              pMap[p.user_id] = minorToInputString(p.paid_minor, existing.currency);
            }
            setPayerInputs(pMap);
          } else if (existing.payers[0]) {
            setSinglePayerId(existing.payers[0].user_id);
          }

          const st = existing.split_type === 'settlement' ? 'equal' : existing.split_type;
          setSplitType(st);
          setIncludedIds(existing.splits.map((s) => s.user_id));

          const sMap: Record<string, string> = {};
          for (const s of existing.splits) {
            if (st === 'exact') {
              sMap[s.user_id] = minorToInputString(s.owed_minor, existing.currency);
            } else if (st === 'percent' || st === 'shares') {
              sMap[s.user_id] = s.split_value != null ? String(s.split_value) : '';
            }
          }
          setSplitInputs(sMap);
        } else {
          setSinglePayerId(user!.id);
          if (params.groupId) {
            const match = realGroups.find((item) => item.id === params.groupId);
            if (match) setCurrency(match.default_currency);
          }
        }
      } catch (err) {
        if (active) setError(getFriendlyErrorMessage(err, 'Failed to load data.'));
      } finally {
        if (active) setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [user, params.expenseId, params.groupId, params.mode]);

  // Reload participants whenever selectedGroupId changes
  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadParticipants() {
      if (selectedGroupId) {
        const mems = await fetchGroupMembers(selectedGroupId);
        if (!active) return;
        const list = mems
          .map((m) => m.profile)
          .filter((p): p is Profile => Boolean(p));
        setParticipants(list);
        if (!isEditing) {
          setIncludedIds(list.map((p) => p.id));
          if (!list.some((p) => p.id === singlePayerId)) {
            setSinglePayerId(user!.id);
          }
        }
      } else {
        const selfProfile: Profile = profile ?? {
          id: user!.id,
          email: user!.email ?? '',
          display_name: 'You',
          default_currency: currency,
          avatar_url: null,
          created_at: '',
        };
        const list = [selfProfile, ...friends];
        if (
          params.friendId &&
          params.friendId !== user!.id &&
          !list.some((p) => p.id === params.friendId)
        ) {
          const extra = await fetchProfilesByIds([params.friendId]);
          if (extra[params.friendId]) list.push(extra[params.friendId]);
        }
        if (!active) return;
        setParticipants(list);
        if (!isEditing) {
          // If opened from a Friend Detail screen, pre-select You + that exact friend.
          // Otherwise in Self (1:1) mode, only pre-select yourself.
          setIncludedIds(
            params.friendId && params.friendId !== user!.id
              ? [user!.id, params.friendId]
              : [user!.id]
          );
        }
      }
    }

    loadParticipants().catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedGroupId, friends, user, profile, isEditing, params.friendId]);

  function handleDescriptionChange(next: string) {
    setDescription(next);
    if (!categoryOverridden) {
      setCategory(autoCategorizeExpense(next));
    }
  }

  const amountMinor = useMemo(
    () => parseAmountToMinor(amountInput, currency) ?? 0,
    [amountInput, currency]
  );

  const effectiveSplitIds = useMemo(
    () => (splitType === 'equal' ? includedIds : participants.map((p) => p.id)),
    [splitType, includedIds, participants]
  );

  const splitResult = useMemo(
    () => computeSplits(splitType, amountMinor, currency, effectiveSplitIds, splitInputs),
    [splitType, amountMinor, currency, effectiveSplitIds, splitInputs]
  );

  const payerValidation = useMemo(() => {
    if (!multiPayer) {
      return {
        payers: singlePayerId ? [{ user_id: singlePayerId, paid_minor: amountMinor }] : [],
        error: null,
      };
    }
    const payers: { user_id: string; paid_minor: number }[] = [];
    let sum = 0;
    for (const p of participants) {
      const raw = (payerInputs[p.id] ?? '').trim();
      if (!raw) continue;
      const minor = parseAmountToMinor(raw, currency);
      if (minor === null) {
        return { payers: [], error: 'Invalid payer amount.' };
      }
      if (minor > 0) {
        sum += minor;
        payers.push({ user_id: p.id, paid_minor: minor });
      }
    }
    if (amountMinor > 0 && sum !== amountMinor) {
      return {
        payers,
        error: `Paid amounts total ${formatMinor(sum, currency)} (must equal ${formatMinor(amountMinor, currency)}).`,
      };
    }
    return { payers, error: payers.length === 0 ? 'Enter at least one payer.' : null };
  }, [multiPayer, singlePayerId, amountMinor, participants, payerInputs, currency]);

  const groupOptions: SelectOption[] = useMemo(() => {
    const items: SelectOption[] = [
      {
        value: SELF_OPTION_VALUE,
        label: 'Self (1:1)',
        subtitle: 'Private non-group expenses with friends',
        icon: 'person-outline',
        iconColor: theme.primary,
      },
    ];
    for (const g of groups) {
      const t = GROUP_TYPES.find((gt) => gt.id === g.type) ?? GROUP_TYPES[3];
      items.push({
        value: g.id,
        label: g.name,
        subtitle: `${t.label} • ${g.default_currency}`,
        icon: t.icon as keyof typeof Ionicons.glyphMap,
        iconColor: theme.primary,
      });
    }
    return items;
  }, [groups, theme.primary]);

  const currencyOptions: SelectOption[] = useMemo(
    () =>
      SUPPORTED_CURRENCIES.map((c) => ({
        value: c.code,
        label: `${c.code} (${c.symbol.trim()})`,
        subtitle: c.name,
      })),
    []
  );

  const categoryOptions: SelectOption[] = useMemo(
    () =>
      EXPENSE_CATEGORIES.map((c) => ({
        value: c.id,
        label: c.label,
        icon: c.icon as keyof typeof Ionicons.glyphMap,
        iconColor: c.color,
      })),
    []
  );

  const payerOptions: SelectOption[] = useMemo(() => {
    const list: SelectOption[] = participants.map((p) => ({
      value: p.id,
      label: p.id === user?.id ? 'You' : p.display_name,
      icon: 'person-outline',
    }));
    if (participants.length > 1) {
      list.push({
        value: MULTI_PAYER_OPTION_VALUE,
        label: 'Multiple people',
        subtitle: 'Enter individual paid amounts on the next screen',
        icon: 'people-outline',
        iconColor: theme.primary,
      });
    }
    return list;
  }, [participants, user?.id, theme.primary]);

  const selectedGroupLabel = selectedGroupId
    ? groups.find((g) => g.id === selectedGroupId)?.name ?? 'Group'
    : 'Self (1:1)';

  const activeCategory = getCategory(category);
  const activeCurrency = getCurrencyInfo(currency);

  function nameOf(id: string) {
    if (id === user?.id) return 'You';
    return participants.find((p) => p.id === id)?.display_name ?? 'Member';
  }

  const paidByLabel = useMemo(() => {
    if (multiPayer) {
      const count = Object.values(payerInputs).filter((v) => Number(v) > 0).length;
      return count > 0 ? `${count} people` : 'multiple people';
    }
    return nameOf(singlePayerId);
  }, [multiPayer, payerInputs, singlePayerId, participants, user?.id]);

  const splitLabel = useMemo(() => {
    if (splitType === 'equal') {
      if (includedIds.length === 1 && includedIds[0] === user?.id) {
        return 'just you';
      }
      if (includedIds.length === participants.length || participants.length === 0) {
        return 'equally';
      }
      return `equally (${includedIds.length})`;
    }
    if (splitType === 'exact') return 'unequally';
    if (splitType === 'percent') return 'by %';
    return 'by shares';
  }, [splitType, includedIds, participants.length, user?.id]);

  function openAdjustSplit() {
    if (!user) return;
    setSplitDraft({
      currentUserId: user.id,
      amountMinor,
      currency,
      participants,
      splitType,
      includedIds,
      splitInputs,
    });
    router.push('/expense/split');
  }

  function openMultiplePayers() {
    if (!user) return;
    setPayersDraft({
      currentUserId: user.id,
      amountMinor,
      currency,
      participants,
      payerInputs,
    });
    router.push('/expense/payers');
  }

  async function handleSave() {
    setError(null);
    if (!description.trim()) {
      setError('Enter a description.');
      return;
    }
    if (amountMinor <= 0) {
      setError('Enter a valid amount greater than zero.');
      return;
    }
    if (payerValidation.error) {
      setError(payerValidation.error);
      return;
    }
    if (splitResult.error) {
      setError(splitResult.error);
      return;
    }

    setSaving(true);
    try {
      await saveExpense({
        expenseId: params.expenseId ?? null,
        groupId: selectedGroupId,
        description: description.trim(),
        amountMinor,
        currency,
        category,
        splitType,
        expenseDate,
        notes: notes.trim() || null,
        isSettlement: false,
        payers: payerValidation.payers,
        splits: splitResult.splits,
      });
      router.back();
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not save expense.'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const hasSplitIssue = amountMinor > 0 && Boolean(splitResult.error);
  const hasPayerIssue = amountMinor > 0 && Boolean(payerValidation.error);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: isEditing ? 'Edit Expense' : 'Add Expense' }} />

      <ScreenScroll>
        {/* Top Group Context Dropdown */}
        <Pressable
          onPress={() => setGroupPickerOpen(true)}
          style={({ pressed }) => [
            styles.contextBar,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              opacity: pressed ? 0.8 : 1,
            },
          ]}>
          <View style={[styles.contextIcon, { backgroundColor: theme.primarySoft }]}>
            <Ionicons
              name={selectedGroupId ? 'people-outline' : 'person-outline'}
              size={16}
              color={theme.primary}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
              {lockedToContext ? 'ADDING TO' : 'GROUP'}
            </Text>
            <Text numberOfLines={1} style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>
              {selectedGroupLabel}
            </Text>
          </View>
          <Ionicons name="chevron-down" size={18} color={theme.textMuted} />
        </Pressable>

        {/* Main Details */}
        <Card style={{ marginBottom: 14 }}>
          <Field
            label="Description"
            value={description}
            onChangeText={handleDescriptionChange}
            placeholder="Dinner, Uber, Electricity bill..."
          />

          <Text style={[styles.label, { color: theme.textMuted }]}>Amount</Text>
          <View style={styles.amountRow}>
            <Pressable
              onPress={() => setCurrencyPickerOpen(true)}
              style={({ pressed }) => [
                styles.currencyBtn,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>
                {activeCurrency.symbol.trim()} {activeCurrency.code}
              </Text>
              <Ionicons name="chevron-down" size={15} color={theme.textMuted} />
            </Pressable>

            <TextInput
              value={amountInput}
              onChangeText={setAmountInput}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.amountInput,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                  color: theme.text,
                },
              ]}
            />
          </View>

          <View style={styles.metaRow}>
            <Pressable
              onPress={() => setCategoryPickerOpen(true)}
              style={({ pressed }) => [
                styles.categoryPill,
                {
                  backgroundColor: `${activeCategory.color}20`,
                  borderColor: `${activeCategory.color}66`,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <Ionicons
                name={activeCategory.icon as keyof typeof Ionicons.glyphMap}
                size={16}
                color={activeCategory.color}
              />
              <Text style={{ color: activeCategory.color, fontSize: 13, fontWeight: '700' }}>
                {activeCategory.label}
              </Text>
              {!categoryOverridden ? (
                <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                  • Auto
                </Text>
              ) : null}
              <Ionicons name="chevron-down" size={14} color={activeCategory.color} />
            </Pressable>

            <View style={styles.lockedDate}>
              <Ionicons name="lock-closed-outline" size={13} color={theme.textMuted} />
              <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '500' }}>
                {formatReadOnlyTimestamp(expenseDate, !isEditing)}
              </Text>
            </View>
          </View>

          <Field
            label="Notes (optional)"
            value={notes}
            onChangeText={setNotes}
            multiline
            placeholder="Add extra context..."
            style={{ marginBottom: 0 }}
          />
        </Card>

        {/* Splitwise-style Compact Sentence Row */}
        <Card style={{ marginBottom: 16 }}>
          <View style={styles.splitSentence}>
            <Text style={[styles.sentenceText, { color: theme.textMuted }]}>Paid by</Text>
            <Pressable
              onPress={() => setPayerPickerOpen(true)}
              style={({ pressed }) => [
                styles.sentencePill,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: hasPayerIssue ? theme.negative : theme.border,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                {paidByLabel}
              </Text>
            </Pressable>

            <Text style={[styles.sentenceText, { color: theme.textMuted }]}>and split</Text>
            <Pressable
              onPress={openAdjustSplit}
              style={({ pressed }) => [
                styles.sentencePill,
                {
                  backgroundColor: theme.primarySoft,
                  borderColor: hasSplitIssue ? theme.negative : theme.primary,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}>
              <Text
                style={{
                  color: hasSplitIssue ? theme.negative : theme.primary,
                  fontWeight: '700',
                  fontSize: 14,
                }}>
                {splitLabel}
              </Text>
            </Pressable>
          </View>

          {hasPayerIssue ? (
            <Pressable onPress={openMultiplePayers} style={{ marginTop: 10 }}>
              <Text style={{ color: theme.negative, fontSize: 12, textAlign: 'center' }}>
                {payerValidation.error} Tap to fix →
              </Text>
            </Pressable>
          ) : null}

          {hasSplitIssue ? (
            <Pressable onPress={openAdjustSplit} style={{ marginTop: 8 }}>
              <Text style={{ color: theme.negative, fontSize: 12, textAlign: 'center' }}>
                {splitResult.error} Tap to adjust →
              </Text>
            </Pressable>
          ) : null}
        </Card>

        {error ? (
          <View style={[styles.errBanner, { backgroundColor: theme.negativeSoft }]}>
            <Text style={{ color: theme.negative, fontSize: 13, fontWeight: '500' }}>{error}</Text>
          </View>
        ) : null}

        <PrimaryButton
          title={isEditing ? 'Save changes' : 'Save expense'}
          onPress={handleSave}
          loading={saving}
        />
      </ScreenScroll>

      {/* Dropdown Modals */}
      <SelectModal
        visible={groupPickerOpen}
        title="Choose group"
        options={groupOptions}
        selectedValue={selectedGroupId ?? SELF_OPTION_VALUE}
        onSelect={(val) => {
          if (val === SELF_OPTION_VALUE) {
            setSelectedGroupId(null);
          } else {
            setSelectedGroupId(val);
            const g = groups.find((item) => item.id === val);
            if (g && !isEditing) setCurrency(g.default_currency);
          }
        }}
        onClose={() => setGroupPickerOpen(false)}
      />

      <SelectModal
        visible={currencyPickerOpen}
        title="Select currency"
        options={currencyOptions}
        selectedValue={currency}
        onSelect={setCurrency}
        onClose={() => setCurrencyPickerOpen(false)}
      />

      <SelectModal
        visible={categoryPickerOpen}
        title="Choose category"
        options={categoryOptions}
        selectedValue={category}
        onSelect={(val) => {
          setCategory(val);
          setCategoryOverridden(true);
        }}
        onClose={() => setCategoryPickerOpen(false)}
      />

      <SelectModal
        visible={payerPickerOpen}
        title="Who paid?"
        options={payerOptions}
        selectedValue={multiPayer ? MULTI_PAYER_OPTION_VALUE : singlePayerId}
        onSelect={(val) => {
          if (val === MULTI_PAYER_OPTION_VALUE) {
            setTimeout(openMultiplePayers, 80);
          } else {
            setMultiPayer(false);
            setSinglePayerId(val);
          }
        }}
        onClose={() => setPayerPickerOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  contextIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  amountRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    marginBottom: 14,
  },
  currencyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 13 : 12,
    minHeight: 46,
  },
  amountInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 13 : 10,
    fontSize: 18,
    fontWeight: '700',
    minHeight: 46,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  lockedDate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  splitSentence: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  sentenceText: {
    fontSize: 15,
    fontWeight: '500',
  },
  sentencePill: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  errBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
});
