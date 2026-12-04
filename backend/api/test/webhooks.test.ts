import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { signWebhookPayload, verifyWebhookSignature } from '../src/index.ts';

describe('Webhook HMAC-SHA256 signing & verification', () => {
  const secret = 'whsec_test_multichain_escrow_secret';
  const payload = JSON.stringify({
    id: 'evt_1',
    type: 'escrow.funded',
    createdAtUnix: 1_700_000_000,
    data: {
      orderId: 'ord-123',
      chainId: 'eip155:8453',
      status: 'FUNDED',
      txHash: '0xabc',
      amountAtomic: '149000000'
    }
  });

  it('verifies authentic signature within replay tolerance', () => {
    const now = 1_700_000_100;
    const header = signWebhookPayload(payload, secret, now);
    assert.equal(verifyWebhookSignature(payload, header, secret, 300, now + 30), true);
  });

  it('rejects tampered payloads, wrong secrets, and expired timestamps', () => {
    const now = 1_700_000_100;
    const header = signWebhookPayload(payload, secret, now);

    assert.equal(verifyWebhookSignature(`${payload} `, header, secret, 300, now), false);
    assert.equal(verifyWebhookSignature(payload, header, 'wrong_secret', 300, now), false);
    assert.equal(verifyWebhookSignature(payload, header, secret, 300, now + 301), false);
  });
});
