import { parseAmountToMinor } from './currency';
import type { ExpenseSplit, SplitType } from './types';

export interface SplitComputationResult {
  splits: ExpenseSplit[];
  error: string | null;
}

/**
 * Compute equal split in integer minor units.
 * Any remainder cents/paise are distributed 1 unit at a time to the first N participants
 * so that SUM(owed_minor) === totalMinor strictly.
 */
export function computeEqualSplits(totalMinor: number, userIds: string[]): SplitComputationResult {
  if (totalMinor <= 0) {
    return { splits: [], error: 'Enter an amount greater than 0.' };
  }
  if (userIds.length === 0) {
    return { splits: [], error: 'Select at least one person to split with.' };
  }

  const base = Math.floor(totalMinor / userIds.length);
  const remainder = totalMinor - base * userIds.length;

  const splits: ExpenseSplit[] = userIds.map((user_id, index) => ({
    user_id,
    owed_minor: base + (index < remainder ? 1 : 0),
    split_value: 1,
  }));

  return { splits, error: null };
}

/**
 * Compute exact-amount splits from user-typed decimal strings per user.
 */
export function computeExactSplits(
  totalMinor: number,
  currency: string,
  valuesByUser: Record<string, string>,
  userIds: string[]
): SplitComputationResult {
  if (totalMinor <= 0) {
    return { splits: [], error: 'Enter an amount greater than 0.' };
  }
  if (userIds.length === 0) {
    return { splits: [], error: 'Select at least one person.' };
  }

  const splits: ExpenseSplit[] = [];
  let sum = 0;

  for (const user_id of userIds) {
    const raw = (valuesByUser[user_id] ?? '').trim();
    const minor = raw === '' ? 0 : parseAmountToMinor(raw, currency);
    if (minor === null || minor < 0) {
      return { splits: [], error: 'Invalid exact amount entered.' };
    }
    sum += minor;
    splits.push({ user_id, owed_minor: minor, split_value: minor });
  }

  if (sum !== totalMinor) {
    const diff = totalMinor - sum;
    return {
      splits,
      error:
        diff > 0
          ? `Exact amounts are short by ${Math.abs(diff)} minor units.`
          : `Exact amounts exceed total by ${Math.abs(diff)} minor units.`,
    };
  }

  return { splits, error: null };
}

/**
 * Largest-remainder allocation for proportional weights (percentages or shares).
 * Guarantees SUM(owed_minor) === totalMinor with minimal rounding error.
 */
function allocateByWeights(
  totalMinor: number,
  items: { user_id: string; weight: number }[]
): ExpenseSplit[] {
  const totalWeight = items.reduce((acc, item) => acc + item.weight, 0);
  if (totalWeight <= 0) return [];

  const exactShares = items.map((item, idx) => {
    const raw = (totalMinor * item.weight) / totalWeight;
    const floored = Math.floor(raw);
    return {
      idx,
      user_id: item.user_id,
      weight: item.weight,
      floored,
      fraction: raw - floored,
    };
  });

  const flooredSum = exactShares.reduce((acc, s) => acc + s.floored, 0);
  let remainder = totalMinor - flooredSum;

  const byRemainder = [...exactShares].sort((a, b) => {
    if (b.fraction !== a.fraction) return b.fraction - a.fraction;
    return a.idx - b.idx;
  });

  for (let i = 0; i < remainder; i++) {
    byRemainder[i % byRemainder.length].floored += 1;
  }

  return exactShares.map((s) => ({
    user_id: s.user_id,
    owed_minor: s.floored,
    split_value: s.weight,
  }));
}

/**
 * Compute percentage splits. Values must be >= 0 and sum to 100 (tolerance 0.01).
 */
export function computePercentSplits(
  totalMinor: number,
  valuesByUser: Record<string, string>,
  userIds: string[]
): SplitComputationResult {
  if (totalMinor <= 0) {
    return { splits: [], error: 'Enter an amount greater than 0.' };
  }
  if (userIds.length === 0) {
    return { splits: [], error: 'Select at least one person.' };
  }

  const items: { user_id: string; weight: number }[] = [];
  let sumPct = 0;

  for (const user_id of userIds) {
    const raw = (valuesByUser[user_id] ?? '').trim();
    const num = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(num) || num < 0) {
      return { splits: [], error: 'Percentages must be valid non-negative numbers.' };
    }
    sumPct += num;
    items.push({ user_id, weight: num });
  }

  if (Math.abs(sumPct - 100) > 0.01) {
    return {
      splits: [],
      error: `Percentages must add up to 100% (currently ${sumPct.toFixed(2).replace(/\.00$/, '')}%).`,
    };
  }

  return { splits: allocateByWeights(totalMinor, items), error: null };
}

/**
 * Compute share-based splits (e.g. 2 shares vs 1 share).
 */
export function computeShareSplits(
  totalMinor: number,
  valuesByUser: Record<string, string>,
  userIds: string[]
): SplitComputationResult {
  if (totalMinor <= 0) {
    return { splits: [], error: 'Enter an amount greater than 0.' };
  }
  if (userIds.length === 0) {
    return { splits: [], error: 'Select at least one person.' };
  }

  const items: { user_id: string; weight: number }[] = [];
  let sumShares = 0;

  for (const user_id of userIds) {
    const raw = (valuesByUser[user_id] ?? '').trim();
    const num = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(num) || num < 0) {
      return { splits: [], error: 'Shares must be valid non-negative numbers.' };
    }
    sumShares += num;
    items.push({ user_id, weight: num });
  }

  if (sumShares <= 0) {
    return { splits: [], error: 'Total shares must be greater than 0.' };
  }

  return { splits: allocateByWeights(totalMinor, items), error: null };
}

export function computeSplits(
  splitType: SplitType,
  totalMinor: number,
  currency: string,
  userIds: string[],
  valuesByUser: Record<string, string>
): SplitComputationResult {
  switch (splitType) {
    case 'equal':
      return computeEqualSplits(totalMinor, userIds);
    case 'exact':
      return computeExactSplits(totalMinor, currency, valuesByUser, userIds);
    case 'percent':
      return computePercentSplits(totalMinor, valuesByUser, userIds);
    case 'shares':
      return computeShareSplits(totalMinor, valuesByUser, userIds);
    case 'settlement':
      return computeEqualSplits(totalMinor, userIds.slice(0, 1));
  }
}
