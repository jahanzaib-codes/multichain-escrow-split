# Website Payment Gateway Integration Guide

Integrate non-custodial multi-chain crypto escrow and split payouts into any website (React, Next.js, SaaS app, Shopify custom checkout, or static storefront) in 3 steps.

---

## Step 1: Create an Escrow Order from Your Backend

Your backend calls `POST /orders` on `backend/api` (or lets the Checkout SDK call your proxy endpoint):

```js
const response = await fetch('https://your-escrow-api.example.com/orders', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    chainId: 'eip155:8453', // Base, Ethereum, Arbitrum, Polygon, BSC, Solana, TRON
    tokenSymbol: 'USDC',
    amountAtomic: '149000000', // 149.00 USDC (6 decimals)
    platformFeeBps: 250, // 2.50% platform fee
    buyerRefundAddress: '0x1111111111111111111111111111111111111111',
    merchantWallet: '0x2222222222222222222222222222222222222222',
    platformTreasury: '0x3333333333333333333333333333333333333333'
  })
});
```

---

## Step 2: Embed the Drop-In Checkout Widget

Drop `frontend/sdk/escrow-checkout.js` onto your checkout page:

```html
<div id="escrow-checkout-root"></div>
<script type="module">
  import { mountEscrowCheckout } from './frontend/sdk/escrow-checkout.js';

  mountEscrowCheckout('#escrow-checkout-root', {
    apiBaseUrl: 'https://your-escrow-api.example.com',
    defaultChainId: 'eip155:8453',
    amountDisplay: '149.00',
    platformFeeBps: 250,
    merchantWallet: '0x2222222222222222222222222222222222222222',
    platformTreasury: '0x3333333333333333333333333333333333333333',
    onOrderCreated: (order) => {
      console.log('Checkout session created:', order.quote.orderId);
    }
  });
</script>
```

You can preview the UI immediately by opening `frontend/demo/index.html` in a browser (or serving the repo with any static server).

---

## Step 3: Verify Signed Webhooks on Your Website Server

Every state transition (`escrow.funded`, `escrow.settled`, `escrow.refunded`) includes an `X-Escrow-Signature` header formatted as `t=<unix>,v1=<hmac_sha256>`. Verify it in constant time using `verifyWebhookSignature` from `backend/api`:

```ts
import { verifyWebhookSignature } from '../backend/api/src/index.ts';

export function handleEscrowWebhook(rawBody: string, signatureHeader: string): boolean {
  const secret = process.env.ESCROW_WEBHOOK_SECRET ?? '';
  const isValid = verifyWebhookSignature(rawBody, signatureHeader, secret);
  if (!isValid) {
    throw new Error('Invalid or expired escrow webhook signature');
  }

  const event = JSON.parse(rawBody);
  // Fulfill SaaS subscription / unlock marketplace order when event.type === 'escrow.funded'
  return true;
}
```

---

## Need Custom Website Integration?

- **Telegram:** **[https://t.me/JanzebBlockdev](https://t.me/JanzebBlockdev)** (`@JanzebBlockdev`)
