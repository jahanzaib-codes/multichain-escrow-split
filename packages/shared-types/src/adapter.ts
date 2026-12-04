import type { CanonicalChainId } from './chains.ts';
import type { DisputeSplitBps, OrderEscrowQuote } from './escrow.ts';

export interface DepositInstruction {
  readonly chainId: CanonicalChainId;
  readonly orderId: string;
  readonly depositAddress: string;
  readonly tokenAddressOrMint: string;
  readonly mode: 'CREATE2_FORWARDER' | 'PDA_VAULT' | 'JETTON_VAULT';
  readonly memo?: string;
}

export interface OnChainDeposit {
  readonly chainId: CanonicalChainId;
  readonly orderId: string;
  readonly txHash: string;
  readonly eventIndex: number;
  readonly amountAtomic: bigint;
  readonly confirmations: number;
  readonly finalized: boolean;
}

export interface UnsignedTxPayload {
  readonly chainId: CanonicalChainId;
  readonly serializedPayload: string;
  readonly description: string;
}

export interface TxReceipt {
  readonly chainId: CanonicalChainId;
  readonly txHash: string;
  readonly success: boolean;
  readonly blockOrSlot: number;
}

/**
 * Unified interface implemented by every blockchain adapter (EVM, Solana, TRON, TON).
 */
export interface IChainEscrowAdapter {
  readonly chainId: CanonicalChainId;

  validateAddress(address: string): boolean;
  deriveDepositAddress(quote: OrderEscrowQuote): Promise<DepositInstruction>;
  getFinalizedDeposit(orderId: string): Promise<OnChainDeposit | null>;
  buildDirectDepositTx(quote: OrderEscrowQuote, senderAddress: string): Promise<UnsignedTxPayload>;
  executeSettle(orderId: string): Promise<TxReceipt>;
  executeRefund(orderId: string): Promise<TxReceipt>;
  executeResolveDispute(orderId: string, split: DisputeSplitBps): Promise<TxReceipt>;
}
