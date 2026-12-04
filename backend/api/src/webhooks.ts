import { createHmac, timingSafeEqual } from 'node:crypto';
import type { CanonicalChainId, EscrowStatus } from '../../../packages/shared-types/src/index.ts';

export type EscrowWebhookEventType =
  | 'escrow.funded'
  | 'escrow.settled'
  | 'escrow.refunded'
  | 'escrow.disputed'
  | 'escrow.resolved';

export interface EscrowWebhookEvent {
  readonly id: string;
  readonly type: EscrowWebhookEventType;
  readonly createdAtUnix: number;
  readonly data: {
    readonly orderId: string;
    readonly chainId: CanonicalChainId;
    readonly status: EscrowStatus;
    readonly txHash: string;
    readonly amountAtomic: string;
  };
}

/**
 * Signs a serialized webhook payload using Stripe-style `t=<timestamp>,v1=<hmac_sha256>` headers.
 */
export function signWebhookPayload(
  rawBody: string,
  secret: string,
  timestampUnix = Math.floor(Date.now() / 1000)
): string {
  if (!secret) {
    throw new Error('Webhook signing secret must not be empty');
  }
  const signedPayload = `${timestampUnix}.${rawBody}`;
  const digest = createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return `t=${timestampUnix},v1=${digest}`;
}

/**
 * Verifies an incoming `X-Escrow-Signature` header against rawBody, secret, and replay tolerance.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string,
  toleranceSeconds = 300,
  nowUnix = Math.floor(Date.now() / 1000)
): boolean {
  if (!rawBody || !signatureHeader || !secret) {
    return false;
  }

  let timestampPart: string | undefined;
  let sigPart: string | undefined;
  for (const segment of signatureHeader.split(',')) {
    const [k, v] = segment.trim().split('=');
    if (k === 't') timestampPart = v;
    if (k === 'v1') sigPart = v;
  }

  if (!timestampPart || !sigPart) {
    return false;
  }

  const ts = Number(timestampPart);
  if (!Number.isInteger(ts) || Math.abs(nowUnix - ts) > toleranceSeconds) {
    return false;
  }

  const expectedDigest = createHmac('sha256', secret)
    .update(`${ts}.${rawBody}`, 'utf8')
    .digest('hex');

  const actualBuf = Buffer.from(sigPart, 'hex');
  const expectedBuf = Buffer.from(expectedDigest, 'hex');
  if (actualBuf.length === 0 || actualBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(actualBuf, expectedBuf);
}
