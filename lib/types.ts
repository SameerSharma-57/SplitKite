export type GroupType = 'home' | 'trip' | 'couple' | 'other';
export type SplitType = 'equal' | 'exact' | 'percent' | 'shares' | 'settlement';
export type ActivityAction =
  | 'group_created'
  | 'member_added'
  | 'member_joined'
  | 'expense_created'
  | 'expense_updated'
  | 'expense_deleted'
  | 'expense_restored'
  | 'settlement_recorded';

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  default_currency: string;
  avatar_url: string | null;
  created_at: string;
}

export interface Group {
  id: string;
  name: string;
  type: GroupType;
  default_currency: string;
  simplify_debts: boolean;
  is_self?: boolean;
  invite_code: string;
  created_by: string;
  created_at: string;
  archived_at: string | null;
}

export interface GroupMember {
  group_id: string;
  user_id: string;
  role: 'admin' | 'member';
  joined_at: string;
  profile?: Profile;
}

export interface ExpensePayer {
  id?: string;
  expense_id?: string;
  user_id: string;
  paid_minor: number;
}

export interface ExpenseSplit {
  id?: string;
  expense_id?: string;
  user_id: string;
  owed_minor: number;
  split_value?: number | null;
}

export interface Expense {
  id: string;
  group_id: string | null;
  description: string;
  amount_minor: number;
  currency: string;
  category: string;
  split_type: SplitType;
  expense_date: string;
  notes: string | null;
  is_settlement: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  payers: ExpensePayer[];
  splits: ExpenseSplit[];
}

export interface ActivityLogEntry {
  id: string;
  group_id: string | null;
  expense_id: string | null;
  actor_id: string;
  action: ActivityAction;
  summary: string;
  metadata: {
    amount_minor?: number;
    currency?: string;
    [key: string]: unknown;
  };
  created_at: string;
  actor?: Profile;
  group?: Pick<Group, 'id' | 'name'> | null;
}

export interface DebtEdge {
  from: string; // debtor (owes money)
  to: string; // creditor (is owed money)
  currency: string;
  amount_minor: number;
}

export interface CurrencyAmount {
  currency: string;
  amount_minor: number;
}
