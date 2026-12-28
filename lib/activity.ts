import Ionicons from '@expo/vector-icons/Ionicons';

import type { ActivityAction } from './types';

export type ActionFilter = 'all' | 'expenses' | 'settlements' | 'deleted' | 'groups';
export type ActorFilter = 'all' | 'me' | 'others';
export type ActivityDateFilter = 'all' | 'today' | 'last_7_days' | 'this_month';

export const ACTION_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'expenses', label: 'Expenses' },
  { value: 'settlements', label: 'Settlements' },
  { value: 'deleted', label: 'Deleted / Restored' },
  { value: 'groups', label: 'Groups & Members' },
];

export const ACTOR_OPTIONS = [
  { value: 'all', label: 'Anyone' },
  { value: 'me', label: 'By me' },
  { value: 'others', label: 'By others' },
];

export const ACTIVITY_DATE_OPTIONS = [
  { value: 'all', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: 'last_7_days', label: 'Last 7 days' },
  { value: 'this_month', label: 'This month' },
];

export function iconForAction(action: ActivityAction): {
  icon: keyof typeof Ionicons.glyphMap;
  tint: 'primary' | 'positive' | 'negative' | 'warning';
} {
  switch (action) {
    case 'settlement_recorded':
      return { icon: 'checkmark-done-outline', tint: 'positive' };
    case 'expense_deleted':
      return { icon: 'trash-outline', tint: 'negative' };
    case 'expense_updated':
      return { icon: 'create-outline', tint: 'warning' };
    case 'expense_restored':
      return { icon: 'refresh-outline', tint: 'positive' };
    case 'group_created':
      return { icon: 'people-outline', tint: 'primary' };
    case 'member_added':
    case 'member_joined':
      return { icon: 'person-add-outline', tint: 'primary' };
    default:
      return { icon: 'receipt-outline', tint: 'primary' };
  }
}

export function formatRelative(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function matchesAction(action: ActivityAction, filter: ActionFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'expenses') {
    return action === 'expense_created' || action === 'expense_updated';
  }
  if (filter === 'settlements') {
    return action === 'settlement_recorded';
  }
  if (filter === 'deleted') {
    return action === 'expense_deleted' || action === 'expense_restored';
  }
  return action === 'group_created' || action === 'member_added' || action === 'member_joined';
}

export function matchesActivityDate(iso: string, filter: ActivityDateFilter): boolean {
  if (filter === 'all') return true;
  const ts = new Date(iso).getTime();
  const now = new Date();
  if (filter === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return ts >= start;
  }
  if (filter === 'last_7_days') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
    return ts >= start;
  }
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  return ts >= start;
}
