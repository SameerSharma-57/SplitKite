import type { Profile, SplitType } from './types';

export interface SplitDraft {
  currentUserId: string;
  amountMinor: number;
  currency: string;
  participants: Profile[];
  splitType: Exclude<SplitType, 'settlement'>;
  includedIds: string[];
  splitInputs: Record<string, string>;
}

export interface PayersDraft {
  currentUserId: string;
  amountMinor: number;
  currency: string;
  participants: Profile[];
  payerInputs: Record<string, string>;
}

let activeSplitDraft: SplitDraft | null = null;
let appliedSplitResult: Pick<SplitDraft, 'splitType' | 'includedIds' | 'splitInputs'> | null = null;

let activePayersDraft: PayersDraft | null = null;
let appliedPayersResult: Record<string, string> | null = null;

export function setSplitDraft(draft: SplitDraft) {
  activeSplitDraft = {
    ...draft,
    includedIds: [...draft.includedIds],
    splitInputs: { ...draft.splitInputs },
  };
  appliedSplitResult = null;
}

export function getSplitDraft(): SplitDraft | null {
  return activeSplitDraft;
}

export function commitSplitDraft(result: Pick<SplitDraft, 'splitType' | 'includedIds' | 'splitInputs'>) {
  appliedSplitResult = {
    splitType: result.splitType,
    includedIds: [...result.includedIds],
    splitInputs: { ...result.splitInputs },
  };
}

export function consumeSplitResult(): Pick<SplitDraft, 'splitType' | 'includedIds' | 'splitInputs'> | null {
  const res = appliedSplitResult;
  appliedSplitResult = null;
  return res;
}

export function setPayersDraft(draft: PayersDraft) {
  activePayersDraft = {
    ...draft,
    payerInputs: { ...draft.payerInputs },
  };
  appliedPayersResult = null;
}

export function getPayersDraft(): PayersDraft | null {
  return activePayersDraft;
}

export function commitPayersDraft(payerInputs: Record<string, string>) {
  appliedPayersResult = { ...payerInputs };
}

export function consumePayersResult(): Record<string, string> | null {
  const res = appliedPayersResult;
  appliedPayersResult = null;
  return res;
}
