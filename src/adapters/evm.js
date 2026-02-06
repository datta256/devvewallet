// EVM adapter - unified operations for all EVM-compatible chains
import { getChainById, getRpcForChain } from '../config/chainRegistry';

export function createEvmAdapter(chainIdOrKey, explicitRpc) {
  const chainMeta = typeof chainIdOrKey === 'string' ? getChainById(chainIdOrKey) : chainIdOrKey;
  const ETH_FALLBACKS = [
    'https://cloudflare-eth.com',
    'https://rpc.ankr.com/eth',
    'https://eth.llamarpc.com',
    'https://ethereum.publicnode.com'
  ];
  const sanitizeRpc = (u) => {
    try {
      if (!u) return null;
      const s = String(u).trim();
      if (!s) return null;
      if (/eth\.public-rpc\.com/i.test(s)) return ETH_FALLBACKS[0];
      return s;
    } catch (_) { return u; }
  };
  // Allow overriding Ethereum RPC via env in Vite/CRA
  const envRpc = (() => {
    try {
      // Prefer Vite-style env
      if (typeof import.meta !== 'undefined' && import.meta.env) {
        if (import.meta.env.VITE_ETHEREUM_RPC_URL) return import.meta.env.VITE_ETHEREUM_RPC_URL;
        if (import.meta.env.VITE_RPC_URL) return import.meta.env.VITE_RPC_URL;
      }
    } catch (_) {}
    try {
      // Fallback to Node-style env at build time
      if (typeof process !== 'undefined' && process.env) {
        return process.env.VITE_ETHEREUM_RPC_URL || process.env.REACT_APP_ETHEREUM_RPC_URL || process.env.RPC_URL;
      }
    } catch (_) {}
    return null;
  })();
  const candidate = sanitizeRpc(explicitRpc)
    || sanitizeRpc(envRpc)
    || sanitizeRpc(chainMeta?.rpc)
    || sanitizeRpc(getRpcForChain(chainMeta?.id || chainIdOrKey))
    || ETH_FALLBACKS[0];
  const rpcUrl = candidate || ETH_FALLBACKS[0];

  return {
    id: chainMeta?.id || chainIdOrKey,
    type: 'EVM',

    validateAddress(address) {
      return /^0x[a-fA-F0-9]{40}$/.test(address || '');
    },

    async getNativeBalance(address) {
      try {
        const res = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_getBalance', params: [address, 'latest'], id: 1 })
        });
        const json = await res.json();
        if (json.result) {
          return parseInt(json.result, 16) / Math.pow(10, 18);
        }
        return 0;
      } catch (_) { return 0; }
    },

    async sendNative({ privateKey, fromAddress, toAddress, amount }) {
      const { default: TransactionService } = await import('../api/transactions');
      return TransactionService.sendEthereum({ privateKey, fromAddress, toAddress, amount: parseFloat(amount), provider: rpcUrl });
    },

    async sendToken({ privateKey, fromAddress, toAddress, tokenAddress, amount, decimals = 18 }) {
      const { default: TransactionService } = await import('../api/transactions');
      return TransactionService.sendERC20Token({ privateKey, fromAddress, toAddress, tokenAddress, amount: parseFloat(amount), decimals, provider: rpcUrl });
    },

    async getTokenBalance(address, tokenAddress, decimals = 18) {
      try {
        const response = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            method: 'eth_call',
            params: [
              { to: tokenAddress, data: `0x70a08231000000000000000000000000${address.slice(2).padStart(40, '0')}` },
              'latest'
            ],
            id: 1
          })
        });
        const result = await response.json();
        if (result.result) return parseInt(result.result, 16) / Math.pow(10, decimals);
        return 0;
      } catch (_) { return 0; }
    },

    async listTokens(address) {
      // Discover tokens via *scan APIs then fetch current balances via RPC
      try {
        const chainId = chainMeta?.chainId;
        let apiUrl = '';
        switch (chainId) {
          case 1: apiUrl = 'https://api.etherscan.io/api'; break;
          case 137: apiUrl = 'https://api.polygonscan.com/api'; break;
          case 56: apiUrl = 'https://api.bscscan.com/api'; break;
          case 43114: apiUrl = 'https://api.snowtrace.io/api'; break;
          case 42161: apiUrl = 'https://api.arbiscan.io/api'; break;
          case 10: apiUrl = 'https://api-optimistic.etherscan.io/api'; break;
          case 8453: apiUrl = 'https://api.basescan.org/api'; break;
          default: apiUrl = '';
        }
        if (!apiUrl) return [];

        const resp = await fetch(`${apiUrl}?module=account&action=tokentx&address=${address}&startblock=0&endblock=99999999&sort=desc`);
        const data = await resp.json();
        if (data.status !== '1' || !Array.isArray(data.result)) return [];

        const tokenMap = new Map();
        for (const tx of data.result) {
          const tokenAddr = (tx.contractAddress || '').toLowerCase();
          if (!tokenAddr) continue;
          if (!tokenMap.has(tokenAddr)) {
            tokenMap.set(tokenAddr, {
              address: tokenAddr,
              symbol: tx.tokenSymbol || 'TOKEN',
              name: tx.tokenName || 'Token',
              decimals: parseInt(tx.tokenDecimal || '18') || 18,
              balance: 0,
              logoUrl: null
            });
          }
        }

        const out = [];
        for (const [addr, info] of tokenMap) {
          const bal = await this.getTokenBalance(address, addr, info.decimals);
          if (bal > 0) out.push({ ...info, balance: bal });
          if (out.length >= 10) break;
        }
        return out;
      } catch (_) {
        return [];
      }
    },

    async estimateFee({ fromAddress, toAddress, amount, tokenAddress, decimals = 18 }) {
      try {
        const { ethers } = await import('ethers');
        const provider = new ethers.JsonRpcProvider(rpcUrl);
        const gasPrice = (await provider.getFeeData()).gasPrice || 0n;

        let gasLimit = 21000n;
        if (tokenAddress) {
          // ERC-20 transfer data: a9059cbb + padded to + padded amount
          const method = '0xa9059cbb';
          const toPadded = toAddress.toLowerCase().replace(/^0x/, '').padStart(64, '0');
          const amountHex = BigInt(ethers.parseUnits(String(amount || 0), decimals)).toString(16);
          const amountPadded = amountHex.padStart(64, '0');
          const data = `${method}${toPadded}${amountPadded}`;
          const est = await provider.estimateGas({ from: fromAddress, to: tokenAddress, data });
          gasLimit = est;
        } else {
          const value = ethers.parseEther(String(amount || 0));
          const est = await provider.estimateGas({ from: fromAddress, to: toAddress, value });
          gasLimit = est;
        }

        const feeWei = gasLimit * gasPrice;
        const fee = Number(ethers.formatEther(feeWei));
        return fee; // in ETH (native units)
      } catch (_) {
        // conservative fallback
        return tokenAddress ? 0.0025 : 0.0005;
      }
    }
  };
}

export default createEvmAdapter;
