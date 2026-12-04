import type { CanonicalChainId, IChainEscrowAdapter } from '../../../packages/shared-types/src/index.ts';

/**
 * Central registry routing order and settlement requests to the configured VM adapter.
 */
export class ChainAdapterRegistry {
  private readonly adapters = new Map<CanonicalChainId, IChainEscrowAdapter>();

  register(adapter: IChainEscrowAdapter): this {
    this.adapters.set(adapter.chainId, adapter);
    return this;
  }

  get(chainId: CanonicalChainId): IChainEscrowAdapter {
    const adapter = this.adapters.get(chainId);
    if (!adapter) {
      throw new Error(`No escrow adapter registered for chain ${chainId}`);
    }
    return adapter;
  }

  listSupportedChains(): CanonicalChainId[] {
    return Array.from(this.adapters.keys());
  }
}
