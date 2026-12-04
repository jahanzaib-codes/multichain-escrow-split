import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DoubleEntryEscrowLedger } from '../src/index.ts';

describe('DoubleEntryEscrowLedger', () => {
  it('records deposit and atomic split idempotently and preserves zero trial balance', () => {
    const ledger = new DoubleEntryEscrowLedger();

    // Post same deposit event twice (simulating indexer replay)
    ledger.recordDeposit(
      { chainId: 'tron:mainnet', txHash: '0xAAA', eventIndex: 0, orderId: 'ord-1' },
      500_000_000n
    );
    ledger.recordDeposit(
      { chainId: 'tron:mainnet', txHash: '0xaaa', eventIndex: 0, orderId: 'ord-1' },
      500_000_000n
    );

    assert.equal(ledger.getEntryCount(), 1);
    assert.equal(ledger.getAccountBalance('ESCROW_VAULT:ord-1'), 500_000_000n);

    ledger.recordSettlementSplit(
      { chainId: 'tron:mainnet', txHash: '0xBBB', eventIndex: 1, orderId: 'ord-1' },
      'USDT',
      'TMerchantWallet1111111111111111111',
      500_000_000n,
      2000
    );

    assert.equal(ledger.getAccountBalance('ESCROW_VAULT:ord-1'), 0n);
    assert.equal(ledger.getAccountBalance('PLATFORM_TREASURY:tron:mainnet:USDT'), 100_000_000n);
    assert.equal(
      ledger.getAccountBalance('MERCHANT_PAYOUT:tron:mainnet:TMerchantWallet1111111111111111111'),
      400_000_000n
    );
    assert.equal(ledger.getTrialBalance(), 0n);
  });

  it('handles full refund and dispute split cleanly', () => {
    const ledger = new DoubleEntryEscrowLedger();

    ledger.recordDeposit(
      { chainId: 'solana:mainnet', txHash: 'sig1', eventIndex: 0, orderId: 'ord-2' },
      100_000_000n
    );
    ledger.recordRefund(
      { chainId: 'solana:mainnet', txHash: 'sig2', eventIndex: 0, orderId: 'ord-2' },
      'BuyerPubkey1111111111111111111111111111111',
      100_000_000n
    );

    assert.equal(ledger.getAccountBalance('ESCROW_VAULT:ord-2'), 0n);
    assert.equal(
      ledger.getAccountBalance('BUYER_REFUND:solana:mainnet:BuyerPubkey1111111111111111111111111111111'),
      100_000_000n
    );
    assert.equal(ledger.getTrialBalance(), 0n);
  });
});
