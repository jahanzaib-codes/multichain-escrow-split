# Multi-Chain Specification Matrix

Reference configuration for supported networks, token standards, finality thresholds, and gas/resource optimization strategies.

## 1. Network Matrix

| Chain | Canonical ID | VM | Primary Stablecoins | Native Token | Finality Rule for `FUNDED` | Multi-Sig Arbiter |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Ethereum** | `eip155:1` | EVM | `USDT` (6), `USDC` (6) | `ETH` (18) | `finalized` block tag (~2 epochs / ~12.8 min) or configurable risk policy | Safe (3-of-5) |
| **Base** | `eip155:8453` | EVM | `USDC` (6) | `ETH` (18) | L2 `safe` / `finalized` or N confirmations per risk tier | Safe (3-of-5) |
| **Arbitrum One** | `eip155:42161` | EVM | `USDT` (6), `USDC` (6) | `ETH` (18) | L2 `safe` / `finalized` | Safe (3-of-5) |
| **Polygon PoS** | `eip155:137` | EVM | `USDT` (6), `USDC` (6) | `POL` (18) | Milestone finality / >= 128 blocks | Safe (3-of-5) |
| **BNB Smart Chain** | `eip155:56` | EVM | `USDT` (18), `USDC` (18) | `BNB` (18) | Fast finality (>= 15 blocks) | Safe (3-of-5) |
| **Solana** | `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp` | SVM | `USDC` (6), `USDT` (6) | `SOL` (9) | `commitment: "finalized"` (~32 slots / ~13s) | Squads v4 (3-of-5) |
| **TRON** | `tron:mainnet` | TVM | `USDT` (6), `USDC` (6) | `TRX` (6) | 19 solidified blocks (~57s) + `contractRet == "SUCCESS"` | TRON 3-of-5 Multi-Sig |
| **TON** *(Planned)* | `ton:mainnet` | TON VM | `USDT` Jetton (6) | `TON` (9) | Masterchain block confirmation | Multi-Sig Wallet v2 |

---

## 2. Token Decimal & Address Validation Rules

- **Never hardcode `6` decimals:** Always read decimals from the canonical token registry (e.g., BSC `USDT` and `USDC` use `18` decimals; Ethereum/Solana/TRON `USDT` use `6` decimals; `SOL` uses `9` lamports; `TRX` uses `6` sun).
- **Strict Address Normalization:**
  - **EVM:** Validate EIP-55 checksum / 20-byte hex.
  - **Solana:** Validate Base58 32-byte Ed25519 Pubkey; verify off-curve status when deriving PDAs/ATAs.
  - **TRON:** Validate Base58Check `T...` prefix (`0x41` mainnet byte) before converting to hex for TVM calls.

---

## 3. Gas, Energy & Fee Relayer Strategy

| Ecosystem | Relayer / Fee Sponsorship Mechanism |
| :--- | :--- |
| **EVM** | EIP-1559 dynamic priority fee cap + ERC-2771 / Permit2 meta-transactions + optional Paymaster (ERC-4337) |
| **Solana** | Fee-payer relayer signs settlement/refund tx, sets dynamic `ComputeBudgetProgram` priority fees via Helius/Jito RPC, and reclaims PDA rent on close |
| **TRON** | Automated Stake 2.0 / Energy Rental API + 1-sun warm-wallet invariant + `triggerConstantContract` simulation with explicit `feeLimit` |
