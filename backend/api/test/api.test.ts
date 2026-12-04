import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createEscrowApiServer } from '../src/index.ts';
import { ChainAdapterRegistry, EvmEscrowAdapter } from '../../chain-adapters/src/index.ts';
import { DoubleEntryEscrowLedger } from '../../ledger/src/index.ts';

describe('Escrow REST API integration', () => {
  it('creates an order, syncs finalized deposit, settles split, and keeps zero trial balance', async () => {
    const ledger = new DoubleEntryEscrowLedger();
    const evmAdapter = new EvmEscrowAdapter({
      chainId: 'eip155:1',
      escrowVaultAddress: '0x4444444444444444444444444444444444444444',
      forwarderFactoryAddress: '0x5555555555555555555555555555555555555555',
      rpcGateway: {
        async computeCreate2Address(_factory, orderId) {
          return `0xdeposit_${orderId.slice(0, 8)}`;
        },
        async fetchFinalizedDeposit(_vault, orderId) {
          return {
            chainId: 'eip155:1',
            orderId,
            txHash: '0xdeposit_tx_hash',
            eventIndex: 0,
            amountAtomic: 1_000_000_000n,
            confirmations: 64,
            finalized: true
          };
        },
        async encodeDepositCalldata() {
          return '0x';
        },
        async submitVaultAction(action, orderId) {
          return {
            chainId: 'eip155:1',
            txHash: `0x${action}_${orderId}`,
            success: true,
            blockOrSlot: 21_000_000
          };
        }
      }
    });

    const registry = new ChainAdapterRegistry().register(evmAdapter);
    const server = createEscrowApiServer(registry, ledger);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const createRes = await fetch(`${baseUrl}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chainId: 'eip155:1',
          tokenSymbol: 'USDT',
          amountAtomic: '1000000000',
          platformFeeBps: 2000,
          buyerRefundAddress: '0x1111111111111111111111111111111111111111',
          merchantWallet: '0x2222222222222222222222222222222222222222',
          platformTreasury: '0x3333333333333333333333333333333333333333'
        })
      });
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()) as {
        quote: { orderId: string };
        status: string;
        splitPreview: { platformFeeAtomic: string; merchantNetAtomic: string };
      };
      assert.equal(created.status, 'AWAITING_PAY');
      assert.equal(created.splitPreview.platformFeeAtomic, '200000000');
      assert.equal(created.splitPreview.merchantNetAtomic, '800000000');

      const syncRes = await fetch(`${baseUrl}/orders/${created.quote.orderId}/sync-deposit`, {
        method: 'POST'
      });
      assert.equal(syncRes.status, 200);
      assert.equal(((await syncRes.json()) as { status: string }).status, 'FUNDED');

      const settleRes = await fetch(`${baseUrl}/orders/${created.quote.orderId}/settle`, {
        method: 'POST'
      });
      assert.equal(settleRes.status, 200);
      assert.equal(((await settleRes.json()) as { status: string }).status, 'SETTLED');

      const healthRes = await fetch(`${baseUrl}/health`);
      const health = (await healthRes.json()) as { ledgerTrialBalance: string };
      assert.equal(health.ledgerTrialBalance, '0');
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });
});
