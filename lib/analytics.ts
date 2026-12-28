import { getCategory } from './categories';
import type { Expense } from './types';

export type AnalyticsMode = 'total' | 'share';
export type AnalyticsTimeframe = 'month' | 'all';

export interface CategoryBreakdownItem {
  categoryId: string;
  label: string;
  icon: string;
  color: string;
  amountMinor: number;
  percent: number; // 0..100 rounded to 1 decimal
  count: number;
}

export interface MonthlySummary {
  monthKey: string;
  totalMinor: number;
  prevTotalMinor: number;
  changePct: number | null; // null when previous month had 0 spend
  expenseCount: number;
  dailyAvgMinor: number;
  categories: CategoryBreakdownItem[];
}

export interface GroupBreakdownItem {
  groupId: string | null; // null = Self (1:1)
  name: string;
  isSelf: boolean;
  amountMinor: number;
  percent: number;
  count: number;
}

export interface TopExpenseItem {
  expense: Expense;
  amountMinor: number; // user share or total depending on mode
}

export interface MonthlyPoint {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  totalMinor: number;
  expenseCount: number;
}

export interface CategoryTrendResult {
  points: MonthlyPoint[];
  totalMinor: number;
  avgMinor: number;
  highestPoint: MonthlyPoint | null;
  monthExpenses: Expense[];
}

export interface MemberContribution {
  userId: string;
  paidMinor: number;
  shareMinor: number;
  netMinor: number; // paidMinor - shareMinor
}

export function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function monthKeyOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string, style: 'short' | 'full' = 'full'): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1, 1);
  if (style === 'short') {
    return d.toLocaleString('en-US', { month: 'short' });
  }
  return d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

export function getExpenseSpendAmount(
  expense: Expense,
  userId: string,
  mode: AnalyticsMode
): number {
  if (expense.deleted_at || expense.is_settlement) return 0;
  if (mode === 'total') return expense.amount_minor;
  let share = 0;
  for (const s of expense.splits) {
    if (s.user_id === userId) share += s.owed_minor;
  }
  return share;
}

export function getAvailableCurrencies(
  expenses: Expense[],
  userId: string,
  mode: AnalyticsMode,
  fallbackCurrency = 'INR'
): string[] {
  const totals = new Map<string, number>();
  for (const exp of expenses) {
    const amt = getExpenseSpendAmount(exp, userId, mode);
    if (amt <= 0) continue;
    const cur = exp.currency.toUpperCase();
    totals.set(cur, (totals.get(cur) ?? 0) + amt);
  }
  if (totals.size === 0) return [fallbackCurrency.toUpperCase()];
  // Order by highest total spend descending so the most-used currency comes first
  return Array.from(totals.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([cur]) => cur);
}

function daysInMonth(monthKey: string): number {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const now = new Date();
  if (y === now.getFullYear() && m === now.getMonth() + 1) {
    return Math.max(1, now.getDate());
  }
  return new Date(y, m, 0).getDate();
}

export function computeMonthlySummary(
  expenses: Expense[],
  options: {
    userId: string;
    monthKey: string;
    currency: string;
    mode: AnalyticsMode;
    timeframe?: AnalyticsTimeframe;
  }
): MonthlySummary {
  const { userId, monthKey, currency, mode, timeframe = 'month' } = options;
  const targetCur = currency.toUpperCase();
  const prevKey = shiftMonthKey(monthKey, -1);

  let totalMinor = 0;
  let prevTotalMinor = 0;
  let expenseCount = 0;
  let minDate: string | null = null;
  let maxDate: string | null = null;
  const catTotals = new Map<string, { amount: number; count: number }>();

  for (const exp of expenses) {
    if (exp.currency.toUpperCase() !== targetCur) continue;
    const amt = getExpenseSpendAmount(exp, userId, mode);
    if (amt <= 0) continue;

    const mk = monthKeyOf(exp.expense_date);
    if (timeframe === 'all' || mk === monthKey) {
      totalMinor += amt;
      expenseCount += 1;
      if (!minDate || exp.expense_date < minDate) minDate = exp.expense_date;
      if (!maxDate || exp.expense_date > maxDate) maxDate = exp.expense_date;
      const existing = catTotals.get(exp.category) ?? { amount: 0, count: 0 };
      existing.amount += amt;
      existing.count += 1;
      catTotals.set(exp.category, existing);
    } else if (mk === prevKey) {
      prevTotalMinor += amt;
    }
  }

  let daySpan = 1;
  if (timeframe === 'all') {
    if (minDate && maxDate) {
      const a = new Date(`${minDate}T00:00:00`).getTime();
      const b = new Date(`${maxDate}T00:00:00`).getTime();
      daySpan = Math.max(1, Math.round((b - a) / 86400000) + 1);
    }
  } else {
    daySpan = daysInMonth(monthKey);
  }

  const dailyAvgMinor = totalMinor > 0 ? Math.round(totalMinor / daySpan) : 0;

  const changePct =
    timeframe === 'month' && prevTotalMinor > 0
      ? Math.round(((totalMinor - prevTotalMinor) / prevTotalMinor) * 1000) / 10
      : null;

  const categories: CategoryBreakdownItem[] = Array.from(catTotals.entries())
    .map(([categoryId, data]) => {
      const meta = getCategory(categoryId);
      const percent = totalMinor > 0 ? Math.round((data.amount / totalMinor) * 1000) / 10 : 0;
      return {
        categoryId,
        label: meta.label,
        icon: meta.icon,
        color: meta.color,
        amountMinor: data.amount,
        percent,
        count: data.count,
      };
    })
    .sort((a, b) => b.amountMinor - a.amountMinor);

  return {
    monthKey,
    totalMinor,
    prevTotalMinor,
    changePct,
    expenseCount,
    dailyAvgMinor,
    categories,
  };
}

export function computeGroupBreakdown(
  expenses: Expense[],
  groups: { id: string; name: string; is_self?: boolean }[],
  options: {
    userId: string;
    monthKey: string;
    currency: string;
    mode: AnalyticsMode;
    timeframe?: AnalyticsTimeframe;
  }
): GroupBreakdownItem[] {
  const { userId, monthKey, currency, mode, timeframe = 'month' } = options;
  const targetCur = currency.toUpperCase();
  const groupLookup = new Map(groups.filter((g) => !g.is_self).map((g) => [g.id, g]));
  const selfGroup = groups.find((g) => g.is_self);

  let grandTotal = 0;
  const bucket = new Map<string, { groupId: string | null; amount: number; count: number }>();

  for (const exp of expenses) {
    if (exp.currency.toUpperCase() !== targetCur) continue;
    if (timeframe === 'month' && monthKeyOf(exp.expense_date) !== monthKey) continue;
    const amt = getExpenseSpendAmount(exp, userId, mode);
    if (amt <= 0) continue;

    grandTotal += amt;
    const key = exp.group_id ?? '__SELF__';
    const cur = bucket.get(key) ?? { groupId: exp.group_id, amount: 0, count: 0 };
    cur.amount += amt;
    cur.count += 1;
    bucket.set(key, cur);
  }

  return Array.from(bucket.values())
    .map((entry) => {
      const isSelf = entry.groupId === null;
      const g = entry.groupId ? groupLookup.get(entry.groupId) : undefined;
      return {
        groupId: isSelf ? selfGroup?.id ?? null : entry.groupId,
        name: isSelf ? 'Self (1:1)' : g?.name ?? 'Group',
        isSelf,
        amountMinor: entry.amount,
        percent: grandTotal > 0 ? Math.round((entry.amount / grandTotal) * 1000) / 10 : 0,
        count: entry.count,
      };
    })
    .sort((a, b) => b.amountMinor - a.amountMinor);
}

export function computeTopExpenses(
  expenses: Expense[],
  options: {
    userId: string;
    monthKey: string;
    currency: string;
    mode: AnalyticsMode;
    timeframe?: AnalyticsTimeframe;
    limit?: number;
  }
): TopExpenseItem[] {
  const { userId, monthKey, currency, mode, timeframe = 'month', limit = 3 } = options;
  const targetCur = currency.toUpperCase();
  const rows: TopExpenseItem[] = [];

  for (const exp of expenses) {
    if (exp.currency.toUpperCase() !== targetCur) continue;
    if (timeframe === 'month' && monthKeyOf(exp.expense_date) !== monthKey) continue;
    const amt = getExpenseSpendAmount(exp, userId, mode);
    if (amt <= 0) continue;
    rows.push({ expense: exp, amountMinor: amt });
  }

  return rows.sort((a, b) => b.amountMinor - a.amountMinor).slice(0, limit);
}

export function computeMonthlyTrend(
  expenses: Expense[],
  options: {
    userId: string;
    endMonthKey: string;
    monthsCount: number;
    currency: string;
    mode: AnalyticsMode;
    categoryFilter?: string;
  }
): MonthlyPoint[] {
  const { userId, endMonthKey, monthsCount, currency, mode, categoryFilter } = options;
  const targetCur = currency.toUpperCase();

  const keys: string[] = [];
  for (let i = monthsCount - 1; i >= 0; i--) {
    keys.push(shiftMonthKey(endMonthKey, -i));
  }
  const bucket = new Map<string, { total: number; count: number }>(
    keys.map((k) => [k, { total: 0, count: 0 }])
  );

  for (const exp of expenses) {
    if (exp.currency.toUpperCase() !== targetCur) continue;
    if (categoryFilter && exp.category !== categoryFilter) continue;
    const amt = getExpenseSpendAmount(exp, userId, mode);
    if (amt <= 0) continue;

    const entry = bucket.get(monthKeyOf(exp.expense_date));
    if (entry) {
      entry.total += amt;
      entry.count += 1;
    }
  }

  return keys.map((k) => {
    const entry = bucket.get(k)!;
    return {
      monthKey: k,
      shortLabel: formatMonthLabel(k, 'short'),
      fullLabel: formatMonthLabel(k, 'full'),
      totalMinor: entry.total,
      expenseCount: entry.count,
    };
  });
}

export function computeCategoryTrend(
  expenses: Expense[],
  options: {
    userId: string;
    categoryId: string;
    endMonthKey: string;
    monthsCount: number;
    currency: string;
    mode: AnalyticsMode;
  }
): CategoryTrendResult {
  const points = computeMonthlyTrend(expenses, {
    userId: options.userId,
    endMonthKey: options.endMonthKey,
    monthsCount: options.monthsCount,
    currency: options.currency,
    mode: options.mode,
    categoryFilter: options.categoryId,
  });

  const totalMinor = points.reduce((acc, p) => acc + p.totalMinor, 0);
  const avgMinor = points.length > 0 ? Math.round(totalMinor / points.length) : 0;

  let highestPoint: MonthlyPoint | null = null;
  for (const p of points) {
    if (p.totalMinor > 0 && (!highestPoint || p.totalMinor > highestPoint.totalMinor)) {
      highestPoint = p;
    }
  }

  const targetCur = options.currency.toUpperCase();
  const monthExpenses = expenses.filter(
    (exp) =>
      !exp.deleted_at &&
      !exp.is_settlement &&
      exp.currency.toUpperCase() === targetCur &&
      exp.category === options.categoryId &&
      monthKeyOf(exp.expense_date) === options.endMonthKey &&
      getExpenseSpendAmount(exp, options.userId, options.mode) > 0
  );

  return { points, totalMinor, avgMinor, highestPoint, monthExpenses };
}

export function computeMemberContributions(
  expenses: Expense[],
  options: {
    monthKey: string;
    currency: string;
    timeframe?: AnalyticsTimeframe;
  }
): MemberContribution[] {
  const { monthKey, currency, timeframe = 'month' } = options;
  const targetCur = currency.toUpperCase();
  const map = new Map<string, { paid: number; share: number }>();

  const ensure = (id: string) => {
    let e = map.get(id);
    if (!e) {
      e = { paid: 0, share: 0 };
      map.set(id, e);
    }
    return e;
  };

  for (const exp of expenses) {
    if (exp.deleted_at || exp.is_settlement) continue;
    if (exp.currency.toUpperCase() !== targetCur) continue;
    if (timeframe === 'month' && monthKeyOf(exp.expense_date) !== monthKey) continue;

    for (const p of exp.payers) {
      if (p.paid_minor > 0) ensure(p.user_id).paid += p.paid_minor;
    }
    for (const s of exp.splits) {
      if (s.owed_minor > 0) ensure(s.user_id).share += s.owed_minor;
    }
  }

  return Array.from(map.entries())
    .map(([userId, data]) => ({
      userId,
      paidMinor: data.paid,
      shareMinor: data.share,
      netMinor: data.paid - data.share,
    }))
    .sort((a, b) => b.paidMinor - a.paidMinor || b.shareMinor - a.shareMinor);
}
