# TRON USDT (TRC20) Escrow & Automated Split-Payment Engine

A production-oriented architecture and starter workspace for **non-custodial USDT (TRC20) marketplace escrow**, **atomic revenue splitting** (e.g., 20% platform / 80% merchant), **refunds & multi-sig dispute resolution**, and **exchange-friendly checkout** on the TRON Virtual Machine (TVM).

> **Note:** This is a generic, open-source reference implementation and workspace designed for marketplaces, SaaS platforms, and cross-border booking systems accepting USDT TRC20.

---

## Key Capabilities

- **Dual-Mode Deposit Flow (CEX + Web3):**
  - **Exchange / QR Withdrawals:** Deterministic keyless `CREATE2` deposit forwarders compute a unique `T...` address per order and lazily sweep incoming USDT TRC20 directly into the escrow contract.
  - **Direct Web3 Checkout:** Supports TronLink and WalletConnect `approve` + `deposit` flows.
- **Atomic Split Settlement:** Automatically distributes locked funds on confirmation (e.g., `20%` Platform Treasury / `80%` Merchant Wallet) in a single atomic transaction.
- **Permissionless Timeout Refunds & Multi-Sig Arbitration:** Enforces an on-chain confirmation deadline for auto-refunds and routes contested orders to a 3-of-5 TRON Multi-Sig arbiter.
- **TRON Resource Optimization:** Designed around Stake 2.0 / Energy Rental APIs and the 1-sun (`0.000001 USDT`) warm-wallet pattern to cut TRC20 transfer Energy costs by ~50%+.
- **19-Block Finality Indexer:** Double-entry PostgreSQL ledger synced with TRON Solidity nodes (`contractRet == "SUCCESS"` verification).

---

## Planned Repository Structure

```text
tron-usdt-escrow-split/
├── contracts/          # Solidity (^0.8.20) TVM smart contracts (MarketplaceEscrow, ForwarderFactory)
├── backend/            # TRON indexer, relayer, Energy manager, REST & webhook API
├── frontend/           # Checkout UI (QR + CEX timer + TronLink) & Merchant/Admin dashboards
├── docs/
│   └── ARCHITECTURE.md # System architecture, state machine, security checklist & TRON specs
├── .gitignore
├── LICENSE             # MIT License
└── README.md
```

---

## Getting Started (Next Steps)

1. Open this folder (`tron-usdt-escrow-split`) as a new workspace.
2. Review [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the contract structs, state machine, and security requirements.
3. Build and test **Phase 1** (`contracts/MarketplaceEscrow.sol` & `contracts/ForwarderFactory.sol`) on TRON **Nile Testnet**.
4. Implement **Phase 2** (`backend/` indexer, double-entry ledger, and relayer) and **Phase 3** (`frontend/` checkout UI).

---

## License

Released under the [MIT License](LICENSE).
