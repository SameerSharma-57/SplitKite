import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { computeNetBalances, computePairwiseDebts, simplifyDebts } from '../balances';
import { formatMinor, parseAmountToMinor } from '../currency';
import {
  computeEqualSplits,
  computeExactSplits,
  computePercentSplits,
  computeShareSplits,
} from '../splits';
import type { Expense } from '../types';

function makeExpense(partial: Partial<Expense> & Pick<Expense, 'id' | 'payers' | 'splits'>): Expense {
  return {
    group_id: 'g1',
    description: 'Test',
    amount_minor: partial.payers.reduce((a, p) => a + p.paid_minor, 0),
    currency: 'INR',
    category: 'general',
    split_type: 'equal',
    expense_date: '2026-12-26',
    notes: null,
    is_settlement: false,
    created_by: 'u1',
    created_at: '2026-12-26T00:00:00Z',
    updated_at: '2026-12-26T00:00:00Z',
    deleted_at: null,
    ...partial,
  };
}

describe('currency helpers', () => {
  it('parses decimal amounts to minor units safely', () => {
    assert.equal(parseAmountToMinor('100', 'INR'), 10000);
    assert.equal(parseAmountToMinor('125.5', 'INR'), 12550);
    assert.equal(parseAmountToMinor('1,234.56', 'USD'), 123456);
    assert.equal(parseAmountToMinor('500', 'JPY'), 500);
    assert.equal(parseAmountToMinor('12.5', 'JPY'), null);
    assert.equal(parseAmountToMinor('12.345', 'INR'), null);
    assert.equal(parseAmountToMinor('-10', 'INR'), null);
  });

  it('formats minor units properly', () => {
    assert.equal(formatMinor(12550, 'INR'), '₹125.50');
    assert.equal(formatMinor(-5000, 'USD'), '-$50.00');
    assert.equal(formatMinor(500, 'JPY', true), '+¥500');
  });
});

describe('split computations', () => {
  it('distributes equal split remainders so sum matches strictly', () => {
    const res = computeEqualSplits(1000, ['a', 'b', 'c']);
    assert.equal(res.error, null);
    assert.deepEqual(
      res.splits.map((s) => s.owed_minor),
      [334, 333, 333]
    );
    assert.equal(
      res.splits.reduce((a, s) => a + s.owed_minor, 0),
      1000
    );
  });

  it('validates exact splits', () => {
    const ok = computeExactSplits(10000, 'INR', { a: '40', b: '60' }, ['a', 'b']);
    assert.equal(ok.error, null);
    assert.deepEqual(
      ok.splits.map((s) => s.owed_minor),
      [4000, 6000]
    );

    const bad = computeExactSplits(10000, 'INR', { a: '40', b: '50' }, ['a', 'b']);
    assert.ok(bad.error);
  });

  it('handles percentage splits with largest remainder', () => {
    const res = computePercentSplits(10000, { a: '33.33', b: '33.33', c: '33.34' }, ['a', 'b', 'c']);
    assert.equal(res.error, null);
    assert.equal(
      res.splits.reduce((a, s) => a + s.owed_minor, 0),
      10000
    );

    const bad = computePercentSplits(10000, { a: '50', b: '40' }, ['a', 'b']);
    assert.ok(bad.error);
  });

  it('handles share splits', () => {
    const res = computeShareSplits(12000, { a: '2', b: '1', c: '1' }, ['a', 'b', 'c']);
    assert.equal(res.error, null);
    assert.deepEqual(
      res.splits.map((s) => s.owed_minor),
      [6000, 3000, 3000]
    );
  });
});

describe('balance and debt simplification engine', () => {
  it('simplifies transitive chain A -> B -> C into single edge', () => {
    // B pays 100 for A (A owes B 100)
    // C pays 100 for B (B owes C 100)
    const expenses = [
      makeExpense({
        id: 'e1',
        payers: [{ user_id: 'B', paid_minor: 10000 }],
        splits: [{ user_id: 'A', owed_minor: 10000 }],
      }),
      makeExpense({
        id: 'e2',
        payers: [{ user_id: 'C', paid_minor: 10000 }],
        splits: [{ user_id: 'B', owed_minor: 10000 }],
      }),
    ];

    const raw = computePairwiseDebts(expenses);
    assert.equal(raw.length, 2);

    const simplified = simplifyDebts(expenses);
    assert.equal(simplified.length, 1);
    assert.deepEqual(simplified[0], {
      from: 'A',
      to: 'C',
      currency: 'INR',
      amount_minor: 10000,
    });
  });

  it('ignores soft-deleted expenses and keeps currencies separate', () => {
    const expenses = [
      makeExpense({
        id: 'e1',
        currency: 'INR',
        payers: [{ user_id: 'A', paid_minor: 2000 }],
        splits: [
          { user_id: 'A', owed_minor: 1000 },
          { user_id: 'B', owed_minor: 1000 },
        ],
      }),
      makeExpense({
        id: 'e2',
        currency: 'USD',
        payers: [{ user_id: 'B', paid_minor: 500 }],
        splits: [
          { user_id: 'A', owed_minor: 250 },
          { user_id: 'B', owed_minor: 250 },
        ],
      }),
      makeExpense({
        id: 'e3',
        deleted_at: '2026-12-26T01:00:00Z',
        currency: 'INR',
        payers: [{ user_id: 'B', paid_minor: 99999 }],
        splits: [{ user_id: 'A', owed_minor: 99999 }],
      }),
    ];

    const net = computeNetBalances(expenses);
    assert.equal(net.get('INR')?.get('A'), 1000);
    assert.equal(net.get('INR')?.get('B'), -1000);
    assert.equal(net.get('USD')?.get('B'), 250);
    assert.equal(net.get('USD')?.get('A'), -250);
  });

  it('handles multi-payer expenses and settlements accurately', () => {
    const expenses = [
      makeExpense({
        id: 'e1',
        payers: [
          { user_id: 'A', paid_minor: 3000 },
          { user_id: 'B', paid_minor: 1000 },
        ],
        splits: [
          { user_id: 'A', owed_minor: 2000 },
          { user_id: 'B', owed_minor: 2000 },
        ],
      }),
      makeExpense({
        id: 'e2',
        is_settlement: true,
        split_type: 'settlement',
        payers: [{ user_id: 'B', paid_minor: 1000 }],
        splits: [{ user_id: 'A', owed_minor: 1000 }],
      }),
    ];

    const simplified = simplifyDebts(expenses);
    assert.equal(simplified.length, 0);
  });
});
