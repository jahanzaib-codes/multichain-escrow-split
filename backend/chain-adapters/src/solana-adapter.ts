import {
  isValidAddressForChain,
  type CanonicalChainId,
  type DepositInstruction,
  type DisputeSplitBps,
  type IChainEscrowAdapter,
  type OnChainDeposit,
  type OrderEscrowQuote,
  type TxReceipt,
  type UnsignedTxPayload
} from '../../../packages/shared-types/src/index.ts';

export interface SolanaRpcGateway {
  deriveVaultAta(programId: string, orderId: string, mint: string): Promise<string>;
  fetchFinalizedOrderDeposit(programId: string, orderId: string): Promise<OnChainDeposit | null>;
  buildDepositInstructionBase64(quote: OrderEscrowQuote, senderPubkey: string): Promise<string>;
  sendProgramInstruction(
    instruction: 'confirm_and_settle' | 'refund' | 'resolve_dispute',
    orderId: string,
    split?: DisputeSplitBps
  ): Promise<TxReceipt>;
}

export interface SolanaAdapterConfig {
  readonly programId: string;
  readonly rpcGateway: SolanaRpcGateway;
}

/**
 * Solana (SVM) escrow adapter for SPL and Token-2022 assets using Anchor PDA vaults.
 */
export class SolanaEscrowAdapter implements IChainEscrowAdapter {
  readonly chainId: CanonicalChainId = 'solana:mainnet';
  private readonly programId: string;
  private readonly rpcGateway: SolanaRpcGateway;

  constructor(config: SolanaAdapterConfig) {
    this.programId = config.programId;
    this.rpcGateway = config.rpcGateway;
  }

  validateAddress(address: string): boolean {
    return isValidAddressForChain(this.chainId, address);
  }

  async deriveDepositAddress(quote: OrderEscrowQuote): Promise<DepositInstruction> {
    const depositAddress = await this.rpcGateway.deriveVaultAta(
      this.programId,
      quote.orderId,
      quote.tokenAddressOrMint
    );
    return {
      chainId: this.chainId,
      orderId: quote.orderId,
      depositAddress,
      tokenAddressOrMint: quote.tokenAddressOrMint,
      mode: 'PDA_VAULT'
    };
  }

  getFinalizedDeposit(orderId: string): Promise<OnChainDeposit | null> {
    return this.rpcGateway.fetchFinalizedOrderDeposit(this.programId, orderId);
  }

  async buildDirectDepositTx(
    quote: OrderEscrowQuote,
    senderAddress: string
  ): Promise<UnsignedTxPayload> {
    if (!this.validateAddress(senderAddress)) {
      throw new Error(`Invalid Solana sender pubkey: ${senderAddress}`);
    }
    const serializedPayload = await this.rpcGateway.buildDepositInstructionBase64(
      quote,
      senderAddress
    );
    return {
      chainId: this.chainId,
      serializedPayload,
      description: 'Anchor escrow_vault::deposit instruction'
    };
  }

  executeSettle(orderId: string): Promise<TxReceipt> {
    return this.rpcGateway.sendProgramInstruction('confirm_and_settle', orderId);
  }

  executeRefund(orderId: string): Promise<TxReceipt> {
    return this.rpcGateway.sendProgramInstruction('refund', orderId);
  }

  executeResolveDispute(orderId: string, split: DisputeSplitBps): Promise<TxReceipt> {
    return this.rpcGateway.sendProgramInstruction('resolve_dispute', orderId, split);
  }
}
