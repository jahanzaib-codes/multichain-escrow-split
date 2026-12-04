# Multi-Chain Crypto Escrow & Automated Split-Payment Engine

[![Telegram](https://img.shields.io/badge/Telegram-%40JanzebBlockdev-26A5E4?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/JanzebBlockdev)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge)](LICENSE)
[![Chains](https://img.shields.io/badge/Chains-EVM%20%7C%20Solana%20%7C%20TRON%20%7C%20TON-6366F1?style=for-the-badge)](#supported-blockchains--token-standards)

A production-oriented, non-custodial **multi-chain escrow and atomic revenue-splitting engine** supporting **EVM networks** (Ethereum, Arbitrum, Base, Optimism, Polygon, BNB Chain), **Solana (SVM)**, **TRON (TVM)**, and an extensible adapter layer for **TON** and **Move-based chains (Sui / Aptos)**.

Designed for Web3 marketplaces, SaaS platforms, freelance networks, and cross-border booking systems accepting **USDT, USDC, and native gas tokens** with programmable fee splits (e.g., `20%` Platform Treasury / `80%` Merchant Wallet), permissionless timeout refunds, and multi-sig dispute resolution.

---

## Supported Blockchains & Token Standards

| Ecosystem | Networks | Token Standards | Deposit & Escrow Mechanism |
| :--- | :--- | :--- | :--- |
| **EVM** | Ethereum, Arbitrum, Base, Optimism, Polygon, BNB Chain | ERC-20 (`USDT`, `USDC`, `DAI`) + Native (`ETH`, `BNB`, `POL`) | `CREATE2` Forwarders (CEX/QR) + `Permit2` / `approve + deposit` (`EscrowVault.sol`) |
| **Solana (SVM)** | Solana Mainnet / Devnet | SPL & Token-2022 (`USDC`, `USDT`) + Native `SOL` | Deterministic Per-Order PDA Vaults & ATAs (Anchor Program) |
| **TRON (TVM)** | TRON Mainnet / Nile Testnet | TRC-20 (`USDT`, `USDC`) + `TRX` | Keyless `CREATE2` Forwarders + Stake 2.0 / Energy Rental (`TronEscrowVault.sol`) |
| **TON** *(Extensible)* | TON Mainnet / Testnet | Jettons (`USDT`) + `TON` | Bounceable Jetton Wallet Escrow (Tact / FunC) |

---

## Key Capabilities

- **Chain-Agnostic Order State Machine:** Every order shares one canonical lifecycle (`AWAITING_PAY` → `FUNDED` → `SETTLED` / `REFUNDED` / `DISPUTED` → `RESOLVED`) regardless of which blockchain the buyer pays on.
- **Dual-Mode Checkout (CEX / Exchange + Web3 Wallet):**
  - **Exchange / QR Withdrawals:** Deterministic per-order deposit addresses (`CREATE2` on EVM/TRON, PDAs/ATAs on Solana) so users can pay directly from Binance, OKX, Bybit, or any mobile wallet.
  - **Direct Web3 Checkout:** Supports MetaMask / WalletConnect / EIP-2612 & Permit2 (EVM), Phantom / Solflare (Solana), and TronLink (TRON).
- **Atomic Split Settlement:** Distributes locked funds on confirmation (e.g., `20%` Platform Treasury / `80%` Merchant Wallet) in a single atomic on-chain transaction/instruction.
- **Permissionless Timeout Refunds & Multi-Sig Arbitration:** Enforces an on-chain confirmation deadline for trustless auto-refunds and routes contested orders to a threshold Multi-Sig arbiter (`Safe` / `Squads` / TRON 3-of-5).
- **Finality-Aware Indexers & Double-Entry Ledger:** Chain-specific finality guards (EVM finalized blocks, Solana `finalized` commitment, TRON 19 solidified blocks) backed by an idempotent PostgreSQL ledger.

---

## Repository Structure

```text
multichain-escrow-split/
├── contracts/
│   ├── evm/                  # Solidity (^0.8.24) Foundry/Hardhat contracts (EscrowVault, ForwarderFactory)
│   ├── solana/               # Rust / Anchor SVM escrow program (PDA vaults & atomic SPL split)
│   ├── tron/                 # Solidity (^0.8.20) TVM contracts + Stake 2.0 / Energy optimizations
│   └── ton/                  # TON Jetton escrow module (Phase 4 adapter)
├── backend/
│   ├── chain-adapters/       # Unified IChainEscrowAdapter interface (quote, deposit address, settle, refund)
│   ├── indexers/             # Chain-specific finality watchers & event parsers (EVM, Solana, TRON)
│   ├── relayers/             # Gas sponsorship, TRON Energy rental, Solana priority-fee & sweep relayers
│   ├── ledger/               # Double-entry PostgreSQL ledger & webhook outbox
│   └── api/                  # REST API for orders, quotes, merchant payouts, and disputes
├── frontend/                 # Multi-chain Checkout UI (Chain/Token picker, QR/CEX timer, Wallet connect)
├── packages/
│   └── shared-types/         # Canonical ChainId registry, token decimals, order state types
├── docs/
│   ├── ARCHITECTURE.md       # Unified state machine, VM architectures & security controls
│   └── CHAIN_MATRIX.md       # Finality, fee optimization, and token-quirk specs per blockchain
├── .gitignore
├── LICENSE                   # MIT License
└── README.md
```

---

## Implementation Roadmap

1. **Phase 1 — Core Smart Contracts & Programs:**
   - Implement & unit-test `contracts/evm` (Foundry) on Sepolia / Base Sepolia.
   - Implement & test `contracts/solana` (Anchor) on Solana Devnet.
   - Implement & test `contracts/tron` on TRON Nile Testnet.
2. **Phase 2 — Chain Adapters, Indexers & Relayers:**
   - Build `packages/shared-types` and `backend/chain-adapters` (`IChainEscrowAdapter`).
   - Implement finality-aware indexers, double-entry PostgreSQL ledger, and gas/Energy relayers.
3. **Phase 3 — Multi-Chain Checkout UI & Dashboards:**
   - Build chain/token selector UI, CEX withdrawal countdown + QR view, and wallet adapters (Wagmi/Viem, Solana Wallet Adapter, TronWeb).
4. **Phase 4 — Additional Chain Extensions:**
   - Add TON Jetton and Sui/Aptos Move adapters via `IChainEscrowAdapter`.

---

## Documentation

- [System Architecture & Security Specification](docs/ARCHITECTURE.md)
- [Multi-Chain Specification Matrix](docs/CHAIN_MATRIX.md)

---

## Contact & Custom Integration

Need a custom multi-chain escrow deployment, payment gateway integration, or marketplace smart contract architecture? Reach out directly on Telegram:

- **Telegram:** [@JanzebBlockdev](https://t.me/JanzebBlockdev) *(Click to message directly)*

[![Chat on Telegram](https://img.shields.io/badge/Message%20on%20Telegram-%40JanzebBlockdev-26A5E4?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/JanzebBlockdev)

---

## License

Released under the [MIT License](LICENSE).
