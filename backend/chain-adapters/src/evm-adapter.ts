import {
  CHAIN_REGISTRY,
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

export interface EvmRpcGateway {
  computeCreate2Address(factoryAddress: string, orderId: string): Promise<string>;
  fetchFinalizedDeposit(vaultAddress: string, orderId: string): Promise<OnChainDeposit | null>;
  encodeDepositCalldata(quote: OrderEscrowQuote, senderAddress: string): Promise<string>;
  submitVaultAction(
    action: 'settle' | 'refund' | 'resolve',
    orderId: string,
    split?: DisputeSplitBps
  ): Promise<TxReceipt>;
}

export interface EvmAdapterConfig {
  readonly chainId: Extract<
    CanonicalChainId,
    'eip155:1' | 'eip155:8453' | 'eip155:42161' | 'eip155:137' | 'eip155:56'
  >;
  readonly escrowVaultAddress: string;
  readonly forwarderFactoryAddress: string;
  readonly rpcGateway: EvmRpcGateway;
}

/**
 * EVM escrow adapter supporting Ethereum, Base, Arbitrum, Polygon, and BNB Smart Chain.
 */
export class EvmEscrowAdapter implements IChainEscrowAdapter {
  readonly chainId: EvmAdapterConfig['chainId'];
  private readonly escrowVaultAddress: string;
  private readonly forwarderFactoryAddress: string;
  private readonly rpcGateway: EvmRpcGateway;

  constructor(config: EvmAdapterConfig) {
    if (CHAIN_REGISTRY[config.chainId].vm !== 'EVM') {
      throw new Error(`Chain ${config.chainId} is not an EVM network`);
    }
    this.chainId = config.chainId;
    this.escrowVaultAddress = config.escrowVaultAddress;
    this.forwarderFactoryAddress = config.forwarderFactoryAddress;
    this.rpcGateway = config.rpcGateway;
  }

  validateAddress(address: string): boolean {
    return isValidAddressForChain(this.chainId, address);
  }

  async deriveDepositAddress(quote: OrderEscrowQuote): Promise<DepositInstruction> {
    const depositAddress = await this.rpcGateway.computeCreate2Address(
      this.forwarderFactoryAddress,
      quote.orderId
    );
    return {
      chainId: this.chainId,
      orderId: quote.orderId,
      depositAddress,
      tokenAddressOrMint: quote.tokenAddressOrMint,
      mode: 'CREATE2_FORWARDER'
    };
  }

  async getFinalizedDeposit(orderId: string): Promise<OnChainDeposit | null> {
    const deposit = await this.rpcGateway.fetchFinalizedDeposit(this.escrowVaultAddress, orderId);
    if (!deposit) return null;
    const minConfirmations = CHAIN_REGISTRY[this.chainId].minConfirmations;
    return {
      ...deposit,
      finalized: deposit.finalized && deposit.confirmations >= minConfirmations
    };
  }

  async buildDirectDepositTx(
    quote: OrderEscrowQuote,
    senderAddress: string
  ): Promise<UnsignedTxPayload> {
    if (!this.validateAddress(senderAddress)) {
      throw new Error(`Invalid EVM sender address: ${senderAddress}`);
    }
    const serializedPayload = await this.rpcGateway.encodeDepositCalldata(quote, senderAddress);
    return {
      chainId: this.chainId,
      serializedPayload,
      description: `EscrowVault.deposit on ${CHAIN_REGISTRY[this.chainId].name}`
    };
  }

  executeSettle(orderId: string): Promise<TxReceipt> {
    return this.rpcGateway.submitVaultAction('settle', orderId);
  }

  executeRefund(orderId: string): Promise<TxReceipt> {
    return this.rpcGateway.submitVaultAction('refund', orderId);
  }

  executeResolveDispute(orderId: string, split: DisputeSplitBps): Promise<TxReceipt> {
    return this.rpcGateway.submitVaultAction('resolve', orderId, split);
  }
}
