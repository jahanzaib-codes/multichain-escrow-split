import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAIN_REGISTRY,
  calculateSplitAmounts,
  canTransitionStatus,
  getTokenConfig,
  isValidAddressForChain,
  validateDisputeSplit
} from '../src/index.ts';

describe('shared-types chain registry & address validation', () => {
  it('tracks distinct token decimals across chains (e.g., BSC USDT 18 vs ETH/SOL/TRON 6)', () => {
    assert.equal(getTokenConfig('eip155:56', 'USDT')?.decimals, 18);
    assert.equal(getTokenConfig('eip155:1', 'USDT')?.decimals, 6);
    assert.equal(getTokenConfig('solana:mainnet', 'USDC')?.decimals, 6);
    assert.equal(getTokenConfig('tron:mainnet', 'USDT')?.decimals, 6);
    assert.ok(CHAIN_REGISTRY['ton:mainnet']);
  });

  it('validates addresses per VM family', () => {
    assert.equal(isValidAddressForChain('eip155:1', '0xdAC17F958D2ee523a2206206994597C13D831ec7'), true);
    assert.equal(isValidAddressForChain('eip155:1', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), false);
    assert.equal(isValidAddressForChain('tron:mainnet', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), true);
    assert.equal(isValidAddressForChain('solana:mainnet', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'), true);
    assert.equal(isValidAddressForChain('ton:mainnet', 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs'), true);
  });
});

describe('escrow split calculation & state machine', () => {
  it('splits 100.000000 USDT at 2.5% gateway fee without rounding drift', () => {
    const split = calculateSplitAmounts(100_000_000n, 250);
    assert.equal(split.platformFeeAtomic, 2_500_000n);
    assert.equal(split.merchantNetAtomic, 97_500_000n);
    assert.equal(split.platformFeeAtomic + split.merchantNetAtomic, split.totalAtomic);
  });

  it('enforces valid state transitions and dispute bps sums', () => {
    assert.equal(canTransitionStatus('AWAITING_PAY', 'FUNDED'), true);
    assert.equal(canTransitionStatus('AWAITING_PAY', 'SETTLED'), false);
    assert.equal(canTransitionStatus('FUNDED', 'DISPUTED'), true);
    assert.equal(canTransitionStatus('DISPUTED', 'RESOLVED'), true);
    assert.equal(canTransitionStatus('SETTLED', 'REFUNDED'), false);

    assert.equal(validateDisputeSplit({ buyerBps: 5000, merchantBps: 4000, platformFeeBps: 1000 }), true);
    assert.equal(validateDisputeSplit({ buyerBps: 5000, merchantBps: 5000, platformFeeBps: 500 }), false);
  });
});
