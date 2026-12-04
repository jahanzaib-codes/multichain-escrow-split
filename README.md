# Multi-Chain Crypto Payment Gateway & Escrow SDK

[![Telegram](https://img.shields.io/badge/Telegram-%40JanzebBlockdev-26A5E4?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/JanzebBlockdev)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge)](LICENSE)
[![Chains](https://img.shields.io/badge/Chains-EVM%20%7C%20Solana%20%7C%20TRON%20%7C%20TON-6366F1?style=for-the-badge)](#supported-blockchains--token-standards)
[![Website SDK](https://img.shields.io/badge/Website%20Integration-REST%20%2B%20Embed%20SDK%20%2B%20Webhooks-10B981?style=for-the-badge)](docs/WEBSITE_INTEGRATION.md)

A production-oriented, non-custodial **multi-chain crypto payment gateway, escrow vault, and programmable split-payment SDK** for **Ethereum, Base, Arbitrum, Polygon, BNB Smart Chain, Solana (SPL / Token-2022), TRON (TRC-20), and TON**.

Built for **SaaS platforms, e-commerce storefronts, Web3 marketplaces, freelance networks, and API-driven payment portals** that want to embed a **drop-in website crypto checkout widget**, accept **USDT, USDC, or native assets**, configure **custom platform fee splits** (e.g., `2.5%` gateway fee or multi-vendor payouts), verify **HMAC-signed webhooks**, and support both **Web3 wallets** and **exchange (CEX) QR transfers**.

> Need a custom multi-chain crypto checkout, smart contract escrow, or split-payment integration on your website? **[Message @JanzebBlockdev on Telegram](https://t.me/JanzebBlockdev)**

---

## Key Capabilities

- **Drop-In Website Checkout SDK (`frontend/sdk/`):** Embed a responsive multi-chain payment modal into any HTML, React, Next.js, or SaaS website in minutes — complete with chain/token switching, QR/CEX deposit view, countdown timer, and refund address validation.
- **HMAC-Signed Merchant Webhooks (`backend/api/`):** Cryptographically signed `X-Escrow-Signature` webhook verification (`escrow.funded`, `escrow.settled`, `escrow.refunded`) with timestamp replay protection.
- **Programmable Basis-Point Revenue Splits:** Set any custom fee (`0` to `5000` bps) per order on-chain so treasury fees and merchant payouts settle atomically in a single transaction.
- **Dual Payment UX (Web3 Wallets + Exchange Withdrawals):** Supports MetaMask, WalletConnect, Phantom, Solflare, and TronLink alongside deterministic `CREATE2` (EVM/TRON) and PDA/ATA (Solana) deposit addresses for direct CEX withdrawals.
- **Permissionless Timeout Refunds & Multi-Sig Arbitration:** Immutable `confirmDeadline` enables trustless buyer refunds on expiry, while contested orders escalate to a Multi-Sig arbiter (`Safe` on EVM, `Squads` on Solana, TRON Multi-Sig).
- **Double-Entry Ledger & Finality Guards:** Idempotent `(chainId, txHash, eventIndex)` accounting with strict zero-trial-balance verification and per-chain finality thresholds.

---

## Supported Blockchains & Token Standards

| Blockchain Ecosystem | Supported Networks | Token Standards | Escrow & Split Mechanism |
| :--- | :--- | :--- | :--- |
| **EVM** | Ethereum, Base, Arbitrum, Optimism, Polygon, BNB Chain | ERC-20 (`USDT`, `USDC`, `DAI`) & Native (`ETH`, `BNB`, `POL`) | `EscrowVault.sol` + `CREATE2` `DepositForwarderFactory.sol` |
| **Solana (SVM)** | Solana Mainnet / Devnet | SPL & Token-2022 (`USDC`, `USDT`) & Native `SOL` | Rust / Anchor `escrow_vault` PDA Vaults + Rent Reclaim |
| **TRON (TVM)** | TRON Mainnet / Nile Testnet | TRC-20 (`USDT`, `USDC`) & `TRX` | `TronEscrowVault.sol` + `SafeTRC20` |
| **TON** *(Extensible)* | TON Mainnet / Testnet | Jettons (`USDT`) & `TON` | Unified `IChainEscrowAdapter` Jetton Escrow |

---

## Website Integration Preview

Any storefront or SaaS backend creates a checkout order via `POST /orders`, embeds the checkout widget (`frontend/sdk/escrow-checkout.js`), and verifies fulfillment webhooks with `verifyWebhookSignature`:

```js
import { mountEscrowCheckout } from './frontend/sdk/escrow-checkout.js';

mountEscrowCheckout('#checkout-root', {
  apiBaseUrl: 'https://api.yourstore.com',
  merchantWallet: '0x2222222222222222222222222222222222222222',
  platformTreasury: '0x3333333333333333333333333333333333333333',
  platformFeeBps: 250, // 2.50% programmable platform fee
  amountDisplay: '149.00',
  onFunded: (order) => console.log('Order funded on-chain:', order.quote.orderId)
});
```

See [docs/WEBSITE_INTEGRATION.md](docs/WEBSITE_INTEGRATION.md) for the full backend + frontend integration guide and open `frontend/demo/index.html` to preview the checkout UI.

---

## Real-World Use Cases

- **E-Commerce & SaaS Subscription Portals:** Accept multi-chain USDT/USDC directly on your checkout page with instant webhook confirmation.
- **Freelance & Digital Service Marketplaces:** Lock milestone funds in non-custodial escrow and release net payouts plus platform commission atomically.
- **P2P / OTC Trading & Digital Goods Stores:** Protect buyers and sellers with immutable payout wallets, timeout refunds, and multi-sig dispute resolution.
- **Multi-Vendor & Affiliate Revenue Sharing:** Split incoming crypto checkout payments between platform treasury, vendors, and partners without manual reconciliation.

---

## Security & Engineering Standards

- **Checks-Effects-Interactions & Reentrancy Guards:** State updates occur strictly before external transfers; all mutable contract entrypoints are reentrancy-guarded.
- **Safe Stablecoin Handling:** Handles non-standard `USDT` return values on Ethereum/TRON and enforces balance-delta verification on deposit.
- **Per-Chain Decimal Precision:** Tracks exact token decimals (`18` on BSC `USDT`/`USDC` vs `6` on Ethereum/Solana/TRON) using integer-only `bigint` / `uint256` / `u64` math.
- **Idempotent Accounting:** Double-entry ledger rejects unbalanced entries and prevents duplicate event crediting on indexer replays.

---

## Quick Verification

Run all workspace unit and HTTP integration tests (Node.js 22+):

```bash
node --test packages/shared-types/test/shared-types.test.ts backend/chain-adapters/test/adapters.test.ts backend/ledger/test/ledger.test.ts backend/api/test/api.test.ts
```

Technical documentation:
- [Website Payment Integration Guide](docs/WEBSITE_INTEGRATION.md)
- [System Architecture & Security Specification](docs/ARCHITECTURE.md)
- [Multi-Chain Network, Finality & Gas Matrix](docs/CHAIN_MATRIX.md)

---

## Frequently Asked Questions (FAQ)

<details>
<summary><strong>How do I integrate this crypto escrow checkout into my existing website?</strong></summary>

Call `POST /orders` from your server (or via the checkout SDK), render the drop-in checkout widget (`frontend/sdk/escrow-checkout.js`), and listen for HMAC-SHA256 signed webhook events (`escrow.funded`, `escrow.settled`, `escrow.refunded`) on your backend.
</details>

<details>
<summary><strong>Can customers pay from Binance, Bybit, or OKX without connecting MetaMask or Phantom?</strong></summary>

Yes. Each order derives a deterministic deposit address (`CREATE2` forwarder on EVM/TRON or a per-order PDA/ATA on Solana), allowing buyers to pay via exchange withdrawal or mobile wallet QR scan.
</details>

<details>
<summary><strong>Can I customize the split fee percentage per order or merchant?</strong></summary>

Yes. `platformFeeBps` is configurable per order (`0` to `5000` bps, e.g., `250` bps = `2.50%`), locked immutably on-chain at deposit time.
</details>

---

## Custom Development & Client Support

Looking for a **custom website crypto payment gateway**, **multi-chain USDT/USDC escrow integration**, **Solana/EVM/TRON smart contracts**, or **full-stack Web3 checkout deployment**?

- **Direct Telegram:** **[https://t.me/JanzebBlockdev](https://t.me/JanzebBlockdev)** (`@JanzebBlockdev`)

[![Contact @JanzebBlockdev on Telegram](https://img.shields.io/badge/Hire%20%2F%20Consult%20on%20Telegram-%40JanzebBlockdev-26A5E4?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/JanzebBlockdev)

---

## License

Released under the [MIT License](LICENSE).
