// chainRegistry.js - Central registry for chain metadata and platform aliases

// Network mode persistence (mainnet | testnet)
export function getNetworkMode() {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem('networkMode') : null;
    return v === 'testnet' ? 'testnet' : 'mainnet';
  } catch (_) {
    return 'mainnet';
  }
}

export function setNetworkMode(mode) {
  try {
    const val = mode === 'testnet' ? 'testnet' : 'mainnet';
    if (typeof localStorage !== 'undefined') localStorage.setItem('networkMode', val);
    return val;
  } catch (_) {
    return 'mainnet';
  }
}

// Internal chain entries
const CORE_CHAINS = {
  btc: {
    id: 'btc',
    name: 'Bitcoin',
    symbol: 'BTC',
    type: 'UTXO',
    chainId: 0,
    rpc: null,
    cgPlatformKeys: ['bitcoin'],
    cgNativeIds: ['bitcoin']
  },
  eth: {
    id: 'eth',
    name: 'Ethereum',
    symbol: 'ETH',
    type: 'EVM',
    chainId: 1,
    rpc: 'https://ethereum.publicnode.com',
    cgPlatformKeys: ['ethereum'],
    cgNativeIds: ['ethereum']
  },
  base: {
    id: 'base',
    name: 'Base',
    symbol: 'ETH',
    type: 'EVM',
    chainId: 8453,
    rpc: 'https://mainnet.base.org',
    cgPlatformKeys: ['base'],
    cgNativeIds: []
  },
  polygon: {
    id: 'polygon',
    name: 'Polygon',
    symbol: 'MATIC',
    type: 'EVM',
    chainId: 137,
    rpc: 'https://polygon-rpc.com',
    cgPlatformKeys: ['polygon-pos'],
    cgNativeIds: ['matic-network', 'polygon-pos']
  },
  bsc: {
    id: 'bsc',
    name: 'BNB Smart Chain',
    symbol: 'BNB',
    type: 'EVM',
    chainId: 56,
    rpc: 'https://bsc-dataseed.binance.org',
    cgPlatformKeys: ['binance-smart-chain'],
    cgNativeIds: ['binancecoin']
  },
  avalanche: {
    id: 'avalanche',
    name: 'Avalanche',
    symbol: 'AVAX',
    type: 'EVM',
    chainId: 43114,
    rpc: 'https://api.avax.network/ext/bc/C/rpc',
    cgPlatformKeys: ['avalanche'],
    cgNativeIds: ['avalanche-2']
  },
  arbitrum: {
    id: 'arbitrum',
    name: 'Arbitrum',
    symbol: 'ETH',
    type: 'EVM',
    chainId: 42161,
    rpc: 'https://arb1.arbitrum.io/rpc',
    cgPlatformKeys: ['arbitrum-one'],
    cgNativeIds: []
  },
  optimism: {
    id: 'optimism',
    name: 'Optimism',
    symbol: 'ETH',
    type: 'EVM',
    chainId: 10,
    rpc: 'https://mainnet.optimism.io',
    cgPlatformKeys: ['optimistic-ethereum'],
    cgNativeIds: []
  },
  sol: {
    id: 'sol',
    name: 'Solana',
    symbol: 'SOL',
    type: 'SPL',
    chainId: 'mainnet-beta',
    rpc: 'https://mainnet.helius-rpc.com/?api-key=afd86e69-c174-4a72-bade-da204f9a03ce',
    cgPlatformKeys: ['solana'],
    cgNativeIds: ['solana']
  },
  devve: {
    id: 'devve',
    name: 'DevvE',
    symbol: 'DEVVE',
    type: 'DEVVE',
    chainId: 'devve',
    rpc: null,
    cgPlatformKeys: [],
    cgNativeIds: []
  }
};

// Testnet overrides applied when mode === 'testnet'
const TESTNET_OVERRIDES = {
  eth: {
    chainId: 11155111, // Sepolia
    rpc: 'https://rpc.sepolia.org'
  },
  sol: {
    chainId: 'devnet',
    rpc: 'https://api.devnet.solana.com'
  },
  btc: {
    chainId: 1, // BIP44 testnet coin type
    rpc: null // UTXO APIs differ; RPC not needed here
  }
};

// Build platform alias map from core chains
function buildPlatformAliasMap(chains) {
  const map = {};
  Object.values(chains).forEach((c) => {
    (c.cgPlatformKeys || []).forEach((k) => { map[k] = c.id; });
  });
  return map;
}

// Merge custom chains saved in localStorage into a derived registry view
function getCustomChains() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('customChains') : null;
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(c => c && (c.chainId || c.symbol))
      .map(c => ({
        id: `custom_${c.chainId || c.symbol?.toLowerCase()}`,
        name: c.chainName || c.name || `Custom ${c.chainId}`,
        symbol: c.symbol || 'ETH',
        type: 'EVM',
        chainId: Number(c.chainId) || null,
        rpc: c.rpcUrl || null,
        cgPlatformKeys: [],
        cgNativeIds: []
      }));
  } catch (_) {
    return [];
  }
}

export function getRegistry() {
  const customs = getCustomChains();
  const reg = { ...CORE_CHAINS };
  // Apply testnet overrides for core chains
  if (getNetworkMode() === 'testnet') {
    for (const [key, override] of Object.entries(TESTNET_OVERRIDES)) {
      if (reg[key]) {
        reg[key] = { ...reg[key], ...override };
      }
    }
  }
  customs.forEach(c => { reg[c.id] = c; });
  return reg;
}

export function getPlatformAliasMap() {
  const reg = getRegistry();
  const coreMap = buildPlatformAliasMap(reg);
  return coreMap;
}

export function resolvePlatformKey(platformKey) {
  if (!platformKey) return null;
  const alias = getPlatformAliasMap()[platformKey];
  if (!alias) return null;
  const reg = getRegistry();
  return reg[alias] || null;
}

export function resolveNativeByCoinId(coinId) {
  if (!coinId) return null;
  const reg = getRegistry();
  for (const c of Object.values(reg)) {
    if ((c.cgNativeIds || []).includes(coinId)) return c;
  }
  return null;
}

export function getChainById(id) {
  const reg = getRegistry();
  return reg[id] || null;
}

export function getRpcForChain(id) {
  const c = getChainById(id);
  return c?.rpc || null;
}

export function getNativeAssetShape(chainId) {
  const c = getChainById(chainId);
  if (!c) return null;
  return {
    coinId: c.id,
    name: c.name,
    symbol: c.symbol,
    amount: 0,
    isFungible: true,
    chain: c.id,
    address: null,
    type: 'native',
    coingeckoId: (c.cgNativeIds && c.cgNativeIds[0]) || null,
    rpcUrl: c.rpc || null,
    icon: c.symbol?.charAt(0) || '?',
    logoUrl: null,
    color: '#7b5cff',
    decimals: c.type === 'EVM' ? 18 : c.type === 'UTXO' ? 8 : c.type === 'SPL' ? 9 : undefined
  };
}

export default {
  getRegistry,
  getPlatformAliasMap,
  resolvePlatformKey,
  resolveNativeByCoinId,
  getChainById,
  getRpcForChain,
  getNativeAssetShape,
  getNetworkMode,
  setNetworkMode
};
