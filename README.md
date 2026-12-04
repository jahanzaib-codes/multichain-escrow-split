# Multi-Chain Crypto Escrow & Automated Split-Payment Engine

[![Telegram](https://img.shields.io/badge/Telegram-%40JanzebBlockdev-26A5E4?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/JanzebBlockdev)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge)](LICENSE)
[![Chains](https://img.shields.io/badge/Chains-EVM%20%7C%20Solana%20%7C%20TRON%20%7C%20TON-6366F1?style=for-the-badge)](#supported-blockchains--token-standards)
[![Stablecoins](https://img.shields.io/badge/Tokens-USDT%20%7C%20USDC%20%7C%20Native-0EA5E9?style=for-the-badge)](#supported-blockchains--token-standards)

Enterprise-grade, non-custodial **multi-chain crypto escrow and automated split-payment smart contracts** engineered for **Ethereum, Base, Arbitrum, Polygon, BNB Smart Chain (BSC), Solana (SPL / Token-2022), TRON (USDT TRC-20), and TON**.

Built for Web3 marketplaces, freelance & gig platforms, P2P / OTC escrow desks, SaaS billing, and cross-border booking systems that need **trustless USDT/USDC escrow**, **instant atomic revenue splitting** (e.g., `20%` Platform Fee / `80%` Seller Payout), **exchange-friendly (CEX) deposit addresses**, **permissionless timeout refunds**, and **multi-sig dispute resolution**.

> Looking to deploy or customize a multi-chain crypto payment gateway, USDT TRC-20 / ERC-20 / SPL escrow, or automated split-payment platform? **[Message @JanzebBlockdev on Telegram](https://t.me/JanzebBlockdev)**

---

## Why This Multi-Chain Escrow Architecture?

- **True Non-Custodial Settlement:** Funds are locked inside immutable on-chain smart contracts (EVM/TRON) or Program Derived Addresses (Solana PDAs) — never held in a centralized hot wallet.
- **Atomic Split Payouts in One Transaction:** On confirmation, the contract distributes `platformFeeBps` directly to your Platform Treasury and the net payout to the Merchant/Seller in a single atomic transaction.
- **Accept Payments Directly from Exchanges (Binance, OKX, Bybit):** Deterministic keyless `CREATE2` deposit forwarders (EVM & TRON) and per-order PDA vaults (Solana) generate a unique deposit address per order so buyers can pay via CEX withdrawals or QR codes without connecting a browser wallet.
- **Direct Web3 Wallet Checkout:** Seamless support for MetaMask, WalletConnect, Rabby, Phantom, Solflare, and TronLink.
- **Permissionless Timeout Refunds:** Every order embeds an immutable `confirmDeadline`. If a merchant fails to confirm delivery before expiry, the buyer (or any relayer) can trigger an on-chain refund trustlessly.
- **3-of-5 Multi-Sig Dispute Arbitration:** Contested orders freeze funds on-chain until an authorized Multi-Sig arbiter (`Safe` on EVM, `Squads` on Solana, `3-of-5 Multi-Sig` on TRON) executes a custom basis-point (`bps`) split.
- **Finality-First & Stablecoin-Quirk Safe:** Handles non-standard `USDT` return values on Ethereum/TRON, per-chain token decimal differences (`18` decimals on BSC vs `6` on Ethereum/Solana/TRON), and balance-delta accounting.

---

## Supported Blockchains & Token Standards

| Blockchain Ecosystem | Supported Networks | Token Standards | Escrow & Split Mechanism |
| :--- | :--- | :--- | :--- |
| **EVM** | Ethereum, Base, Arbitrum, Optimism, Polygon, BNB Chain | ERC-20 (`USDT`, `USDC`, `DAI`) & Native (`ETH`, `BNB`, `POL`) | `EscrowVault.sol` + `CREATE2` `DepositForwarderFactory.sol` |
| **Solana (SVM)** | Solana Mainnet / Devnet | SPL & Token-2022 (`USDC`, `USDT`) & Native `SOL` | Rust / Anchor `escrow_vault` PDA Vaults + Rent Reclaim |
| **TRON (TVM)** | TRON Mainnet / Nile Testnet | TRC-20 (`USDT`, `USDC`) & `TRX` | `TronEscrowVault.sol` + Stake 2.0 / Energy & 1-Sun Optimization |
| **TON** *(Extensible)* | TON Mainnet / Testnet | Jettons (`USDT`) & `TON` | Unified `IChainEscrowAdapter` Jetton Escrow |

---

## Real-World Use Cases

- **Freelance & Digital Service Marketplaces:** Hold client USDT/USDC in escrow until milestone approval, then split platform commission and freelancer payout automatically.
- **E-Commerce & Cross-Border Booking Platforms:** Lock customer payments from any chain or CEX withdrawal, auto-refund on merchant no-show, and settle instantly on fulfillment.
- **P2P / OTC Crypto Escrow & Digital Asset Marketplaces:** Protect buyers and sellers with immutable payout addresses, finality verification, and multi-sig arbitration.
- **Multi-Vendor SaaS & Affiliate Revenue Sharing:** Route incoming crypto subscriptions or invoice payments across treasury, vendor, and partner wallets with zero manual accounting.

---

## Security & Engineering Standards

- **Checks-Effects-Interactions & Reentrancy Guards:** State transitions occur before external token transfers; every mutable entrypoint is protected against reentrancy.
- **Immutable Order Economics:** `buyerRefund`, `merchantWallet`, `token`, `amount`, and `platformFeeBps` are locked per `orderId` at deposit time and cannot be altered by admins.
- **Idempotent Double-Entry Accounting:** Ledger entries and webhooks key off `(chainId, txHash, eventIndex)` alongside chain finality checks (Ethereum finalized epochs, Solana `finalized` commitment, TRON 19 solidified blocks).
- **Zero-Float Integer Math:** All split calculations use strict `bigint` / `uint256` / `u64` basis-point math (`10,000 bps = 100%`) to eliminate rounding drift.

---

## Quick Verification (Shared Multi-Chain Core)

Run the unit test suite for the canonical multi-chain registry, address validators, and integer split-math engine (requires Node.js 22+):

```bash
node --test packages/shared-types/test/shared-types.test.ts
```

Explore the technical specifications:
- [System Architecture & Security Specification](docs/ARCHITECTURE.md)
- [Multi-Chain Network, Finality & Gas Matrix](docs/CHAIN_MATRIX.md)

---

## Frequently Asked Questions (FAQ)

<details>
<summary><strong>Can buyers pay from Binance, Bybit, or OKX without a Web3 wallet?</strong></summary>

Yes. Each order generates a deterministic deposit address (`CREATE2` forwarder on EVM/TRON or a per-order PDA/ATA on Solana). Buyers simply withdraw USDT or USDC from their exchange to that address, and the relayer/contract verifies finality and locks the funds into escrow.
</details>

<details>
<summary><strong>How does the smart contract handle different USDT decimals across chains?</strong></summary>

The canonical registry in `packages/shared-types` tracks exact token decimals per chain (for example, `18` decimals for BSC `USDT`/`USDC` versus `6` decimals for Ethereum, Arbitrum, Polygon, Solana, and TRON) and validates addresses strictly per VM family.
</details>

<details>
<summary><strong>What happens if the merchant never delivers or goes offline?</strong></summary>

Every escrow order has an on-chain `confirmDeadline`. Once that timestamp passes without settlement or an active dispute, anyone (the buyer or an automated relayer) can execute a permissionless timeout refund returning 100% of locked funds to `buyerRefund`.
</details>

---

## Custom Development & Client Support

Need a **custom multi-chain crypto escrow system**, **USDT TRC-20 / ERC-20 / Solana split-payment integration**, **Web3 checkout UI**, or **smart contract audit-ready deployment** for your marketplace or platform?

- **Direct Telegram:** **[https://t.me/JanzebBlockdev](https://t.me/JanzebBlockdev)** (`@JanzebBlockdev`)

[![Contact @JanzebBlockdev on Telegram](https://img.shields.io/badge/Hire%20%2F%20Consult%20on%20Telegram-%40JanzebBlockdev-26A5E4?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/JanzebBlockdev)

---

## License

Released under the [MIT License](LICENSE).
