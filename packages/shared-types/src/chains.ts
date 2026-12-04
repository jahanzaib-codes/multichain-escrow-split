export type VmFamily = 'EVM' | 'SVM' | 'TVM' | 'TON';

export type CanonicalChainId =
  | 'eip155:1'
  | 'eip155:8453'
  | 'eip155:42161'
  | 'eip155:137'
  | 'eip155:56'
  | 'solana:mainnet'
  | 'tron:mainnet'
  | 'ton:mainnet';

export interface TokenConfig {
  readonly symbol: string;
  readonly addressOrMint: string;
  readonly decimals: number;
  readonly isNative: boolean;
}

export interface ChainConfig {
  readonly chainId: CanonicalChainId;
  readonly name: string;
  readonly vm: VmFamily;
  readonly nativeSymbol: string;
  readonly finalityDescription: string;
  readonly minConfirmations: number;
  readonly tokens: readonly TokenConfig[];
}

export const CHAIN_REGISTRY: Record<CanonicalChainId, ChainConfig> = {
  'eip155:1': {
    chainId: 'eip155:1',
    name: 'Ethereum Mainnet',
    vm: 'EVM',
    nativeSymbol: 'ETH',
    finalityDescription: 'Finalized beacon epoch (~12.8 min)',
    minConfirmations: 64,
    tokens: [
      { symbol: 'USDT', addressOrMint: '0xdAC17F958D2ee523a2206206994597C13D831ec7', decimals: 6, isNative: false },
      { symbol: 'USDC', addressOrMint: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6, isNative: false },
      { symbol: 'ETH', addressOrMint: '0x0000000000000000000000000000000000000000', decimals: 18, isNative: true }
    ]
  },
  'eip155:8453': {
    chainId: 'eip155:8453',
    name: 'Base',
    vm: 'EVM',
    nativeSymbol: 'ETH',
    finalityDescription: 'L2 safe/finalized checkpoint',
    minConfirmations: 10,
    tokens: [
      { symbol: 'USDC', addressOrMint: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', decimals: 6, isNative: false },
      { symbol: 'ETH', addressOrMint: '0x0000000000000000000000000000000000000000', decimals: 18, isNative: true }
    ]
  },
  'eip155:42161': {
    chainId: 'eip155:42161',
    name: 'Arbitrum One',
    vm: 'EVM',
    nativeSymbol: 'ETH',
    finalityDescription: 'L2 safe/finalized checkpoint',
    minConfirmations: 12,
    tokens: [
      { symbol: 'USDT', addressOrMint: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', decimals: 6, isNative: false },
      { symbol: 'USDC', addressOrMint: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', decimals: 6, isNative: false },
      { symbol: 'ETH', addressOrMint: '0x0000000000000000000000000000000000000000', decimals: 18, isNative: true }
    ]
  },
  'eip155:137': {
    chainId: 'eip155:137',
    name: 'Polygon PoS',
    vm: 'EVM',
    nativeSymbol: 'POL',
    finalityDescription: 'PoS milestone finality (>= 128 blocks)',
    minConfirmations: 128,
    tokens: [
      { symbol: 'USDT', addressOrMint: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', decimals: 6, isNative: false },
      { symbol: 'USDC', addressOrMint: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', decimals: 6, isNative: false },
      { symbol: 'POL', addressOrMint: '0x0000000000000000000000000000000000000000', decimals: 18, isNative: true }
    ]
  },
  'eip155:56': {
    chainId: 'eip155:56',
    name: 'BNB Smart Chain',
    vm: 'EVM',
    nativeSymbol: 'BNB',
    finalityDescription: 'Fast finality (>= 15 blocks)',
    minConfirmations: 15,
    tokens: [
      { symbol: 'USDT', addressOrMint: '0x55d398326f99059fF775485246999027B3197955', decimals: 18, isNative: false },
      { symbol: 'USDC', addressOrMint: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', decimals: 18, isNative: false },
      { symbol: 'BNB', addressOrMint: '0x0000000000000000000000000000000000000000', decimals: 18, isNative: true }
    ]
  },
  'solana:mainnet': {
    chainId: 'solana:mainnet',
    name: 'Solana',
    vm: 'SVM',
    nativeSymbol: 'SOL',
    finalityDescription: 'Finalized commitment (~32 slots / ~13s)',
    minConfirmations: 32,
    tokens: [
      { symbol: 'USDC', addressOrMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6, isNative: false },
      { symbol: 'USDT', addressOrMint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', decimals: 6, isNative: false },
      { symbol: 'SOL', addressOrMint: 'So11111111111111111111111111111111111111112', decimals: 9, isNative: true }
    ]
  },
  'tron:mainnet': {
    chainId: 'tron:mainnet',
    name: 'TRON',
    vm: 'TVM',
    nativeSymbol: 'TRX',
    finalityDescription: '19 solidified blocks (~57s)',
    minConfirmations: 19,
    tokens: [
      { symbol: 'USDT', addressOrMint: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', decimals: 6, isNative: false },
      { symbol: 'USDC', addressOrMint: 'TEkxiTehnzSmSe2XqrBj4w32RUN966rdz8', decimals: 6, isNative: false },
      { symbol: 'TRX', addressOrMint: 'TRX', decimals: 6, isNative: true }
    ]
  },
  'ton:mainnet': {
    chainId: 'ton:mainnet',
    name: 'TON',
    vm: 'TON',
    nativeSymbol: 'TON',
    finalityDescription: 'Masterchain block confirmation',
    minConfirmations: 1,
    tokens: [
      { symbol: 'USDT', addressOrMint: 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs', decimals: 6, isNative: false },
      { symbol: 'TON', addressOrMint: 'TON', decimals: 9, isNative: true }
    ]
  }
};

const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const SOLANA_BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const TRON_ADDRESS_RE = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const TON_ADDRESS_RE = /^(EQ|UQ)[0-9A-Za-z_-]{46}$/;

const ADDRESS_VALIDATORS: Record<VmFamily, RegExp> = {
  EVM: EVM_ADDRESS_RE,
  SVM: SOLANA_BASE58_RE,
  TVM: TRON_ADDRESS_RE,
  TON: TON_ADDRESS_RE
};

/**
 * Validates address format against the target chain's VM family.
 */
export function isValidAddressForChain(chainId: CanonicalChainId, address: string): boolean {
  const chain = CHAIN_REGISTRY[chainId];
  return ADDRESS_VALIDATORS[chain.vm].test(address.trim());
}

/**
 * Looks up a token definition by symbol on a given chain.
 */
export function getTokenConfig(chainId: CanonicalChainId, symbol: string): TokenConfig | undefined {
  const upper = symbol.toUpperCase();
  return CHAIN_REGISTRY[chainId].tokens.find((t) => t.symbol === upper);
}
