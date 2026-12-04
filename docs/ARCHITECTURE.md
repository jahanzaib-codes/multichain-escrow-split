# System Architecture & Technical Specification

## 1. Overview

This platform implements a **Dual-Mode Non-Custodial Escrow & Split-Payment System** on the **TRON Virtual Machine (TVM)** for **USDT TRC20** (`TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t`, 6 decimals).

```text
[Buyer: CEX / Mobile Wallet] ──(TRC20 transfer)──► [CREATE2 Deposit Forwarder (Keyless)]
                                                                 │
                                                         (Lazy Sweep)
                                                                 ▼
[Buyer: TronLink / WalletConnect] ──(approve+deposit)──► [MarketplaceEscrow.sol]
                                                           ├── 20% ─► Platform Treasury (3/5 Multi-Sig)
                                                           ├── 80% ─► Merchant Wallet (Locked)
                                                           └── Refund / Dispute (3/5 Arbiter)
```

---

## 2. Escrow Lifecycle State Machine

1. `AWAITING_PAY` (off-chain quote, 30-min expiry, validates buyer `T...` refund address upfront)
2. `FUNDED` (on-chain escrow locked after 19 solidified TRON blocks / ~57s)
3. `SETTLED` (atomic 20% / 80% split on merchant confirmation)
4. `REFUNDED` (merchant rejection, cancellation, or permissionless post-deadline timeout refund)
5. `DISPUTED` -> `RESOLVED` (frozen until 3-of-5 Multi-Sig Arbiter executes custom bps split)

---

## 3. Core Smart Contract Data Model (`MarketplaceEscrow.sol`)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

struct OrderEscrow {
    address buyerRefund;      // Validated T-address captured at checkout
    address merchantWallet;   // Verified merchant payout wallet (immutable once funded)
    uint128 amount;           // USDT amount in 6 decimals
    uint16  platformFeeBps;   // e.g., 2000 (20.00%) locked at order creation
    uint40  confirmDeadline;  // Unix timestamp enabling permissionless refund
    Status  status;           // NONE, FUNDED, SETTLED, REFUNDED, DISPUTED, RESOLVED
}
```

### Mandatory Security Controls
- **Tether TRC20 Quirks:** Use `SafeERC20`-style low-level call wrappers accepting both empty and `bool(true)` return values; account for Tether's centralized `isBlackListed` check with KYT pre-screening and a time-locked Multi-Sig recovery mechanism.
- **No Arbitrary Withdrawals:** `merchantWallet`, `buyerRefund`, and `platformFeeBps` are locked immutably per `orderId` on deposit. `ADMIN_ROLE` and `ARBITER_ROLE` belong to a **3-of-5 TRON Multi-Sig**.
- **Reentrancy & Checks-Effects-Interactions:** Update `status` before external token transfers and guard state-changing entrypoints with `ReentrancyGuard`.
- **Indexer Finality:** Require **19 solidified blocks** and strictly verify `receipt.result == "SUCCESS"` plus the exact `Transfer` event from the official USDT contract.

---

## 4. TRON Resource Strategy (Bandwidth & Energy)

- Keep at least `0.000001 USDT` ("1 sun") in Platform Treasury and active Merchant wallets so recipient storage slots are already initialized (~64,285 Energy instead of ~130,285 Energy).
- Use automated Energy Rental APIs or TRON Stake 2.0 to reduce per-order settlement fees by 65–80% compared to burning TRX.
- Always run `triggerConstantContract` simulation and enforce explicit `feeLimit` caps before broadcasting relayer transactions.
