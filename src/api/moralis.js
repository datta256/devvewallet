// moralis.js - Lightweight Moralis Web3 API v2 client

// Direct fallback key (per user request). Avoid in production.
const DEFAULT_MORALIS_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjE2ZDJkMzY3LTg1NDMtNDhiNy1iM2ViLTI0YTAzZmNjY2E3MCIsIm9yZ0lkIjoiNDg4MTk0IiwidXNlcklkIjoiNTAyMjk3IiwidHlwZUlkIjoiMjQ2ZjY1YjYtZjBmOC00YmQ5LWJkOTMtNThlMTIxOWUwOWE1IiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjcxOTM1NjUsImV4cCI6NDkyMjk1MzU2NX0.F_sZWnDVZVtLCc2PGNYNBBltbPRBYFLrpF_toIb2cOk";

const CHAIN_MAP = {
  1: 'eth',
  56: 'bsc',
  137: 'polygon',
  8453: 'base',
  42161: 'arbitrum',
  10: 'optimism',
  43114: 'avalanche'
};

export function toMoralisChain(chainId) {
  const id = Number(chainId);
  if (CHAIN_MAP[id]) return CHAIN_MAP[id];
  return id ? ('0x' + id.toString(16)) : 'eth';
}

function getApiKey() {
  // 1) Vite env at build-time
  try {
    const k = import.meta?.env?.VITE_MORALIS_API_KEY;
    if (k) return k;
  } catch (_) { /* ignore */ }

  // 2) Runtime globals (window/globalThis)
  try {
    const g = (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {}));
    if (g?.VITE_MORALIS_API_KEY) return g.VITE_MORALIS_API_KEY;
    if (g?.MORALIS_API_KEY) return g.MORALIS_API_KEY;
  } catch (_) { /* ignore */ }

  // 3) localStorage fallback
  try {
    if (typeof localStorage !== 'undefined') {
      const ls = localStorage.getItem('VITE_MORALIS_API_KEY') || localStorage.getItem('MORALIS_API_KEY');
      if (ls) return ls;
    }
  } catch (_) { /* ignore */ }

  // 4) <meta name="x-moralis-key" content="..." />
  try {
    if (typeof document !== 'undefined') {
      const meta = document.querySelector('meta[name="x-moralis-key"]');
      if (meta?.content) return meta.content;
    }
  } catch (_) { /* ignore */ }

  // 5) Hardcoded fallback (user provided)
  if (DEFAULT_MORALIS_KEY && DEFAULT_MORALIS_KEY.length > 10) return DEFAULT_MORALIS_KEY;

  return undefined;
}

async function httpGet(url) {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('Moralis API key missing');
  const res = await fetch(url, { headers: { 'X-API-Key': apiKey, 'Accept': 'application/json' } });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Moralis ${res.status}: ${body || res.statusText}`);
  }
  return res.json();
}

export const MoralisApi = {
  async getWalletTransactions(address, chainId, params = {}) {
    const chain = toMoralisChain(chainId);
    const search = new URLSearchParams({ chain, limit: '100', order: 'DESC', ...params });
    return httpGet(`https://deep-index.moralis.io/api/v2/${address}?${search.toString()}`);
  },

  async getNativeBalance(address, chainId) {
    const chain = toMoralisChain(chainId);
    const data = await httpGet(`https://deep-index.moralis.io/api/v2/${address}/balance?chain=${encodeURIComponent(chain)}`);
    // data.balance is in wei-like units for EVM chains
    return data;
  },

  async getTokenBalances(address, chainId) {
    const chain = toMoralisChain(chainId);
    const data = await httpGet(`https://deep-index.moralis.io/api/v2/${address}/erc20?chain=${encodeURIComponent(chain)}`);
    // returns array of { token_address, name, symbol, balance, decimals }
    return Array.isArray(data) ? data : (Array.isArray(data?.result) ? data.result : []);
  }
};
