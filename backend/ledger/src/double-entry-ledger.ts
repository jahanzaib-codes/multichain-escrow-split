import {
  calculateSplitAmounts,
  validateDisputeSplit,
  type CanonicalChainId,
  type DisputeSplitBps
} from '../../../packages/shared-types/src/index.ts';

export type LedgerDirection = 'DEBIT' | 'CREDIT';

export interface LedgerLeg {
  readonly account: string;
  readonly direction: LedgerDirection;
  readonly amountAtomic: bigint;
}

export interface JournalEntry {
  readonly idempotencyKey: string;
  readonly chainId: CanonicalChainId;
  readonly txHash: string;
  readonly eventIndex: number;
  readonly orderId: string;
  readonly entryType: 'DEPOSIT' | 'SETTLEMENT_SPLIT' | 'REFUND' | 'DISPUTE_RESOLVED';
  readonly legs: readonly LedgerLeg[];
  readonly recordedAtIso: string;
}

export interface EventSourceRef {
  readonly chainId: CanonicalChainId;
  readonly txHash: string;
  readonly eventIndex: number;
  readonly orderId: string;
}

/**
 * Idempotent double-entry escrow ledger enforcing balanced journal entries per on-chain event.
 */
export class DoubleEntryEscrowLedger {
  private readonly entriesByKey = new Map<string, JournalEntry>();
  private readonly balances = new Map<string, bigint>();

  static buildIdempotencyKey(chainId: CanonicalChainId, txHash: string, eventIndex: number): string {
    return `${chainId}:${txHash.toLowerCase()}:${eventIndex}`;
  }

  recordDeposit(ref: EventSourceRef, amountAtomic: bigint): JournalEntry {
    if (amountAtomic <= 0n) {
      throw new RangeError('Deposit amountAtomic must be positive');
    }

    return this.postBalancedEntry({
      ...ref,
      entryType: 'DEPOSIT',
      legs: [
        { account: `ESCROW_VAULT:${ref.orderId}`, direction: 'DEBIT', amountAtomic },
        { account: `BUYER_FUNDING:${ref.orderId}`, direction: 'CREDIT', amountAtomic }
      ]
    });
  }

  recordSettlementSplit(
    ref: EventSourceRef,
    tokenSymbol: string,
    merchantWallet: string,
    totalAtomic: bigint,
    platformFeeBps: number
  ): JournalEntry {
    const split = calculateSplitAmounts(totalAtomic, platformFeeBps);
    const legs: LedgerLeg[] = [
      { account: `ESCROW_VAULT:${ref.orderId}`, direction: 'CREDIT', amountAtomic: split.totalAtomic }
    ];

    if (split.platformFeeAtomic > 0n) {
      legs.push({
        account: `PLATFORM_TREASURY:${ref.chainId}:${tokenSymbol}`,
        direction: 'DEBIT',
        amountAtomic: split.platformFeeAtomic
      });
    }
    if (split.merchantNetAtomic > 0n) {
      legs.push({
        account: `MERCHANT_PAYOUT:${ref.chainId}:${merchantWallet}`,
        direction: 'DEBIT',
        amountAtomic: split.merchantNetAtomic
      });
    }

    return this.postBalancedEntry({
      ...ref,
      entryType: 'SETTLEMENT_SPLIT',
      legs
    });
  }

  recordRefund(ref: EventSourceRef, buyerRefundAddress: string, amountAtomic: bigint): JournalEntry {
    if (amountAtomic <= 0n) {
      throw new RangeError('Refund amountAtomic must be positive');
    }

    return this.postBalancedEntry({
      ...ref,
      entryType: 'REFUND',
      legs: [
        { account: `ESCROW_VAULT:${ref.orderId}`, direction: 'CREDIT', amountAtomic },
        { account: `BUYER_REFUND:${ref.chainId}:${buyerRefundAddress}`, direction: 'DEBIT', amountAtomic }
      ]
    });
  }

  recordDisputeResolution(
    ref: EventSourceRef,
    tokenSymbol: string,
    buyerRefundAddress: string,
    merchantWallet: string,
    totalAtomic: bigint,
    splitBps: DisputeSplitBps
  ): JournalEntry {
    if (totalAtomic <= 0n) {
      throw new RangeError('totalAtomic must be positive');
    }
    if (!validateDisputeSplit(splitBps)) {
      throw new RangeError('Dispute split bps must sum to 10000');
    }

    const buyerAmount = (totalAtomic * BigInt(splitBps.buyerBps)) / 10_000n;
    const feeAmount = (totalAtomic * BigInt(splitBps.platformFeeBps)) / 10_000n;
    const merchantAmount = totalAtomic - buyerAmount - feeAmount;

    const legs: LedgerLeg[] = [
      { account: `ESCROW_VAULT:${ref.orderId}`, direction: 'CREDIT', amountAtomic: totalAtomic }
    ];

    if (buyerAmount > 0n) {
      legs.push({
        account: `BUYER_REFUND:${ref.chainId}:${buyerRefundAddress}`,
        direction: 'DEBIT',
        amountAtomic: buyerAmount
      });
    }
    if (feeAmount > 0n) {
      legs.push({
        account: `PLATFORM_TREASURY:${ref.chainId}:${tokenSymbol}`,
        direction: 'DEBIT',
        amountAtomic: feeAmount
      });
    }
    if (merchantAmount > 0n) {
      legs.push({
        account: `MERCHANT_PAYOUT:${ref.chainId}:${merchantWallet}`,
        direction: 'DEBIT',
        amountAtomic: merchantAmount
      });
    }

    return this.postBalancedEntry({
      ...ref,
      entryType: 'DISPUTE_RESOLVED',
      legs
    });
  }

  getAccountBalance(account: string): bigint {
    return this.balances.get(account) ?? 0n;
  }

  getEntryCount(): number {
    return this.entriesByKey.size;
  }

  /**
   * Returns net sum across all accounts; must always equal 0n in a valid double-entry ledger.
   */
  getTrialBalance(): bigint {
    let total = 0n;
    for (const bal of this.balances.values()) {
      total += bal;
    }
    return total;
  }

  private postBalancedEntry(input: {
    chainId: CanonicalChainId;
    txHash: string;
    eventIndex: number;
    orderId: string;
    entryType: JournalEntry['entryType'];
    legs: readonly LedgerLeg[];
  }): JournalEntry {
    const key = DoubleEntryEscrowLedger.buildIdempotencyKey(
      input.chainId,
      input.txHash,
      input.eventIndex
    );

    const existing = this.entriesByKey.get(key);
    if (existing) {
      return existing;
    }

    let net = 0n;
    for (const leg of input.legs) {
      if (leg.amountAtomic <= 0n) {
        throw new RangeError('Ledger leg amountAtomic must be positive');
      }
      net += leg.direction === 'DEBIT' ? leg.amountAtomic : -leg.amountAtomic;
    }
    if (net !== 0n) {
      throw new Error(`Unbalanced journal entry (${key}): net=${net.toString()}`);
    }

    for (const leg of input.legs) {
      const current = this.balances.get(leg.account) ?? 0n;
      const delta = leg.direction === 'DEBIT' ? leg.amountAtomic : -leg.amountAtomic;
      this.balances.set(leg.account, current + delta);
    }

    const entry: JournalEntry = {
      idempotencyKey: key,
      chainId: input.chainId,
      txHash: input.txHash,
      eventIndex: input.eventIndex,
      orderId: input.orderId,
      entryType: input.entryType,
      legs: input.legs,
      recordedAtIso: new Date().toISOString()
    };

    this.entriesByKey.set(key, entry);
    return entry;
  }
}
