import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ChainAdapterRegistry,
  EvmEscrowAdapter,
  SolanaEscrowAdapter,
  TronEscrowAdapter
} from '../src/index.ts';
import type { OrderEscrowQuote } from '../../../packages/shared-types/src/index.ts';

const baseQuote: OrderEscrowQuote = {
  orderId: 'order-1001',
  chainId: 'eip155:8453',
  tokenSymbol: 'USDC',
  tokenAddressOrMint: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  decimals: 6,
  amountAtomic: 250_000_000n,
  platformFeeBps: 2000,
  buyerRefundAddress: '0x1111111111111111111111111111111111111111',
  merchantWallet: '0x2222222222222222222222222222222222222222',
  platformTreasury: '0x3333333333333333333333333333333333333333',
  confirmDeadlineUnix: 1_900_000_000,
  expiresAtUnix: 1_899_900_000
};

describe('ChainAdapterRegistry & VM adapters', () => {
  it('routes EVM, Solana, and TRON adapters and enforces TRON finality + contractRet checks', async () => {
    const evm = new EvmEscrowAdapter({
      chainId: 'eip155:8453',
      escrowVaultAddress: '0x4444444444444444444444444444444444444444',
      forwarderFactoryAddress: '0x5555555555555555555555555555555555555555',
      rpcGateway: {
        async computeCreate2Address(_factory, orderId) {
          return `0xforwarder_${orderId}`;
        },
        async fetchFinalizedDeposit() {
          return {
            chainId: 'eip155:8453',
            orderId: 'order-1001',
            txHash: '0xabc',
            eventIndex: 0,
            amountAtomic: 250_000_000n,
            confirmations: 12,
            finalized: true
          };
        },
        async encodeDepositCalldata(quote) {
          return `0xcalldata:${quote.orderId}`;
        },
        async submitVaultAction(_action, orderId) {
          return { chainId: 'eip155:8453', txHash: `0xtx_${orderId}`, success: true, blockOrSlot: 100 };
        }
      }
    });

    const solana = new SolanaEscrowAdapter({
      programId: 'Escrow1111111111111111111111111111111111111',
      rpcGateway: {
        async deriveVaultAta() {
          return '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
        },
        async fetchFinalizedOrderDeposit() {
          return null;
        },
        async buildDepositInstructionBase64(quote) {
          return Buffer.from(quote.orderId).toString('base64');
        },
        async sendProgramInstruction(_ix, orderId) {
          return { chainId: 'solana:mainnet', txHash: `sig_${orderId}`, success: true, blockOrSlot: 55 };
        }
      }
    });

    const tron = new TronEscrowAdapter({
      vaultAddress: 'TVault111111111111111111111111111111',
      forwarderFactoryAddress: 'TFactory1111111111111111111111111111',
      rpcGateway: {
        async computeCreate2Base58Address() {
          return 'TForwarder1111111111111111111111111';
        },
        async fetchSolidifiedDeposit() {
          return {
            chainId: 'tron:mainnet',
            orderId: 'order-1002',
            txHash: 'tronhash',
            eventIndex: 0,
            amountAtomic: 100_000_000n,
            confirmations: 19,
            finalized: true,
            contractRet: 'OUT_OF_ENERGY'
          };
        },
        async buildTriggerSmartContractTx() {
          return 'tron-tx-hex';
        },
        async broadcastWithEnergyBudget(_method, orderId) {
          return { chainId: 'tron:mainnet', txHash: `tron_${orderId}`, success: true, blockOrSlot: 999 };
        }
      }
    });

    const registry = new ChainAdapterRegistry().register(evm).register(solana).register(tron);

    assert.deepEqual(registry.listSupportedChains(), ['eip155:8453', 'solana:mainnet', 'tron:mainnet']);

    const evmDeposit = await registry.get('eip155:8453').getFinalizedDeposit('order-1001');
    assert.equal(evmDeposit?.finalized, true);

    // TRON deposit with contractRet != 'SUCCESS' must NOT be treated as finalized
    const tronDeposit = await registry.get('tron:mainnet').getFinalizedDeposit('order-1002');
    assert.equal(tronDeposit?.finalized, false);

    const solIx = await registry.get('solana:mainnet').deriveDepositAddress({
      ...baseQuote,
      chainId: 'solana:mainnet'
    });
    assert.equal(solIx.mode, 'PDA_VAULT');
  });
});
