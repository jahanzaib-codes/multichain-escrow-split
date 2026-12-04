import type { CanonicalChainId } from './chains.ts';

export type EscrowStatus =
  | 'AWAITING_PAY'
  | 'FUNDED'
  | 'SETTLED'
  | 'REFUNDED'
  | 'DISPUTED'
  | 'RESOLVED';

export interface OrderEscrowQuote {
  readonly orderId: string;
  readonly chainId: CanonicalChainId;
  readonly tokenSymbol: string;
  readonly tokenAddressOrMint: string;
  readonly decimals: number;
  readonly amountAtomic: bigint;
  readonly platformFeeBps: number;
  readonly buyerRefundAddress: string;
  readonly merchantWallet: string;
  readonly platformTreasury: string;
  readonly confirmDeadlineUnix: number;
  readonly expiresAtUnix: number;
}

export interface SplitAllocation {
  readonly totalAtomic: bigint;
  readonly platformFeeAtomic: bigint;
  readonly merchantNetAtomic: bigint;
}

export interface DisputeSplitBps {
  readonly buyerBps: number;
  readonly merchantBps: number;
  readonly platformFeeBps: number;
}

const BPS_DENOMINATOR = 10_000n;

const ALLOWED_TRANSITIONS: Record<EscrowStatus, readonly EscrowStatus[]> = {
  AWAITING_PAY: ['FUNDED'],
  FUNDED: ['SETTLED', 'REFUNDED', 'DISPUTED'],
  DISPUTED: ['RESOLVED'],
  SETTLED: [],
  REFUNDED: [],
  RESOLVED: []
};

/**
 * Checks whether an escrow state transition is valid under the canonical state machine.
 */
export function canTransitionStatus(from: EscrowStatus, to: EscrowStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * Computes exact atomic platform fee and merchant net payout using integer arithmetic.
 */
export function calculateSplitAmounts(amountAtomic: bigint, platformFeeBps: number): SplitAllocation {
  if (amountAtomic <= 0n) {
    throw new RangeError('amountAtomic must be positive');
  }
  if (!Number.isInteger(platformFeeBps) || platformFeeBps < 0 || platformFeeBps > 10_000) {
    throw new RangeError('platformFeeBps must be an integer between 0 and 10000');
  }

  const platformFeeAtomic = (amountAtomic * BigInt(platformFeeBps)) / BPS_DENOMINATOR;
  const merchantNetAtomic = amountAtomic - platformFeeAtomic;

  return {
    totalAtomic: amountAtomic,
    platformFeeAtomic,
    merchantNetAtomic
  };
}

/**
 * Validates that a multi-sig dispute resolution sums to exactly 10000 bps (100.00%).
 */
export function validateDisputeSplit(split: DisputeSplitBps): boolean {
  const values = [split.buyerBps, split.merchantBps, split.platformFeeBps];
  if (values.some((v) => !Number.isInteger(v) || v < 0 || v > 10_000)) {
    return false;
  }
  return split.buyerBps + split.merchantBps + split.platformFeeBps === 10_000;
}
