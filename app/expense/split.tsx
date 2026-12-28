import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, EmptyState, PrimaryButton } from '@/components/ui';
import { MAX_WEB_WIDTH, useAppTheme } from '@/constants/Theme';
import { formatMinor, getCurrencyInfo, parseAmountToMinor } from '@/lib/currency';
import { commitSplitDraft, getSplitDraft } from '@/lib/expenseDraft';
import { computeSplits } from '@/lib/splits';
import type { SplitType } from '@/lib/types';

type EditableSplitType = Exclude<SplitType, 'settlement'>;

const SPLIT_MODES: { id: EditableSplitType; shortLabel: string; heading: string; subtitle: string }[] = [
  {
    id: 'equal',
    shortLabel: '=',
    heading: 'Split equally',
    subtitle: 'Select which people owe an equal share.',
  },
  {
    id: 'exact',
    shortLabel: '1.23',
    heading: 'Split by exact amounts',
    subtitle: 'Specify exactly how much each person owes.',
  },
  {
    id: 'percent',
    shortLabel: '%',
    heading: 'Split by percentages',
    subtitle: 'Enter the percentage share for each person.',
  },
  {
    id: 'shares',
    shortLabel: 'Shares',
    heading: 'Split by shares',
    subtitle: 'Great for proportional splits (e.g. 2 shares vs 1 share).',
  },
];

export default function AdjustSplitScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const draft = getSplitDraft();

  const [splitType, setSplitType] = useState<EditableSplitType>(draft?.splitType ?? 'equal');
  const [includedIds, setIncludedIds] = useState<string[]>(draft?.includedIds ?? []);
  const [splitInputs, setSplitInputs] = useState<Record<string, string>>(draft?.splitInputs ?? {});

  if (!draft) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, justifyContent: 'center' }}>
        <Stack.Screen options={{ title: 'Adjust split' }} />
        <EmptyState
          icon="calculator-outline"
          title="No expense selected"
          subtitle="Open this screen from Add Expense to customize how the bill is split."
          actionTitle="Go back"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const { amountMinor, currency, participants, currentUserId } = draft;
  const currencyInfo = getCurrencyInfo(currency);
  const activeMode = SPLIT_MODES.find((m) => m.id === splitType) ?? SPLIT_MODES[0];

  const allSelected =
    participants.length > 0 && participants.every((p) => includedIds.includes(p.id));

  const effectiveUserIds = useMemo(() => {
    if (splitType === 'equal') return includedIds;
    return participants.map((p) => p.id);
  }, [splitType, includedIds, participants]);

  const splitResult = useMemo(
    () => computeSplits(splitType, amountMinor, currency, effectiveUserIds, splitInputs),
    [splitType, amountMinor, currency, effectiveUserIds, splitInputs]
  );

  const summary = useMemo(() => {
    if (splitType === 'equal') {
      const count = includedIds.length;
      const perPerson = count > 0 && amountMinor > 0 ? Math.round(amountMinor / count) : 0;
      return {
        primary: count > 0 ? `${formatMinor(perPerson, currency)} / person` : 'No one selected',
        secondary: `${count} ${count === 1 ? 'person' : 'people'}`,
        valid: count > 0,
      };
    }

    if (splitType === 'exact') {
      let entered = 0;
      for (const p of participants) {
        const raw = (splitInputs[p.id] ?? '').trim();
        if (!raw) continue;
        const m = parseAmountToMinor(raw, currency);
        if (m !== null) entered += m;
      }
      const diff = amountMinor - entered;
      return {
        primary: `${formatMinor(entered, currency)} of ${formatMinor(amountMinor, currency)}`,
        secondary:
          diff === 0
            ? 'All matched!'
            : diff > 0
              ? `${formatMinor(diff, currency)} left`
              : `${formatMinor(Math.abs(diff), currency)} over`,
        valid: splitResult.error === null,
      };
    }

    if (splitType === 'percent') {
      let sum = 0;
      for (const p of participants) {
        const n = Number((splitInputs[p.id] ?? '').trim() || '0');
        if (Number.isFinite(n) && n >= 0) sum += n;
      }
      const diff = 100 - sum;
      return {
        primary: `${sum.toFixed(2).replace(/\.00$/, '')}% of 100%`,
        secondary:
          Math.abs(diff) <= 0.01
            ? 'All matched!'
            : diff > 0
              ? `${diff.toFixed(2).replace(/\.00$/, '')}% left`
              : `${Math.abs(diff).toFixed(2).replace(/\.00$/, '')}% over`,
        valid: splitResult.error === null,
      };
    }

    // shares
    let totalShares = 0;
    for (const p of participants) {
      const n = Number((splitInputs[p.id] ?? '').trim() || '0');
      if (Number.isFinite(n) && n >= 0) totalShares += n;
    }
    return {
      primary: `Total shares: ${totalShares.toFixed(2).replace(/\.00$/, '')}`,
      secondary: totalShares > 0 ? 'Proportional split' : 'Enter at least 1 share',
      valid: splitResult.error === null,
    };
  }, [splitType, includedIds, amountMinor, currency, participants, splitInputs, splitResult.error]);

  function nameOf(id: string) {
    if (id === currentUserId) return 'You';
    return participants.find((p) => p.id === id)?.display_name ?? 'Member';
  }

  function togglePerson(id: string) {
    setIncludedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAll() {
    setIncludedIds(allSelected ? [] : participants.map((p) => p.id));
  }

  function handleDone() {
    const nextIncluded =
      splitType === 'equal'
        ? includedIds
        : participants
            .filter((p) => {
              const raw = (splitInputs[p.id] ?? '').trim();
              return raw !== '' && Number(raw) > 0;
            })
            .map((p) => p.id);

    commitSplitDraft({
      splitType,
      includedIds: nextIncluded.length > 0 ? nextIncluded : participants.map((p) => p.id),
      splitInputs,
    });
    router.back();
  }

  const canApply = amountMinor <= 0 ? true : summary.valid;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          title: 'Adjust split',
          headerRight: () => (
            <Pressable
              onPress={handleDone}
              disabled={!canApply}
              hitSlop={10}
              style={{ opacity: canApply ? 1 : 0.4, paddingRight: 4 }}>
              <Text style={{ color: theme.primary, fontSize: 16, fontWeight: '800' }}>Done</Text>
            </Pressable>
          ),
        }}
      />

      {/* Mode Tabs */}
      <View
        style={[
          styles.tabBarWrap,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
        ]}>
        <View style={styles.webInner}>
          <View style={styles.tabRow}>
            {SPLIT_MODES.map((m) => {
              const active = splitType === m.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => setSplitType(m.id)}
                  style={[
                    styles.tabBtn,
                    {
                      borderBottomColor: active ? theme.primary : 'transparent',
                    },
                  ]}>
                  <Text
                    style={{
                      color: active ? theme.primary : theme.textMuted,
                      fontWeight: active ? '800' : '600',
                      fontSize: 14,
                    }}>
                    {m.shortLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}>
        <View style={styles.webInner}>
          <View style={styles.headingBox}>
            <Text style={[styles.heading, { color: theme.text }]}>{activeMode.heading}</Text>
            <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>
              {activeMode.subtitle}
            </Text>
          </View>

          {amountMinor <= 0 ? (
            <View style={[styles.noticeBanner, { backgroundColor: theme.warningSoft }]}>
              <Ionicons name="information-circle-outline" size={18} color={theme.warning} />
              <Text style={{ flex: 1, color: theme.warning, fontSize: 13 }}>
                Enter an amount on the previous screen to see exact per-person totals.
              </Text>
            </View>
          ) : null}

          <View
            style={[
              styles.listCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}>
            {participants.map((p, idx) => {
              const included = includedIds.includes(p.id);
              const computed = splitResult.splits.find((s) => s.user_id === p.id);
              const isLast = idx === participants.length - 1;

              return (
                <View
                  key={p.id}
                  style={[
                    styles.personRow,
                    !isLast && { borderBottomWidth: 1, borderBottomColor: theme.border },
                  ]}>
                  <Avatar name={p.display_name} uri={p.avatar_url} size={40} />

                  <Pressable
                    disabled={splitType !== 'equal'}
                    onPress={() => togglePerson(p.id)}
                    style={{ flex: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.personName,
                        { color: splitType === 'equal' && !included ? theme.textMuted : theme.text },
                      ]}>
                      {nameOf(p.id)}
                    </Text>
                    {splitType === 'percent' || splitType === 'shares' ? (
                      <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                        {computed && amountMinor > 0
                          ? formatMinor(computed.owed_minor, currency)
                          : formatMinor(0, currency)}
                      </Text>
                    ) : null}
                  </Pressable>

                  {splitType === 'equal' ? (
                    <Pressable
                      onPress={() => togglePerson(p.id)}
                      hitSlop={10}
                      style={styles.equalRight}>
                      {amountMinor > 0 && included && computed ? (
                        <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                          {formatMinor(computed.owed_minor, currency)}
                        </Text>
                      ) : null}
                      <Ionicons
                        name={included ? 'checkbox' : 'square-outline'}
                        size={26}
                        color={included ? theme.primary : theme.textMuted}
                      />
                    </Pressable>
                  ) : (
                    <View
                      style={[
                        styles.inputWrap,
                        { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                      ]}>
                      {splitType === 'exact' ? (
                        <Text style={{ color: theme.textMuted, fontWeight: '700', fontSize: 14 }}>
                          {currencyInfo.symbol.trim()}
                        </Text>
                      ) : null}
                      <TextInput
                        value={splitInputs[p.id] ?? ''}
                        onChangeText={(val) =>
                          setSplitInputs((prev) => ({ ...prev, [p.id]: val }))
                        }
                        keyboardType="decimal-pad"
                        placeholder={splitType === 'exact' ? '0.00' : '0'}
                        placeholderTextColor={theme.textMuted}
                        style={[styles.numInput, { color: theme.text }]}
                      />
                      {splitType === 'percent' ? (
                        <Text style={{ color: theme.textMuted, fontWeight: '700', fontSize: 14 }}>
                          %
                        </Text>
                      ) : splitType === 'shares' ? (
                        <Text style={{ color: theme.textMuted, fontWeight: '600', fontSize: 12 }}>
                          sh
                        </Text>
                      ) : null}
                    </View>
                  )}
                </View>
              );
            })}
          </View>

          {splitType === 'equal' ? (
            <Pressable onPress={toggleAll} style={styles.selectAllRow}>
              <Text style={{ color: theme.textMuted, fontSize: 14, fontWeight: '600' }}>
                {allSelected ? 'Deselect all' : 'Select all'}
              </Text>
              <Ionicons
                name={allSelected ? 'checkbox' : 'square-outline'}
                size={22}
                color={allSelected ? theme.primary : theme.textMuted}
              />
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      {/* Sticky Footer Summary */}
      <View
        style={[
          styles.footer,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            paddingBottom: Math.max(16, insets.bottom + 10),
          },
        ]}>
        <View style={styles.webInner}>
          <View style={styles.footerInfo}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.footerPrimary, { color: theme.text }]}>{summary.primary}</Text>
              <Text
                style={{
                  color:
                    amountMinor <= 0 || summary.valid ? theme.positive : theme.negative,
                  fontSize: 13,
                  fontWeight: '700',
                  marginTop: 2,
                }}>
                {summary.secondary}
              </Text>
            </View>
            <PrimaryButton
              title="Apply"
              onPress={handleDone}
              disabled={!canApply}
              style={{ minWidth: 112 }}
            />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  webInner: {
    width: '100%',
    maxWidth: MAX_WEB_WIDTH,
    alignSelf: 'center',
  },
  tabBarWrap: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
  },
  tabRow: {
    flexDirection: 'row',
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 3,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  headingBox: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 18,
  },
  heading: {
    fontSize: 19,
    fontWeight: '800',
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  listCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
  },
  personName: {
    fontSize: 16,
    fontWeight: '600',
  },
  equalRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 44,
    minWidth: 108,
    justifyContent: 'flex-end',
  },
  numInput: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'right',
    minWidth: 56,
    paddingVertical: 0,
  },
  selectAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  footerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  footerPrimary: {
    fontSize: 16,
    fontWeight: '800',
  },
});
