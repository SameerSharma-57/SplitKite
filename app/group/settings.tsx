import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import { SelectModal, type SelectOption } from '@/components/SelectModal';
import { Avatar, Card, Field, PrimaryButton, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  addMemberByEmail,
  archiveGroup,
  deleteGroup,
  fetchExpenses,
  fetchGroup,
  fetchGroupMembers,
  leaveGroup,
  removeGroupMember,
  updateGroupSettings,
} from '@/lib/api';
import { getUserNetByCurrency } from '@/lib/balances';
import { GROUP_TYPES } from '@/lib/categories';
import { SUPPORTED_CURRENCIES, formatMinor } from '@/lib/currency';
import { getFriendlyErrorMessage } from '@/lib/errors';
import type { CurrencyAmount, Expense, Group, GroupMember, GroupType } from '@/lib/types';

type PendingAction =
  | { kind: 'leave' }
  | { kind: 'remove'; member: GroupMember }
  | { kind: 'archive' }
  | { kind: 'delete' }
  | null;

export default function GroupSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useAppTheme();
  const { user } = useAuth();

  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [type, setType] = useState<GroupType>('other');
  const [currency, setCurrency] = useState('INR');
  const [simplifyDebts, setSimplifyDebts] = useState(true);

  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [memberModal, setMemberModal] = useState(false);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberErr, setMemberErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Lifecycle confirmation modal state
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const [g, m, e] = await Promise.all([
        fetchGroup(id),
        fetchGroupMembers(id),
        fetchExpenses({ groupId: id }),
      ]);
      setGroup(g);
      setMembers(m);
      setExpenses(e);
      setName(g.name);
      setType(g.type);
      setCurrency(g.default_currency);
      setSimplifyDebts(g.simplify_debts);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not load group settings.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const currencyOptions: SelectOption[] = useMemo(
    () =>
      SUPPORTED_CURRENCIES.map((c) => ({
        value: c.code,
        label: `${c.code} (${c.symbol.trim()})`,
        subtitle: c.name,
      })),
    []
  );

  const myMember = useMemo(
    () => members.find((m) => m.user_id === user?.id) ?? null,
    [members, user?.id]
  );

  const isAdmin = myMember?.role === 'admin';
  const adminCount = useMemo(
    () => members.filter((m) => m.role === 'admin').length,
    [members]
  );
  const isOnlyAdminWithOthers = isAdmin && adminCount === 1 && members.length > 1;

  const balancesByMember = useMemo(() => {
    const map = new Map<string, CurrencyAmount[]>();
    for (const m of members) {
      const bals = getUserNetByCurrency(expenses, m.user_id);
      if (bals.length > 0) map.set(m.user_id, bals);
    }
    return map;
  }, [members, expenses]);

  const hasAnyUnsettledBalance = balancesByMember.size > 0;
  const myUnsettledBalances = user ? balancesByMember.get(user.id) ?? [] : [];

  function nameOf(m: GroupMember) {
    if (m.user_id === user?.id) return 'You';
    return m.profile?.display_name ?? 'Member';
  }

  function formatBalanceSummary(bals: CurrencyAmount[]): string {
    return bals
      .map((b) =>
        b.amount_minor > 0
          ? `is owed ${formatMinor(b.amount_minor, b.currency)}`
          : `owes ${formatMinor(Math.abs(b.amount_minor), b.currency)}`
      )
      .join(', ');
  }

  async function handleSaveSettings() {
    if (!group) return;
    setError(null);
    setSaveMessage(null);
    if (!name.trim()) {
      setError('Group name cannot be empty.');
      return;
    }

    setSaving(true);
    try {
      const updated = await updateGroupSettings(group.id, {
        name: name.trim(),
        type,
        default_currency: currency,
        simplify_debts: simplifyDebts,
      });
      setGroup(updated);
      setSaveMessage('Group settings saved.');
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not save settings.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleSimplify(val: boolean) {
    if (!group) return;
    setSimplifyDebts(val);
    try {
      const updated = await updateGroupSettings(group.id, { simplify_debts: val });
      setGroup(updated);
    } catch (err) {
      setSimplifyDebts(!val);
      setError(getFriendlyErrorMessage(err, 'Could not update setting.'));
    }
  }

  async function handleCopyInvite() {
    if (!group) return;
    await Clipboard.setStringAsync(group.invite_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleShareInvite() {
    if (!group) return;
    await Share.share({
      message: `Join "${group.name}" on SplitKite using invite code: ${group.invite_code}`,
    });
  }

  async function handleAddMember() {
    if (!group) return;
    setMemberErr(null);
    if (!memberEmail.trim()) {
      setMemberErr('Enter an email address.');
      return;
    }
    setAdding(true);
    try {
      await addMemberByEmail(group.id, memberEmail.trim());
      setMemberEmail('');
      setMemberModal(false);
      await load();
    } catch (err) {
      setMemberErr(getFriendlyErrorMessage(err, 'Could not add member.'));
    } finally {
      setAdding(false);
    }
  }

  function openConfirm(action: PendingAction) {
    setActionErr(null);
    setPendingAction(action);
  }

  async function executePendingAction() {
    if (!group || !pendingAction) return;
    setActionErr(null);
    setActionBusy(true);
    try {
      if (pendingAction.kind === 'remove') {
        await removeGroupMember(group.id, pendingAction.member.user_id);
        setPendingAction(null);
        await load();
        return;
      }

      if (pendingAction.kind === 'leave') {
        if (!user) return;
        await leaveGroup(group.id, user.id);
      } else if (pendingAction.kind === 'archive') {
        await archiveGroup(group.id);
      } else if (pendingAction.kind === 'delete') {
        await deleteGroup(group.id);
      }

      setPendingAction(null);
      router.replace('/(tabs)');
    } catch (err) {
      setActionErr(getFriendlyErrorMessage(err, 'Action failed. Please try again.'));
    } finally {
      setActionBusy(false);
    }
  }

  // Modal copy for the active lifecycle action
  const confirmCopy = useMemo(() => {
    if (!pendingAction || !group) return null;

    if (pendingAction.kind === 'leave') {
      return {
        title: `Leave "${group.name}"?`,
        description:
          'You will lose access to this group and its expenses unless someone invites you back.',
        warning:
          myUnsettledBalances.length > 0
            ? `Unsettled balance: You ${formatBalanceSummary(myUnsettledBalances).replace('is owed', 'are owed').replace('owes', 'owe')}. Settle up first if you want a clean exit.`
            : null,
        confirmLabel: 'Leave group',
        destructive: true,
      };
    }

    if (pendingAction.kind === 'remove') {
      const mName = nameOf(pendingAction.member);
      const mBals = balancesByMember.get(pendingAction.member.user_id) ?? [];
      return {
        title: `Remove ${mName}?`,
        description: `${mName} will be removed from "${group.name}" and will no longer see this group.`,
        warning:
          mBals.length > 0
            ? `Unsettled balance: ${mName} ${formatBalanceSummary(mBals)}. Historical expenses stay, but ${mName} won't be able to view or settle them here.`
            : null,
        confirmLabel: 'Remove member',
        destructive: true,
      };
    }

    if (pendingAction.kind === 'archive') {
      return {
        title: `Archive "${group.name}"?`,
        description:
          'This hides the group from your active Groups list while preserving all past expenses and activity history.',
        warning: hasAnyUnsettledBalance
          ? 'This group still has unsettled balances. Consider settling up before archiving.'
          : null,
        confirmLabel: 'Archive group',
        destructive: false,
      };
    }

    return {
      title: `Delete "${group.name}"?`,
      description:
        'This permanently deletes the group, every expense, settlement, and activity entry inside it. This cannot be undone.',
      warning: hasAnyUnsettledBalance
        ? 'Warning: This group still has unsettled balances! Deleting it removes all debt records permanently.'
        : null,
      confirmLabel: 'Delete permanently',
      destructive: true,
    };
  }, [pendingAction, group, myUnsettledBalances, balancesByMember, hasAnyUnsettledBalance]);

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (!group || group.is_self) {
    return (
      <ScreenScroll>
        <Stack.Screen options={{ title: 'Group settings' }} />
        <Card>
          <Text style={{ color: theme.textMuted, fontSize: 14, lineHeight: 20 }}>
            {group?.is_self
              ? 'Your Self group is private and cannot be edited or shared with other members.'
              : error ?? 'Group not found.'}
          </Text>
          <PrimaryButton
            title="Go back"
            variant="secondary"
            onPress={() => router.back()}
            style={{ marginTop: 14 }}
          />
        </Card>
      </ScreenScroll>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Stack.Screen options={{ title: 'Group settings' }} />

      <ScreenScroll contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Group Info */}
        <Card style={{ marginBottom: 14 }}>
          <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>GROUP DETAILS</Text>

          <Field label="Group name" value={name} onChangeText={setName} />

          <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>Type</Text>
          <View style={styles.typeGrid}>
            {GROUP_TYPES.map((t) => {
              const active = t.id === type;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setType(t.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceAlt,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}>
                  <Ionicons
                    name={t.icon as keyof typeof Ionicons.glyphMap}
                    size={15}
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
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>{currency}</Text>
            <Ionicons name="chevron-down" size={18} color={theme.textMuted} />
          </Pressable>

          <View style={[styles.switchRow, { borderTopColor: theme.border }]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>
                Simplify group debts
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                Minimize the number of transfers needed to settle up
              </Text>
            </View>
            <Switch
              value={simplifyDebts}
              onValueChange={handleToggleSimplify}
              trackColor={{ false: theme.border, true: theme.primary }}
            />
          </View>

          {error ? (
            <Text style={{ color: theme.negative, fontSize: 13, marginBottom: 10 }}>{error}</Text>
          ) : null}
          {saveMessage ? (
            <Text style={{ color: theme.positive, fontSize: 13, marginBottom: 10 }}>
              {saveMessage}
            </Text>
          ) : null}

          <PrimaryButton title="Save changes" onPress={handleSaveSettings} loading={saving} />
        </Card>

        {/* Invite Code */}
        <Card style={{ marginBottom: 14 }}>
          <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>INVITE OTHERS</Text>
          <View style={styles.inviteRow}>
            <View>
              <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                SHAREABLE INVITE CODE
              </Text>
              <Text style={[styles.inviteCode, { color: theme.text }]}>{group.invite_code}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                onPress={handleCopyInvite}
                style={[styles.iconBtn, { backgroundColor: theme.surfaceAlt }]}>
                <Ionicons
                  name={copied ? 'checkmark-outline' : 'copy-outline'}
                  size={18}
                  color={copied ? theme.positive : theme.text}
                />
              </Pressable>
              <Pressable
                onPress={handleShareInvite}
                style={[styles.iconBtn, { backgroundColor: theme.surfaceAlt }]}>
                <Ionicons name="share-social-outline" size={18} color={theme.text} />
              </Pressable>
            </View>
          </View>

          <PrimaryButton
            title="Add member by email"
            icon="person-add-outline"
            variant="secondary"
            onPress={() => {
              setMemberErr(null);
              setMemberModal(true);
            }}
            style={{ marginTop: 14 }}
          />
        </Card>

        {/* Members List */}
        <Card style={{ marginBottom: 14 }}>
          <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
            GROUP MEMBERS ({members.length})
          </Text>
          <View style={{ gap: 12 }}>
            {members.map((m) => {
              const isSelfRow = m.user_id === user?.id;
              const canRemove = isAdmin && !isSelfRow;
              return (
                <View key={m.user_id} style={styles.memberRow}>
                  <Avatar
                    name={m.profile?.display_name ?? '?'}
                    uri={m.profile?.avatar_url}
                    size={38}
                  />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text
                        numberOfLines={1}
                        style={{ color: theme.text, fontSize: 15, fontWeight: '600', flexShrink: 1 }}>
                        {nameOf(m)}
                      </Text>
                      {m.role === 'admin' ? (
                        <View style={[styles.roleBadge, { backgroundColor: theme.primarySoft }]}>
                          <Text style={{ color: theme.primary, fontSize: 10, fontWeight: '700' }}>
                            Admin
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text numberOfLines={1} style={{ color: theme.textMuted, fontSize: 12 }}>
                      {m.profile?.email ?? ''}
                    </Text>
                  </View>
                  {canRemove ? (
                    <Pressable
                      onPress={() => openConfirm({ kind: 'remove', member: m })}
                      style={({ pressed }) => [
                        styles.removePill,
                        {
                          backgroundColor: theme.negativeSoft,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}>
                      <Text style={{ color: theme.negative, fontSize: 12, fontWeight: '700' }}>
                        Remove
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        </Card>

        {/* Danger Zone — Group Lifecycle */}
        <Card style={{ gap: 10 }}>
          <Text style={[styles.sectionLabel, { color: theme.negative, marginBottom: 2 }]}>
            GROUP ACTIONS
          </Text>

          {isOnlyAdminWithOthers ? (
            <View
              style={[
                styles.warningBox,
                { backgroundColor: theme.warningSoft, borderColor: theme.warning },
              ]}>
              <Ionicons name="alert-circle-outline" size={18} color={theme.warning} />
              <Text style={{ flex: 1, color: theme.text, fontSize: 12, lineHeight: 18 }}>
                You are the only admin in this group. Remove other members or archive/delete the
                group instead of leaving.
              </Text>
            </View>
          ) : null}

          <PrimaryButton
            title="Leave group"
            icon="exit-outline"
            variant="secondary"
            disabled={isOnlyAdminWithOthers}
            onPress={() => openConfirm({ kind: 'leave' })}
          />

          {isAdmin ? (
            <>
              <PrimaryButton
                title="Archive group"
                icon="archive-outline"
                variant="secondary"
                onPress={() => openConfirm({ kind: 'archive' })}
              />
              <PrimaryButton
                title="Delete group"
                icon="trash-outline"
                variant="danger"
                onPress={() => openConfirm({ kind: 'delete' })}
              />
            </>
          ) : null}
        </Card>
      </ScreenScroll>

      {/* Currency Dropdown */}
      <SelectModal
        visible={currencyPickerOpen}
        title="Default currency"
        options={currencyOptions}
        selectedValue={currency}
        onSelect={setCurrency}
        onClose={() => setCurrencyPickerOpen(false)}
      />

      {/* Add Member Modal */}
      <Modal
        visible={memberModal}
        transparent
        animationType="slide"
        onRequestClose={() => setMemberModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Add member</Text>
              <Pressable onPress={() => setMemberModal(false)}>
                <Ionicons name="close" size={24} color={theme.textMuted} />
              </Pressable>
            </View>
            <Field
              label="Registered email"
              value={memberEmail}
              onChangeText={setMemberEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="roommate@example.com"
            />
            {memberErr ? (
              <Text style={{ color: theme.negative, fontSize: 13, marginBottom: 10 }}>
                {memberErr}
              </Text>
            ) : null}
            <PrimaryButton title="Add to group" onPress={handleAddMember} loading={adding} />
          </View>
        </View>
      </Modal>

      {/* Lifecycle Confirmation Modal */}
      <Modal
        visible={Boolean(pendingAction && confirmCopy)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!actionBusy) setPendingAction(null);
        }}>
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => {
            if (!actionBusy) setPendingAction(null);
          }}>
          <Pressable
            style={[styles.modalSheet, { backgroundColor: theme.surface }]}
            onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text, flex: 1, paddingRight: 10 }]}>
                {confirmCopy?.title}
              </Text>
              <Pressable
                disabled={actionBusy}
                onPress={() => setPendingAction(null)}
                hitSlop={8}>
                <Ionicons name="close" size={24} color={theme.textMuted} />
              </Pressable>
            </View>

            <Text style={{ color: theme.textMuted, fontSize: 14, lineHeight: 20, marginBottom: 14 }}>
              {confirmCopy?.description}
            </Text>

            {confirmCopy?.warning ? (
              <View
                style={[
                  styles.warningBox,
                  {
                    backgroundColor: theme.warningSoft,
                    borderColor: theme.warning,
                    marginBottom: 14,
                  },
                ]}>
                <Ionicons name="warning-outline" size={18} color={theme.warning} />
                <Text style={{ flex: 1, color: theme.text, fontSize: 13, lineHeight: 19 }}>
                  {confirmCopy.warning}
                </Text>
              </View>
            ) : null}

            {actionErr ? (
              <Text style={{ color: theme.negative, fontSize: 13, marginBottom: 12 }}>
                {actionErr}
              </Text>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton
                title="Cancel"
                variant="secondary"
                disabled={actionBusy}
                onPress={() => setPendingAction(null)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title={confirmCopy?.confirmLabel ?? 'Confirm'}
                variant={confirmCopy?.destructive ? 'danger' : 'primary'}
                loading={actionBusy}
                onPress={executePendingAction}
                style={{ flex: 1.4 }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 12,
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
    marginBottom: 14,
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
    marginBottom: 14,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 14,
    marginBottom: 16,
  },
  inviteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  inviteCode: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginTop: 2,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  roleBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  removePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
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
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
});
