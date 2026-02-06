// Solana adapter - unified operations for Solana
import { getRpcForChain, getNetworkMode } from '../config/chainRegistry';

export function createSolanaAdapter() {
  // Use Helius RPC endpoint
  const customRpc = getRpcForChain('sol');
  const fallbackRpcs = [
    'https://mainnet.helius-rpc.com/?api-key=afd86e69-c174-4a72-bade-da204f9a03ce',
    'https://solana-rpc.publicnode.com',
    'https://solana.public-rpc.com'
  ];
  return {
    id: 'sol',
    type: 'SPL',

    validateAddress(address) {
      return /^[1-9A-HJ-NP-Za-km-z]{44}$/.test(address || '');
    },

    async getNativeBalance(address) {
      const endpoints = customRpc ? [customRpc, ...fallbackRpcs] : fallbackRpcs;
      for (const endpoint of endpoints) {
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', method: 'getBalance', params: [address], id: 1 })
          });
          const data = await response.json();
          if (data?.error) {
            console.warn('Solana RPC error from', endpoint, data.error);
            continue;
          }
          if (data?.result?.value !== undefined) return data.result.value / 1_000_000_000;
        } catch (e) {
          console.warn('Solana balance fetch failed for', endpoint, e.message);
        }
      }
      return 0;
    },

    async sendNative({ privateKey, toAddress, amount }) {
      const { default: TransactionService } = await import('../api/transactions');
      return TransactionService.sendSolana({ privateKey, toAddress, amount: parseFloat(amount) });
    },

    async sendToken({ privateKey, toAddress, tokenMint, amount, decimals = 6 }) {
      const { default: TransactionService } = await import('../api/transactions');
      return TransactionService.sendSPLToken({ privateKey, toAddress, tokenMint, amount: parseFloat(amount), decimals });
    },

    async listTokens(address) {
      try {
        const clusterParam = getNetworkMode() === 'testnet' ? '&cluster=devnet' : '';
        const response = await fetch(`https://api.solscan.io/account/tokens?account=${address}${clusterParam}`);
        const data = await response.json();
        if (!Array.isArray(data)) return [];
        const out = [];
        for (const token of data) {
          const balance = token.tokenAmount?.uiAmount || 0;
          if (balance > 0) {
            out.push({
              name: token.tokenSymbol || token.tokenMint,
              symbol: token.tokenSymbol || 'SPL',
              balance,
              decimals: token.tokenAmount?.decimals || 6,
              address: token.tokenMint,
              logoUrl: token.tokenIcon || null
            });
          }
          if (out.length >= 10) break;
        }
        return out;
      } catch (_) { return []; }
    },

    async estimateFee({}) {
      // Basic per-signature fee approximation in SOL
      return 0.000005;
    }
  };
}

export default createSolanaAdapter;
