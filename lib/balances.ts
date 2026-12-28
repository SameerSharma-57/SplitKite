import type { CurrencyAmount, DebtEdge, Expense } from './types';

/**
 * Compute per-currency net balance for every user across a set of expenses.
 * Positive balance = others owe this user money.
 * Negative balance = this user owes others money.
 * Soft-deleted expenses are ignored.
 */
export function computeNetBalances(expenses: Expense[]): Map<string, Map<string, number>> {
  // currency -> (userId -> net minor amount)
  const byCurrency = new Map<string, Map<string, number>>();

  const add = (currency: string, userId: string, delta: number) => {
    if (delta === 0) return;
    let map = byCurrency.get(currency);
    if (!map) {
      map = new Map<string, number>();
      byCurrency.set(currency, map);
    }
    map.set(userId, (map.get(userId) ?? 0) + delta);
  };

  for (const exp of expenses) {
    if (exp.deleted_at) continue;
    const cur = exp.currency.toUpperCase();
    for (const payer of exp.payers) {
      add(cur, payer.user_id, payer.paid_minor);
    }
    for (const split of exp.splits) {
      add(cur, split.user_id, -split.owed_minor);
    }
  }

  return byCurrency;
}

/**
 * Compute raw pairwise debts per currency (without cross-person simplification).
 * Each edge means `from` owes `to` `amount_minor` in `currency`.
 */
export function computePairwiseDebts(expenses: Expense[]): DebtEdge[] {
  // currency -> ("userA|userB" where userA < userB -> signed amount userA owes userB)
  const pairMaps = new Map<string, Map<string, number>>();

  const recordOwe = (currency: string, debtor: string, creditor: string, amount: number) => {
    if (debtor === creditor || amount <= 0) return;
    let map = pairMaps.get(currency);
    if (!map) {
      map = new Map<string, number>();
      pairMaps.set(currency, map);
    }
    const [a, b] = debtor < creditor ? [debtor, creditor] : [creditor, debtor];
    const key = `${a}|${b}`;
    const signed = debtor === a ? amount : -amount;
    map.set(key, (map.get(key) ?? 0) + signed);
  };

  for (const exp of expenses) {
    if (exp.deleted_at) continue;
    const cur = exp.currency.toUpperCase();

    // Compute per-user net inside this single expense so multi-payer expenses distribute cleanly
    const net = new Map<string, number>();
    for (const p of exp.payers) {
      net.set(p.user_id, (net.get(p.user_id) ?? 0) + p.paid_minor);
    }
    for (const s of exp.splits) {
      net.set(s.user_id, (net.get(s.user_id) ?? 0) - s.owed_minor);
    }

    const debtors: { id: string; amt: number }[] = [];
    const creditors: { id: string; amt: number }[] = [];
    for (const [id, val] of net.entries()) {
      if (val < 0) debtors.push({ id, amt: -val });
      else if (val > 0) creditors.push({ id, amt: val });
    }

    debtors.sort((a, b) => a.id.localeCompare(b.id));
    creditors.sort((a, b) => a.id.localeCompare(b.id));

    let di = 0;
    let ci = 0;
    while (di < debtors.length && ci < creditors.length) {
      const transfer = Math.min(debtors[di].amt, creditors[ci].amt);
      recordOwe(cur, debtors[di].id, creditors[ci].id, transfer);
      debtors[di].amt -= transfer;
      creditors[ci].amt -= transfer;
      if (debtors[di].amt === 0) di++;
      if (creditors[ci].amt === 0) ci++;
    }
  }

  const edges: DebtEdge[] = [];
  for (const [currency, map] of pairMaps.entries()) {
    for (const [key, signed] of map.entries()) {
      if (signed === 0) continue;
      const [a, b] = key.split('|');
      edges.push(
        signed > 0
          ? { from: a, to: b, currency, amount_minor: signed }
          : { from: b, to: a, currency, amount_minor: -signed }
      );
    }
  }

  return edges.sort((x, y) => y.amount_minor - x.amount_minor);
}

/**
 * Greedy min-cash-flow debt simplification per currency.
 * Minimizes the number of transactions needed to settle all group balances.
 */
export function simplifyDebts(expenses: Expense[]): DebtEdge[] {
  const byCurrency = computeNetBalances(expenses);
  const edges: DebtEdge[] = [];

  for (const [currency, userMap] of byCurrency.entries()) {
    const debtors: { id: string; amt: number }[] = [];
    const creditors: { id: string; amt: number }[] = [];

    for (const [id, net] of userMap.entries()) {
      if (net < 0) debtors.push({ id, amt: -net });
      else if (net > 0) creditors.push({ id, amt: net });
    }

    while (debtors.length > 0 && creditors.length > 0) {
      debtors.sort((a, b) => b.amt - a.amt || a.id.localeCompare(b.id));
      creditors.sort((a, b) => b.amt - a.amt || a.id.localeCompare(b.id));

      const debtor = debtors[0];
      const creditor = creditors[0];
      const transfer = Math.min(debtor.amt, creditor.amt);

      if (transfer > 0) {
        edges.push({
          from: debtor.id,
          to: creditor.id,
          currency,
          amount_minor: transfer,
        });
      }

      debtor.amt -= transfer;
      creditor.amt -= transfer;

      if (debtor.amt === 0) debtors.shift();
      if (creditor.amt === 0) creditors.shift();
    }
  }

  return edges;
}

/**
 * Get a specific user's net balances grouped by currency.
 */
export function getUserNetByCurrency(expenses: Expense[], userId: string): CurrencyAmount[] {
  const byCurrency = computeNetBalances(expenses);
  const result: CurrencyAmount[] = [];
  for (const [currency, map] of byCurrency.entries()) {
    const val = map.get(userId) ?? 0;
    if (val !== 0) {
      result.push({ currency, amount_minor: val });
    }
  }
  return result.sort((a, b) => a.currency.localeCompare(b.currency));
}

/**
 * Get net balances between `userId` and each counterparty across the provided expenses.
 * Positive = counterparty owes `userId`. Negative = `userId` owes counterparty.
 */
export function getUserFriendBalances(
  expenses: Expense[],
  userId: string,
  simplify = false
): Map<string, CurrencyAmount[]> {
  const edges = simplify ? simplifyDebts(expenses) : computePairwiseDebts(expenses);
  const map = new Map<string, Map<string, number>>();

  const add = (otherId: string, currency: string, delta: number) => {
    let curMap = map.get(otherId);
    if (!curMap) {
      curMap = new Map<string, number>();
      map.set(otherId, curMap);
    }
    curMap.set(currency, (curMap.get(currency) ?? 0) + delta);
  };

  for (const edge of edges) {
    if (edge.to === userId) add(edge.from, edge.currency, edge.amount_minor);
    else if (edge.from === userId) add(edge.to, edge.currency, -edge.amount_minor);
  }

  const out = new Map<string, CurrencyAmount[]>();
  for (const [otherId, curMap] of map.entries()) {
    const list: CurrencyAmount[] = [];
    for (const [currency, amount_minor] of curMap.entries()) {
      if (amount_minor !== 0) list.push({ currency, amount_minor });
    }
    if (list.length > 0) {
      out.set(otherId, list.sort((a, b) => a.currency.localeCompare(b.currency)));
    }
  }

  return out;
}

/**
 * How much `userId` lent or borrowed on a single expense (in minor units).
 * Positive = user is owed money on this expense.
 * Negative = user owes money on this expense.
 * Zero = user not involved or paid exactly their share.
 */
export function getExpenseUserDelta(expense: Expense, userId: string): number {
  let paid = 0;
  let owed = 0;
  for (const p of expense.payers) {
    if (p.user_id === userId) paid += p.paid_minor;
  }
  for (const s of expense.splits) {
    if (s.user_id === userId) owed += s.owed_minor;
  }
  return paid - owed;
}
