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

export interface TronDepositCheck extends OnChainDeposit {
  readonly contractRet: string;
}

export interface TronRpcGateway {
  computeCreate2Base58Address(factoryAddress: string, orderId: string): Promise<string>;
  fetchSolidifiedDeposit(vaultAddress: string, orderId: string): Promise<TronDepositCheck | null>;
  buildTriggerSmartContractTx(quote: OrderEscrowQuote, senderBase58: string): Promise<string>;
  broadcastWithEnergyBudget(
    method: 'confirmAndSettle' | 'refund' | 'resolveDispute',
    orderId: string,
    split?: DisputeSplitBps
  ): Promise<TxReceipt>;
}

export interface TronAdapterConfig {
  readonly vaultAddress: string;
  readonly forwarderFactoryAddress: string;
  readonly rpcGateway: TronRpcGateway;
}

/**
 * TRON (TVM) escrow adapter enforcing 19-solidified-block finality and contractRet == SUCCESS.
 */
export class TronEscrowAdapter implements IChainEscrowAdapter {
  readonly chainId: CanonicalChainId = 'tron:mainnet';
  private readonly vaultAddress: string;
  private readonly forwarderFactoryAddress: string;
  private readonly rpcGateway: TronRpcGateway;

  constructor(config: TronAdapterConfig) {
    this.vaultAddress = config.vaultAddress;
    this.forwarderFactoryAddress = config.forwarderFactoryAddress;
    this.rpcGateway = config.rpcGateway;
  }

  validateAddress(address: string): boolean {
    return isValidAddressForChain(this.chainId, address);
  }

  async deriveDepositAddress(quote: OrderEscrowQuote): Promise<DepositInstruction> {
    const depositAddress = await this.rpcGateway.computeCreate2Base58Address(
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
    const deposit = await this.rpcGateway.fetchSolidifiedDeposit(this.vaultAddress, orderId);
    if (!deposit) return null;

    const minBlocks = CHAIN_REGISTRY['tron:mainnet'].minConfirmations;
    const isFinalized =
      deposit.contractRet === 'SUCCESS' &&
      deposit.finalized &&
      deposit.confirmations >= minBlocks;

    return {
      chainId: deposit.chainId,
      orderId: deposit.orderId,
      txHash: deposit.txHash,
      eventIndex: deposit.eventIndex,
      amountAtomic: deposit.amountAtomic,
      confirmations: deposit.confirmations,
      finalized: isFinalized
    };
  }

  async buildDirectDepositTx(
    quote: OrderEscrowQuote,
    senderAddress: string
  ): Promise<UnsignedTxPayload> {
    if (!this.validateAddress(senderAddress)) {
      throw new Error(`Invalid TRON T-address: ${senderAddress}`);
    }
    const serializedPayload = await this.rpcGateway.buildTriggerSmartContractTx(
      quote,
      senderAddress
    );
    return {
      chainId: this.chainId,
      serializedPayload,
      description: 'TronEscrowVault.deposit TVM trigger'
    };
  }

  executeSettle(orderId: string): Promise<TxReceipt> {
    return this.rpcGateway.broadcastWithEnergyBudget('confirmAndSettle', orderId);
  }

  executeRefund(orderId: string): Promise<TxReceipt> {
    return this.rpcGateway.broadcastWithEnergyBudget('refund', orderId);
  }

  executeResolveDispute(orderId: string, split: DisputeSplitBps): Promise<TxReceipt> {
    return this.rpcGateway.broadcastWithEnergyBudget('resolveDispute', orderId, split);
  }
}
