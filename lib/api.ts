import { toAppError } from './errors';
import { supabase } from './supabase';
import type {
  ActivityLogEntry,
  Expense,
  ExpensePayer,
  ExpenseSplit,
  Group,
  GroupMember,
  GroupType,
  Profile,
  SplitType,
} from './types';

function unwrap<T>(data: T | null, error: unknown, fallbackMsg: string): T {
  if (error) throw toAppError(error, fallbackMsg);
  if (data === null || data === undefined) throw toAppError(null, fallbackMsg);
  return data;
}

export async function fetchMyProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw toAppError(error, 'Could not load profile.');
  return data as Profile | null;
}

export async function updateMyProfile(
  userId: string,
  updates: Partial<Pick<Profile, 'display_name' | 'default_currency'>>
): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select('*')
    .single();
  return unwrap(data as Profile | null, error, 'Could not update profile.');
}

export async function fetchGroups(): Promise<Group[]> {
  const { data, error } = await supabase
    .from('groups')
    .select('*')
    .is('archived_at', null)
    .order('created_at', { ascending: false });
  if (error) throw toAppError(error, 'Could not load groups.');
  return (data ?? []) as Group[];
}

export async function fetchGroup(groupId: string): Promise<Group> {
  const { data, error } = await supabase
    .from('groups')
    .select('*')
    .eq('id', groupId)
    .single();
  return unwrap(data as Group | null, error, 'Group not found.');
}

export async function updateGroupSettings(
  groupId: string,
  updates: Partial<Pick<Group, 'name' | 'type' | 'default_currency' | 'simplify_debts'>>
): Promise<Group> {
  const { data, error } = await supabase
    .from('groups')
    .update(updates)
    .eq('id', groupId)
    .select('*')
    .single();
  return unwrap(data as Group | null, error, 'Could not update group.');
}

export async function createGroup(params: {
  name: string;
  type: GroupType;
  defaultCurrency: string;
  simplifyDebts?: boolean;
}): Promise<Group> {
  const { data, error } = await supabase.rpc('create_group', {
    p_name: params.name,
    p_type: params.type,
    p_default_currency: params.defaultCurrency,
    p_simplify_debts: params.simplifyDebts ?? true,
  });
  return unwrap(data as Group | null, error, 'Could not create group.');
}

export async function joinGroupByInviteCode(code: string): Promise<Group> {
  const { data, error } = await supabase.rpc('join_group_by_invite_code', {
    p_invite_code: code.trim().toUpperCase(),
  });
  return unwrap(data as Group | null, error, 'Could not join group.');
}

export async function fetchGroupMembers(groupId: string): Promise<GroupMember[]> {
  const { data, error } = await supabase
    .from('group_members')
    .select('group_id, user_id, role, joined_at, profile:profiles(*)')
    .eq('group_id', groupId)
    .order('joined_at', { ascending: true });
  if (error) throw toAppError(error, 'Could not load group members.');

  return (data ?? []).map((row: Record<string, unknown>) => ({
    group_id: row.group_id as string,
    user_id: row.user_id as string,
    role: row.role as 'admin' | 'member',
    joined_at: row.joined_at as string,
    profile: (Array.isArray(row.profile) ? row.profile[0] : row.profile) as Profile | undefined,
  }));
}

export async function addMemberByEmail(groupId: string, email: string): Promise<Profile> {
  const { data, error } = await supabase.rpc('add_member_by_email', {
    p_group_id: groupId,
    p_email: email.trim().toLowerCase(),
  });
  return unwrap(data as Profile | null, error, 'Could not add member.');
}

export async function removeGroupMember(groupId: string, memberUserId: string): Promise<void> {
  const { error } = await supabase
    .from('group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', memberUserId);
  if (error) throw toAppError(error, 'Could not update group member.');
}

export async function leaveGroup(groupId: string, userId: string): Promise<void> {
  return removeGroupMember(groupId, userId);
}

export async function archiveGroup(groupId: string): Promise<Group> {
  const { data, error } = await supabase
    .from('groups')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', groupId)
    .select('*')
    .single();
  return unwrap(data as Group | null, error, 'Could not archive group.');
}

export async function deleteGroup(groupId: string): Promise<void> {
  const { error } = await supabase.from('groups').delete().eq('id', groupId);
  if (error) throw toAppError(error, 'Could not delete group.');
}

export async function addFriendByEmail(email: string): Promise<Profile> {
  const { data, error } = await supabase.rpc('add_friend_by_email', {
    p_email: email.trim().toLowerCase(),
  });
  return unwrap(data as Profile | null, error, 'Could not add friend.');
}

export async function fetchFriends(myUserId: string): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('friendships')
    .select('user_a, user_b')
    .or(`user_a.eq.${myUserId},user_b.eq.${myUserId}`);
  if (error) throw toAppError(error, 'Could not load friends.');

  const ids = (data ?? []).map((row: { user_a: string; user_b: string }) =>
    row.user_a === myUserId ? row.user_b : row.user_a
  );
  if (ids.length === 0) return [];

  const { data: profiles, error: pErr } = await supabase
    .from('profiles')
    .select('*')
    .in('id', ids)
    .order('display_name', { ascending: true });
  if (pErr) throw toAppError(pErr, 'Could not load friend profiles.');
  return (profiles ?? []) as Profile[];
}

export async function fetchExpenses(options?: {
  groupId?: string;
  nonGroupOnly?: boolean;
  includeDeleted?: boolean;
}): Promise<Expense[]> {
  let query = supabase
    .from('expenses')
    .select(
      '*, payers:expense_payers(id, expense_id, user_id, paid_minor), splits:expense_splits(id, expense_id, user_id, owed_minor, split_value)'
    )
    .order('expense_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (options?.nonGroupOnly) {
    query = query.is('group_id', null);
  } else if (options?.groupId) {
    query = query.eq('group_id', options.groupId);
  }
  if (!options?.includeDeleted) {
    query = query.is('deleted_at', null);
  }

  const { data, error } = await query;
  if (error) throw toAppError(error, 'Could not load expenses.');

  return (data ?? []).map(normalizeExpense);
}

export async function fetchExpense(expenseId: string): Promise<Expense> {
  const { data, error } = await supabase
    .from('expenses')
    .select(
      '*, payers:expense_payers(id, expense_id, user_id, paid_minor), splits:expense_splits(id, expense_id, user_id, owed_minor, split_value)'
    )
    .eq('id', expenseId)
    .single();
  return normalizeExpense(unwrap(data, error, 'Expense not found.'));
}

function normalizeExpense(row: Record<string, unknown>): Expense {
  const payers = ((row.payers as Record<string, unknown>[]) ?? []).map((p) => ({
    id: p.id as string | undefined,
    expense_id: p.expense_id as string | undefined,
    user_id: p.user_id as string,
    paid_minor: Number(p.paid_minor),
  }));
  const splits = ((row.splits as Record<string, unknown>[]) ?? []).map((s) => ({
    id: s.id as string | undefined,
    expense_id: s.expense_id as string | undefined,
    user_id: s.user_id as string,
    owed_minor: Number(s.owed_minor),
    split_value: s.split_value == null ? null : Number(s.split_value),
  }));

  return {
    id: row.id as string,
    group_id: (row.group_id as string | null) ?? null,
    description: row.description as string,
    amount_minor: Number(row.amount_minor),
    currency: (row.currency as string).trim().toUpperCase(),
    category: row.category as string,
    split_type: row.split_type as SplitType,
    expense_date: row.expense_date as string,
    notes: (row.notes as string | null) ?? null,
    is_settlement: Boolean(row.is_settlement),
    created_by: row.created_by as string,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    deleted_at: (row.deleted_at as string | null) ?? null,
    payers,
    splits,
  };
}

export async function saveExpense(params: {
  expenseId?: string | null;
  groupId: string | null;
  description: string;
  amountMinor: number;
  currency: string;
  category: string;
  splitType: SplitType;
  expenseDate: string;
  notes?: string | null;
  isSettlement?: boolean;
  payers: ExpensePayer[];
  splits: ExpenseSplit[];
}): Promise<Expense> {
  const { data, error } = await supabase.rpc('save_expense', {
    p_expense_id: params.expenseId ?? null,
    p_group_id: params.groupId,
    p_description: params.description.trim(),
    p_amount_minor: Math.round(params.amountMinor),
    p_currency: params.currency.toUpperCase(),
    p_category: params.category,
    p_split_type: params.splitType,
    p_expense_date: params.expenseDate,
    p_notes: params.notes ?? null,
    p_is_settlement: params.isSettlement ?? false,
    p_payers: params.payers.map((p) => ({
      user_id: p.user_id,
      paid_minor: Math.round(p.paid_minor),
    })),
    p_splits: params.splits.map((s) => ({
      user_id: s.user_id,
      owed_minor: Math.round(s.owed_minor),
      split_value: s.split_value ?? null,
    })),
  });
  const saved = unwrap(data as Record<string, unknown> | null, error, 'Could not save expense.');
  return {
    ...normalizeExpense(saved),
    payers: params.payers,
    splits: params.splits,
  };
}

export async function softDeleteExpense(expenseId: string): Promise<void> {
  const { error } = await supabase.rpc('soft_delete_expense', {
    p_expense_id: expenseId,
  });
  if (error) throw toAppError(error, 'Could not delete expense.');
}

export async function restoreExpense(expenseId: string): Promise<void> {
  const { error } = await supabase.rpc('restore_expense', {
    p_expense_id: expenseId,
  });
  if (error) throw toAppError(error, 'Could not restore expense.');
}

export async function fetchProfilesByIds(ids: string[]): Promise<Record<string, Profile>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return {};
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .in('id', unique);
  if (error) throw toAppError(error, 'Could not load profiles.');
  const map: Record<string, Profile> = {};
  for (const row of (data ?? []) as Profile[]) {
    map[row.id] = row;
  }
  return map;
}

export interface FetchActivityOptions {
  limit?: number;
  groupId?: string;
  nonGroupOnly?: boolean;
}

export async function fetchActivity(
  limitOrOptions: number | FetchActivityOptions = 50
): Promise<ActivityLogEntry[]> {
  const opts: FetchActivityOptions =
    typeof limitOrOptions === 'number' ? { limit: limitOrOptions } : limitOrOptions;
  const limit = opts.limit ?? 50;

  let query = supabase
    .from('activity_log')
    .select('*, actor:profiles(*), group:groups(id, name)')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (opts.nonGroupOnly) {
    query = query.is('group_id', null);
  } else if (opts.groupId) {
    query = query.eq('group_id', opts.groupId);
  }

  const { data, error } = await query;
  if (error) throw toAppError(error, 'Could not load activity.');

  return (data ?? []).map((row: Record<string, unknown>) => ({
    id: row.id as string,
    group_id: (row.group_id as string | null) ?? null,
    expense_id: (row.expense_id as string | null) ?? null,
    actor_id: row.actor_id as string,
    action: row.action as ActivityLogEntry['action'],
    summary: row.summary as string,
    metadata: (row.metadata as ActivityLogEntry['metadata']) ?? {},
    created_at: row.created_at as string,
    actor: (Array.isArray(row.actor) ? row.actor[0] : row.actor) as Profile | undefined,
    group: (Array.isArray(row.group) ? row.group[0] : row.group) as
      | Pick<Group, 'id' | 'name'>
      | null
      | undefined,
  }));
}
