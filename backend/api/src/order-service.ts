import { randomUUID } from 'node:crypto';
import {
  CHAIN_REGISTRY,
  calculateSplitAmounts,
  canTransitionStatus,
  getTokenConfig,
  isValidAddressForChain,
  type CanonicalChainId,
  type DepositInstruction,
  type EscrowStatus,
  type OrderEscrowQuote,
  type SplitAllocation
} from '../../../packages/shared-types/src/index.ts';
import type { ChainAdapterRegistry } from '../../chain-adapters/src/index.ts';
import type { DoubleEntryEscrowLedger } from '../../ledger/src/index.ts';

export interface CreateOrderInput {
  readonly chainId: CanonicalChainId;
  readonly tokenSymbol: string;
  readonly amountAtomic: string;
  readonly platformFeeBps: number;
  readonly buyerRefundAddress: string;
  readonly merchantWallet: string;
  readonly platformTreasury: string;
  readonly confirmTtlSeconds?: number;
}

export interface StoredOrder {
  readonly quote: OrderEscrowQuote;
  readonly depositInstruction: DepositInstruction;
  readonly splitPreview: SplitAllocation;
  status: EscrowStatus;
  txHash?: string;
}

export class ValidationError extends Error {}
export class NotFoundError extends Error {}
export class ConflictError extends Error {}

/**
 * Orchestrates quote validation, chain deposit derivation, state transitions, and double-entry ledger updates.
 */
export class EscrowOrderService {
  private readonly orders = new Map<string, StoredOrder>();
  private readonly registry: ChainAdapterRegistry;
  private readonly ledger: DoubleEntryEscrowLedger;

  constructor(registry: ChainAdapterRegistry, ledger: DoubleEntryEscrowLedger) {
    this.registry = registry;
    this.ledger = ledger;
  }

  async createOrder(input: CreateOrderInput): Promise<StoredOrder> {
    if (!(input.chainId in CHAIN_REGISTRY)) {
      throw new ValidationError(`Unsupported chainId: ${input.chainId}`);
    }

    const token = getTokenConfig(input.chainId, input.tokenSymbol);
    if (!token) {
      throw new ValidationError(`Unsupported token ${input.tokenSymbol} on ${input.chainId}`);
    }

    if (
      !isValidAddressForChain(input.chainId, input.buyerRefundAddress) ||
      !isValidAddressForChain(input.chainId, input.merchantWallet) ||
      !isValidAddressForChain(input.chainId, input.platformTreasury)
    ) {
      throw new ValidationError(`Invalid address format for chain ${input.chainId}`);
    }

    let amountAtomic: bigint;
    try {
      amountAtomic = BigInt(input.amountAtomic);
    } catch {
      throw new ValidationError('amountAtomic must be an integer string');
    }

    const splitPreview = calculateSplitAmounts(amountAtomic, input.platformFeeBps);
    const nowUnix = Math.floor(Date.now() / 1000);
    const confirmTtl = input.confirmTtlSeconds ?? 86_400;

    const quote: OrderEscrowQuote = {
      orderId: randomUUID(),
      chainId: input.chainId,
      tokenSymbol: token.symbol,
      tokenAddressOrMint: token.addressOrMint,
      decimals: token.decimals,
      amountAtomic,
      platformFeeBps: input.platformFeeBps,
      buyerRefundAddress: input.buyerRefundAddress,
      merchantWallet: input.merchantWallet,
      platformTreasury: input.platformTreasury,
      confirmDeadlineUnix: nowUnix + confirmTtl,
      expiresAtUnix: nowUnix + 1_800
    };

    const adapter = this.registry.get(input.chainId);
    const depositInstruction = await adapter.deriveDepositAddress(quote);

    const record: StoredOrder = {
      quote,
      depositInstruction,
      splitPreview,
      status: 'AWAITING_PAY'
    };

    this.orders.set(quote.orderId, record);
    return record;
  }

  getOrder(orderId: string): StoredOrder {
    const order = this.orders.get(orderId);
    if (!order) throw new NotFoundError(`Order ${orderId} not found`);
    return order;
  }

  async syncFinalizedDeposit(orderId: string): Promise<StoredOrder> {
    const order = this.getOrder(orderId);
    if (order.status !== 'AWAITING_PAY') {
      return order;
    }

    const adapter = this.registry.get(order.quote.chainId);
    const deposit = await adapter.getFinalizedDeposit(orderId);
    if (!deposit || !deposit.finalized || deposit.amountAtomic < order.quote.amountAtomic) {
      throw new ConflictError('Finalized on-chain deposit not yet confirmed');
    }

    if (!canTransitionStatus(order.status, 'FUNDED')) {
      throw new ConflictError(`Cannot transition ${order.status} -> FUNDED`);
    }

    this.ledger.recordDeposit(
      {
        chainId: order.quote.chainId,
        txHash: deposit.txHash,
        eventIndex: deposit.eventIndex,
        orderId
      },
      order.quote.amountAtomic
    );

    order.status = 'FUNDED';
    order.txHash = deposit.txHash;
    return order;
  }

  async settleOrder(orderId: string): Promise<StoredOrder> {
    const order = this.getOrder(orderId);
    if (!canTransitionStatus(order.status, 'SETTLED')) {
      throw new ConflictError(`Order ${orderId} cannot be settled from state ${order.status}`);
    }

    const adapter = this.registry.get(order.quote.chainId);
    const receipt = await adapter.executeSettle(orderId);
    if (!receipt.success) {
      throw new ConflictError(`On-chain settle failed for ${orderId}`);
    }

    this.ledger.recordSettlementSplit(
      {
        chainId: order.quote.chainId,
        txHash: receipt.txHash,
        eventIndex: 0,
        orderId
      },
      order.quote.tokenSymbol,
      order.quote.merchantWallet,
      order.quote.amountAtomic,
      order.quote.platformFeeBps
    );

    order.status = 'SETTLED';
    order.txHash = receipt.txHash;
    return order;
  }

  async refundOrder(orderId: string): Promise<StoredOrder> {
    const order = this.getOrder(orderId);
    if (!canTransitionStatus(order.status, 'REFUNDED')) {
      throw new ConflictError(`Order ${orderId} cannot be refunded from state ${order.status}`);
    }

    const adapter = this.registry.get(order.quote.chainId);
    const receipt = await adapter.executeRefund(orderId);
    if (!receipt.success) {
      throw new ConflictError(`On-chain refund failed for ${orderId}`);
    }

    this.ledger.recordRefund(
      {
        chainId: order.quote.chainId,
        txHash: receipt.txHash,
        eventIndex: 0,
        orderId
      },
      order.quote.buyerRefundAddress,
      order.quote.amountAtomic
    );

    order.status = 'REFUNDED';
    order.txHash = receipt.txHash;
    return order;
  }
}
