/**
 * Drop-in Multi-Chain Crypto Escrow & Split-Payment Website Checkout SDK.
 * Zero-dependency browser ES module supporting EVM, Solana, TRON, and TON.
 */

const SUPPORTED_CHAINS = [
  { id: 'eip155:8453', label: 'Base', vm: 'EVM', tokens: ['USDC', 'ETH'], regex: /^0x[0-9a-fA-F]{40}$/ },
  { id: 'eip155:1', label: 'Ethereum', vm: 'EVM', tokens: ['USDT', 'USDC', 'ETH'], regex: /^0x[0-9a-fA-F]{40}$/ },
  { id: 'eip155:42161', label: 'Arbitrum', vm: 'EVM', tokens: ['USDT', 'USDC', 'ETH'], regex: /^0x[0-9a-fA-F]{40}$/ },
  { id: 'eip155:137', label: 'Polygon', vm: 'EVM', tokens: ['USDT', 'USDC', 'POL'], regex: /^0x[0-9a-fA-F]{40}$/ },
  { id: 'eip155:56', label: 'BNB Chain', vm: 'EVM', tokens: ['USDT', 'USDC', 'BNB'], regex: /^0x[0-9a-fA-F]{40}$/ },
  { id: 'solana:mainnet', label: 'Solana', vm: 'SVM', tokens: ['USDC', 'USDT', 'SOL'], regex: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/ },
  { id: 'tron:mainnet', label: 'TRON', vm: 'TVM', tokens: ['USDT', 'USDC', 'TRX'], regex: /^T[1-9A-HJ-NP-Za-km-z]{33}$/ },
  { id: 'ton:mainnet', label: 'TON', vm: 'TON', tokens: ['USDT', 'TON'], regex: /^(EQ|UQ)[0-9A-Za-z_-]{46}$/ }
];

function injectStyles() {
  if (document.getElementById('mc-escrow-sdk-styles')) return;
  const style = document.createElement('style');
  style.id = 'mc-escrow-sdk-styles';
  style.textContent = `
    .mc-card { font-family: Inter, system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; border: 1px solid #1e293b; border-radius: 16px; padding: 24px; max-width: 460px; box-shadow: 0 20px 50px rgba(0,0,0,.45); }
    .mc-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
    .mc-title { font-size: 18px; font-weight: 700; margin: 0; }
    .mc-pill { font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: rgba(16,185,129,.15); color: #34d399; border: 1px solid rgba(16,185,129,.35); }
    .mc-label { display: block; font-size: 12px; color: #94a3b8; margin: 12px 0 6px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
    .mc-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .mc-select, .mc-input { width: 100%; box-sizing: border-box; background: #020617; color: #f8fafc; border: 1px solid #334155; border-radius: 10px; padding: 10px 12px; font-size: 14px; outline: none; }
    .mc-select:focus, .mc-input:focus { border-color: #6366f1; }
    .mc-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 14px; }
    .mc-tab { padding: 9px 12px; border-radius: 10px; border: 1px solid #334155; background: #020617; color: #cbd5e1; font-weight: 600; font-size: 13px; cursor: pointer; }
    .mc-tab.active { background: #4f46e5; border-color: #6366f1; color: #fff; }
    .mc-summary { margin-top: 16px; background: #020617; border: 1px solid #1e293b; border-radius: 12px; padding: 12px 14px; font-size: 13px; }
    .mc-summary-line { display: flex; justify-content: space-between; margin: 5px 0; color: #cbd5e1; }
    .mc-summary-line strong { color: #f8fafc; }
    .mc-btn { width: 100%; margin-top: 16px; padding: 12px 16px; border: 0; border-radius: 10px; background: linear-gradient(135deg, #6366f1, #0ea5e9); color: #fff; font-weight: 700; font-size: 14px; cursor: pointer; }
    .mc-btn:disabled { opacity: .55; cursor: not-allowed; }
    .mc-box { margin-top: 16px; padding: 14px; border-radius: 12px; background: rgba(99,102,241,.08); border: 1px solid rgba(99,102,241,.35); font-size: 13px; }
    .mc-mono { font-family: ui-monospace, SFMono-Regular, monospace; word-break: break-all; background: #020617; padding: 8px 10px; border-radius: 8px; margin: 8px 0; font-size: 12px; border: 1px solid #334155; }
    .mc-error { color: #f87171; font-size: 12px; margin-top: 6px; min-height: 16px; }
    .mc-footer { margin-top: 16px; padding-top: 12px; border-top: 1px solid #1e293b; display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #94a3b8; }
    .mc-footer a { color: #38bdf8; text-decoration: none; font-weight: 600; }
  `;
  document.head.appendChild(style);
}

function demoAddressForVm(vm, seed) {
  const tag = seed.slice(0, 6).replace(/[^a-zA-Z0-9]/g, 'a');
  if (vm === 'EVM') return `0x7aF0000000000000000000000000000000${tag.padEnd(6, '0')}`;
  if (vm === 'TVM') return `TForwarder${tag.padEnd(24, '1')}`;
  if (vm === 'SVM') return `VaultPDA${tag.padEnd(28, '9')}`;
  return `EQJettonVault_${tag.padEnd(34, 'A')}`;
}

/**
 * Mounts an interactive multi-chain crypto escrow checkout widget into targetSelector.
 */
export function mountEscrowCheckout(targetSelector, options) {
  const root =
    typeof targetSelector === 'string' ? document.querySelector(targetSelector) : targetSelector;
  if (!root) {
    throw new Error(`Checkout target element not found: ${targetSelector}`);
  }

  injectStyles();

  const state = {
    chainId: options.defaultChainId || 'eip155:8453',
    tokenSymbol: 'USDC',
    mode: 'CEX_QR',
    refundAddress: '',
    activeOrder: null
  };

  const feeBps = Number.isInteger(options.platformFeeBps) ? options.platformFeeBps : 250;
  const amountNum = Number(options.amountDisplay || '100.00');

  const card = document.createElement('div');
  card.className = 'mc-card';
  root.replaceChildren(card);

  function getSelectedChain() {
    return SUPPORTED_CHAINS.find((c) => c.id === state.chainId) || SUPPORTED_CHAINS[0];
  }

  function render() {
    const chain = getSelectedChain();
    if (!chain.tokens.includes(state.tokenSymbol)) {
      state.tokenSymbol = chain.tokens[0];
    }

    const feeAmt = ((amountNum * feeBps) / 10000).toFixed(2);
    const merchantAmt = (amountNum - Number(feeAmt)).toFixed(2);

    card.innerHTML = `
      <div class="mc-header">
        <h3 class="mc-title">Non-Custodial Crypto Checkout</h3>
        <span class="mc-pill">Escrow Protected</span>
      </div>
      <div class="mc-row">
        <div>
          <label class="mc-label">Blockchain</label>
          <select class="mc-select" data-el="chain"></select>
        </div>
        <div>
          <label class="mc-label">Asset</label>
          <select class="mc-select" data-el="token"></select>
        </div>
      </div>
      <div class="mc-tabs">
        <button type="button" class="mc-tab ${state.mode === 'CEX_QR' ? 'active' : ''}" data-mode="CEX_QR">Exchange / QR Transfer</button>
        <button type="button" class="mc-tab ${state.mode === 'WEB3_WALLET' ? 'active' : ''}" data-mode="WEB3_WALLET">Connect Web3 Wallet</button>
      </div>
      <label class="mc-label">Your Refund Address (${chain.vm})</label>
      <input class="mc-input" data-el="refund" placeholder="Enter ${chain.label} address for timeout refunds" />
      <div class="mc-error" data-el="error"></div>
      <div class="mc-summary">
        <div class="mc-summary-line"><span>Order Total</span><strong>${amountNum.toFixed(2)} ${state.tokenSymbol}</strong></div>
        <div class="mc-summary-line"><span>Gateway Fee (${(feeBps / 100).toFixed(2)}%)</span><span>${feeAmt} ${state.tokenSymbol}</span></div>
        <div class="mc-summary-line"><span>Merchant Net Payout</span><span>${merchantAmt} ${state.tokenSymbol}</span></div>
      </div>
      <button type="button" class="mc-btn" data-el="submit">
        ${state.mode === 'CEX_QR' ? 'Generate Escrow Deposit Address' : 'Prepare Wallet Escrow Transaction'}
      </button>
      <div data-el="result"></div>
      <div class="mc-footer">
        <span>Atomic Split • Timeout Refund</span>
        <a href="https://t.me/JanzebBlockdev" target="_blank" rel="noopener noreferrer">Support: @JanzebBlockdev</a>
      </div>
    `;

    const chainSel = card.querySelector('[data-el="chain"]');
    for (const c of SUPPORTED_CHAINS) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.label;
      opt.selected = c.id === state.chainId;
      chainSel.appendChild(opt);
    }

    const tokenSel = card.querySelector('[data-el="token"]');
    for (const sym of chain.tokens) {
      const opt = document.createElement('option');
      opt.value = sym;
      opt.textContent = sym;
      opt.selected = sym === state.tokenSymbol;
      tokenSel.appendChild(opt);
    }

    const refundInput = card.querySelector('[data-el="refund"]');
    refundInput.value = state.refundAddress;

    const errorEl = card.querySelector('[data-el="error"]');
    const resultEl = card.querySelector('[data-el="result"]');

    chainSel.addEventListener('change', (e) => {
      state.chainId = e.target.value;
      state.activeOrder = null;
      render();
    });

    tokenSel.addEventListener('change', (e) => {
      state.tokenSymbol = e.target.value;
      state.activeOrder = null;
      render();
    });

    refundInput.addEventListener('input', (e) => {
      state.refundAddress = e.target.value.trim();
      errorEl.textContent = '';
    });

    card.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.dataset.mode;
        render();
      });
    });

    if (state.activeOrder) {
      const box = document.createElement('div');
      box.className = 'mc-box';

      const title = document.createElement('strong');
      title.textContent = `Order ${state.activeOrder.orderId} (${state.activeOrder.status})`;

      const hint = document.createElement('div');
      hint.textContent =
        state.mode === 'CEX_QR'
          ? `Send exactly ${amountNum.toFixed(2)} ${state.tokenSymbol} on ${chain.label} to:`
          : `Approve & deposit ${amountNum.toFixed(2)} ${state.tokenSymbol} to Escrow Vault:`;

      const addr = document.createElement('div');
      addr.className = 'mc-mono';
      addr.textContent = state.activeOrder.depositAddress;

      box.append(title, hint, addr);
      resultEl.replaceChildren(box);
    }

    card.querySelector('[data-el="submit"]').addEventListener('click', async () => {
      if (!chain.regex.test(state.refundAddress)) {
        errorEl.textContent = `Please enter a valid ${chain.label} (${chain.vm}) refund address.`;
        return;
      }

      if (options.demoMode || !options.apiBaseUrl) {
        const mockOrderId = 'ord_' + Math.random().toString(36).slice(2, 10);
        state.activeOrder = {
          orderId: mockOrderId,
          status: 'AWAITING_PAY',
          depositAddress: demoAddressForVm(chain.vm, mockOrderId)
        };
        if (typeof options.onOrderCreated === 'function') {
          options.onOrderCreated(state.activeOrder);
        }
        render();
        return;
      }

      const decimals = state.chainId === 'eip155:56' ? 18 : state.tokenSymbol === 'SOL' || state.tokenSymbol === 'TON' ? 9 : 6;
      const amountAtomic = BigInt(Math.round(amountNum * 100)) * 10n ** BigInt(decimals - 2);

      const response = await fetch(`${options.apiBaseUrl.replace(/\/$/, '')}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chainId: state.chainId,
          tokenSymbol: state.tokenSymbol,
          amountAtomic: amountAtomic.toString(),
          platformFeeBps: feeBps,
          buyerRefundAddress: state.refundAddress,
          merchantWallet: options.merchantWallet,
          platformTreasury: options.platformTreasury
        })
      });

      const data = await response.json();
      if (!response.ok) {
        errorEl.textContent = data.error || 'Failed to create escrow checkout session';
        return;
      }

      state.activeOrder = {
        orderId: data.quote.orderId,
        status: data.status,
        depositAddress: data.depositInstruction.depositAddress
      };
      if (typeof options.onOrderCreated === 'function') {
        options.onOrderCreated(data);
      }
      render();
    });
  }

  render();
}
