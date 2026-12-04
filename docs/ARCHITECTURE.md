# Multi-Chain System Architecture & Technical Specification

## 1. Overview

This platform implements a **Chain-Agnostic, Non-Custodial Escrow & Atomic Split-Payment Architecture** across **EVM** (Ethereum, Arbitrum, Base, Optimism, Polygon, BSC), **Solana (SVM)**, **TRON (TVM)**, and extensible adapters (**TON**, **Sui / Aptos**).

```text
                        ┌───────────────────────────────────────────┐
                        │        Unified Checkout & Order API       │
                        │   (Chain Selector · Quote · Refund Addr)  │
                        └─────────────────────┬─────────────────────┘
                                              │
                         IChainEscrowAdapter  ▼
       ┌──────────────────────────┬──────────────────────────┬──────────────────────────┐
       │       EVM Adapter        │      Solana Adapter      │       TRON Adapter       │
       │  (Ethereum/Base/Arb/BSC) │          (SVM)           │          (TVM)           │
       └─────────────┬────────────┴─────────────┬────────────┴─────────────┬────────────┘
                     │                          │                          │
      CEX / QR       ▼            CEX / QR      ▼           CEX / QR       ▼
  [CREATE2 Forwarder]       [Order PDA + ATA]          [CREATE2 Forwarder]
          │ (Sweep)                  │                          │ (Lazy Sweep)
          ▼                          ▼                          ▼
  [EscrowVault.sol]          [Anchor Escrow Program]    [TronEscrowVault.sol]
   ├── Fee% -> Treasury       ├── Fee% -> Treasury ATA   ├── Fee% -> Treasury (3/5)
   ├── Net% -> Merchant       ├── Net% -> Merchant ATA   ├── Net% -> Merchant
   └── Refund / Arbiter       └── Refund / Squads Arb    └── Refund / 3-of-5 Arb
```

---

## 2. Canonical Escrow Lifecycle State Machine

Regardless of the underlying blockchain, every order follows one deterministic state machine tracked in both the on-chain contract/program and the off-chain PostgreSQL double-entry ledger:

1. **`AWAITING_PAY`**
   - Off-chain quote generated with chain, token address/mint, exact decimals, `platformFeeBps`, and quote expiry (e.g., 30 min).
   - Captures and checksum-validates the buyer's on-chain refund address (EIP-55 for EVM, Base58 Pubkey for Solana, Base58Check `T...` for TRON) before displaying deposit instructions.
2. **`FUNDED`**
   - Funds are locked in the chain's escrow vault/PDA and confirmed past that network's **finality threshold**.
   - `merchantWallet`, `buyerRefund`, `token`, `amount`, and `platformFeeBps` are immutable on-chain.
3. **`SETTLED`**
   - Triggered on merchant fulfillment/confirmation (or auto-release if configured).
   - Executes an **atomic split**: `platformFee = amount * platformFeeBps / 10_000` to Platform Treasury, remainder to Merchant Wallet.
4. **`REFUNDED`**
   - Triggered by merchant cancellation or **permissionless timeout refund** once `block.timestamp > confirmDeadline` (or Solana `Clock::get()?.unix_timestamp > confirm_deadline`).
5. **`DISPUTED` → `RESOLVED`**
   - Either party or the relayer freezes the order before settlement/timeout.
   - Only the chain's **Multi-Sig Arbiter** (`Safe` on EVM, `Squads` on Solana, `3-of-5 Multi-Sig` on TRON) can execute a custom split (`buyerBps + merchantBps + feeBps == 10_000`).

---

## 3. Per-VM Smart Contract / Program Models

### A. EVM (`contracts/evm/EscrowVault.sol`)

- **Language & Toolchain:** Solidity `^0.8.24`, Foundry (`forge`), OpenZeppelin (`SafeERC20`, `ReentrancyGuard`, `AccessControl`).
- **Deposit Modes:**
  - *Direct Web3:* `Permit2` signature or `approve` + `deposit(orderId, token, amount, ...)`.
  - *CEX / QR:* `DepositForwarderFactory` deploys deterministic `CREATE2` minimal proxies per `orderId`; `sweepAndDeposit` pulls ERC-20 or native asset into `EscrowVault` in one call.
- **Native Asset Support:** Supports `address(0)` (ETH/BNB/POL) alongside ERC-20 tokens (`USDT`, `USDC`, etc.), accounting for 6-decimal vs 18-decimal tokens (e.g., BSC USDT uses 18 decimals; Ethereum/Arbitrum/Base USDT/USDC use 6 decimals).

### B. Solana (`contracts/solana/programs/escrow_vault`)

- **Language & Toolchain:** Rust + Anchor Framework, supporting both **SPL Token** and **Token-2022** (`anchor-spl::token_interface`).
- **PDA & Vault Design:**
  - Order State PDA: `seeds = [b"escrow", order_id.as_bytes()]`
  - Vault Token Account (ATA): owned by the Order State PDA (authority = PDA).
  - *CEX / QR:* Buyers withdrawing from a CEX transfer directly to the deterministic Vault ATA address; `activate_deposit` validates balance >= expected amount and locks the order.
  - *Rent Reclaim:* On `settle` or `refund`, the vault ATA and order PDA are closed and SOL rent is returned to the fee-payer/relayer.

### C. TRON (`contracts/tron/TronEscrowVault.sol`)

- **Language & Toolchain:** Solidity `^0.8.20` compiled for TVM (TronBox / Foundry + TronWeb relayer).
- **Resource Optimization:**
  - Maintain `>= 0.000001 USDT` ("1 sun") in Platform Treasury and active Merchant wallets so recipient TRC20 storage slots remain initialized (~64k Energy instead of ~130k Energy).
  - Use **Stake 2.0** or automated **Energy Rental APIs** instead of burning TRX, and simulate with `triggerConstantContract` before broadcast.

---

## 4. Unified Backend Adapter Interface (`IChainEscrowAdapter`)

All chain-specific logic sits behind a common TypeScript/Go service interface in `backend/chain-adapters/`:

```ts
export interface IChainEscrowAdapter {
  readonly chainId: CanonicalChainId; // e.g. 'eip155:1', 'eip155:8453', 'solana:mainnet', 'tron:mainnet'

  validateAddress(address: string): boolean;
  deriveDepositAddress(orderId: string, token: string): Promise<DepositInstruction>;
  getFinalizedDeposit(orderId: string): Promise<OnChainDeposit | null>;
  buildDirectDepositTx(params: DepositParams): Promise<UnsignedTxPayload>;
  executeSettle(orderId: string): Promise<TxReceipt>;
  executeRefund(orderId: string): Promise<TxReceipt>;
  executeResolveDispute(orderId: string, split: DisputeSplit): Promise<TxReceipt>;
}
```

---

## 5. Cross-Chain Security Controls

1. **Non-Standard Token Return Values:** Use `SafeERC20` (EVM) and safe low-level call wrappers (TRON) to handle tokens like Ethereum/TRON `USDT` whose `transfer`/`transferFrom` omits a `bool` return value.
2. **Fee-on-Transfer & Blacklist Protection:** Measure actual balance delta (`balanceAfter - balanceBefore`) on deposit/sweep rather than trusting input `amount`. Screen addresses via KYT before deposit; maintain time-locked multi-sig recovery if a centralized stablecoin issuer freezes an address.
3. **Immutable Order Economics:** `merchantWallet`, `buyerRefund`, `token`, `amount`, and `platformFeeBps` are committed at deposit time and cannot be mutated by admins.
4. **Reorg & Finality Protection:** Never mark an order `FUNDED` on `processed` / `latest` / `0-conf`. Wait for chain finality (see [CHAIN_MATRIX.md](CHAIN_MATRIX.md)).
5. **Idempotent Double-Entry Ledger:** Key ledger journal entries by `(chainId, txHash, logIndex/instructionIndex)` to prevent double-crediting on indexer restarts or RPC failovers.
