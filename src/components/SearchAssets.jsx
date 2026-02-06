// SearchAssets.jsx - Full page search to add tokens from CoinGecko
import React, { useEffect, useMemo, useState } from 'react';

const COINGECKO_API_KEY = 'CG-HtiA3StSo1i6HaNzoo2XxZmc';
const cgHeaders = { 'x-cg-api-key': COINGECKO_API_KEY, 'x-cg-pro-api-key': COINGECKO_API_KEY, Accept: 'application/json' };

// Use centralized chain registry for scalable platform mapping
import { resolvePlatformKey, resolveNativeByCoinId, getChainById, getRegistry } from '../config/chainRegistry';

export default function SearchAssets({ onBack, onAssetAdded }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [details, setDetails] = useState(null);
  const [selectedTarget, setSelectedTarget] = useState(null);
  // Global caches/throttle to avoid 429s
  window.__cgDetailsCache = window.__cgDetailsCache || {};
  window.__cgDetailsInFlight = window.__cgDetailsInFlight || {};
  window.__cgThrottle = window.__cgThrottle || { last: 0 };

  // Debounced search
  useEffect(() => {
    if (!query || query.trim().length < 2) { setResults([]); return; }
    const handle = setTimeout(async () => {
      try {
        setLoading(true); setError(null);
        const q = query.trim();
        const isHexAddr = /^0x[a-fA-F0-9]{40}$/.test(q);
        const isBase58Addr = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q); // likely Solana mint format

        if (isHexAddr || isBase58Addr) {
          // Attempt contract-address resolution across known platforms
          const reg = getRegistry();
          const platforms = [];
          Object.values(reg).forEach((c) => {
            // EVM for hex addresses; SPL for base58
            if (isHexAddr && c.type === 'EVM') {
              (c.cgPlatformKeys || []).forEach((k) => platforms.push(k));
            }
            if (isBase58Addr && c.type === 'SPL') {
              (c.cgPlatformKeys || []).forEach((k) => platforms.push(k));
            }
          });

          // Deduplicate platform keys
          const uniquePlatforms = Array.from(new Set(platforms));

          const responses = await Promise.allSettled(uniquePlatforms.map(async (pk) => {
            const url = `/cg/api/v3/coins/${pk}/contract/${q}`;
            const res = await fetch(url, { headers: cgHeaders });
            if (!res.ok) throw new Error(`Contract lookup failed: ${res.status}`);
            const data = await res.json();
            return { pk, data };
          }));

          const perChainResults = [];
          responses.forEach((r) => {
            if (r.status === 'fulfilled') {
              const d = r.value?.data;
              const pk = r.value?.pk;
              if (d?.id) {
                const thumb = d.image?.thumb || d.image?.small || null;
                const large = d.image?.large || null;
                const chainMeta = resolvePlatformKey(pk);
                perChainResults.push({
                  id: d.id,
                  name: d.name,
                  symbol: d.symbol,
                  thumb,
                  large,
                  platformKey: pk,
                  chainId: chainMeta?.id || null,
                  chainName: chainMeta?.name || pk,
                  address: q
                });
              }
            }
          });

          if (perChainResults.length > 0) {
            setResults(perChainResults);
          } else {
            // Fallback to name search if no contract results
            const res = await fetch(`/cg/api/v3/search?query=${encodeURIComponent(q)}`, { headers: cgHeaders });
            if (!res.ok) throw new Error(`Search error: ${res.status}`);
            const data = await res.json();
            setResults(Array.isArray(data.coins) ? data.coins : []);
          }
        } else {
          // Standard name/symbol search
          const res = await fetch(`/cg/api/v3/search?query=${encodeURIComponent(q)}`, { headers: cgHeaders });
          if (!res.ok) throw new Error(`Search error: ${res.status}`);
          const data = await res.json();
          setResults(Array.isArray(data.coins) ? data.coins : []);
        }
      } catch (e) {
        setError(e.message);
      } finally { setLoading(false); }
    }, 250);
    return () => clearTimeout(handle);
  }, [query]);

  // Fetch details when a coin is selected to derive chain/platform info
  useEffect(() => {
    if (!selected?.id) { setDetails(null); return; }
    let cancelled = false;
    (async () => {
      try {
        setLoading(true); setError(null);
        // Throttle requests globally
        const now = Date.now();
        const gap = now - (window.__cgThrottle.last || 0);
        if (gap < 400) {
          await new Promise(r => setTimeout(r, 400 - gap));
        }
        window.__cgThrottle.last = Date.now();

        // Cache and in-flight guard
        const cacheKey = selected.id;
        const cached = window.__cgDetailsCache[cacheKey];
        if (cached) {
          if (!cancelled) setDetails(cached);
          setLoading(false);
          return;
        }
        if (window.__cgDetailsInFlight[cacheKey]) {
          // Await existing promise
          const data = await window.__cgDetailsInFlight[cacheKey];
          if (!cancelled) setDetails(data || null);
          setLoading(false);
          return;
        }

        const url = `/cg/api/v3/coins/${selected.id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`;
        let attempts = 0;
        let data = null;
        window.__cgDetailsInFlight[cacheKey] = (async () => {
          while (attempts < 3) {
            attempts++;
            const res = await fetch(url, { headers: cgHeaders });
            if (res.status === 429) {
              // exponential backoff with jitter
              const delay = 400 * attempts + Math.floor(Math.random() * 200);
              await new Promise(r => setTimeout(r, delay));
              continue;
            }
            if (!res.ok) throw new Error(`Details error: ${res.status}`);
            const json = await res.json();
            return json;
          }
          return null;
        })();

        data = await window.__cgDetailsInFlight[cacheKey];
        delete window.__cgDetailsInFlight[cacheKey];

        if (data) {
          window.__cgDetailsCache[cacheKey] = data;
          if (!cancelled) setDetails(data);
        } else {
          // Graceful fallback: no details due to rate limit
          if (!cancelled) setDetails(null);
          setError('Rate limited. Please try again in a moment.');
        }
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [selected?.id]);

  const derivedTargets = useMemo(() => {
    if (!details) return [];
    const targets = [];
    // Always try native mapping first (e.g., BNB on BSC) even if platforms exist
    const nativeChain = resolveNativeByCoinId(details.id);
    if (nativeChain) {
      targets.push({ ...nativeChain, typeOnChain: 'native' });
    }

    // Special case: Ethereum-native L2s (Base, Arbitrum, Optimism, etc.)
    // Allow adding native ETH on these chains even though CoinGecko doesn't mark them as native for 'ethereum'
    try {
      const ethLikeL2s = ['base', 'arbitrum', 'optimism', 'zksync', 'linea', 'scroll', 'blast', 'taiko'];
      if (String(details.id).toLowerCase() === 'ethereum') {
        ethLikeL2s.forEach((id) => {
          const meta = getChainById(id);
          if (meta && meta.type === 'EVM') {
            // Push as native target for selection
            targets.push({ ...meta, typeOnChain: 'native' });
          }
        });
      }
    } catch (_) {}

    // Token on platforms
    const plat = details.platforms || {};
    const platformKeys = Object.keys(plat || {});
    platformKeys.forEach((k) => {
      const m = resolvePlatformKey(k);
      if (!m) return;
      const addr = (plat && plat[k]) || '';
      if (m.type === 'EVM') {
        targets.push({ ...m, typeOnChain: 'ERC-20', address: addr });
      } else if (m.type === 'SPL') {
        targets.push({ ...m, typeOnChain: 'SPL', address: addr });
      }
    });
    // If nothing resolved yet, final fallback to native mapping
    if (targets.length === 0 && !nativeChain) {
      const fallbackNative = resolveNativeByCoinId(details.id);
      if (fallbackNative) targets.push({ ...fallbackNative, typeOnChain: 'native' });
    }
    if (selectedTarget) {
      const exists = targets.find(t => t.id === selectedTarget.id && (t.address || '') === (selectedTarget.address || ''));
      if (!exists) targets.unshift(selectedTarget);
    }
    return targets;
  }, [details, selectedTarget]);

  // Fallback targets when rate-limited and details not available
  const fallbackTargets = useMemo(() => {
    if (details || !selected?.id) return [];
    const id = selected.id;
    const targets = [];
    const nativeChain = resolveNativeByCoinId(id);
    if (nativeChain) targets.push({ ...nativeChain, typeOnChain: 'native' });
    if (selectedTarget) {
      const exists = targets.find(t => t.id === selectedTarget.id && (t.address || '') === (selectedTarget.address || ''));
      if (!exists) targets.unshift(selectedTarget);
    }
    return targets;
  }, [details, selected?.id, selectedTarget]);

  const handleAdd = (target) => {
    if (!selected || !target) return;
    // Build asset shape for wallet dashboard
    const normalizedChainKey = target?.id || (resolveNativeByCoinId(selected.id)?.id) || (resolvePlatformKey(selected.id)?.id) || 'eth';
    const normalizedChain = normalizedChainKey;
    const logoUrl = (details?.image?.large) || (selected?.large) || (selected?.thumb) || null;
    const isNative = target.typeOnChain === 'native';
    const nativeSymbol = getChainById(normalizedChain)?.symbol || 'ETH';
    const asset = {
      coinId: isNative ? normalizedChain : `${normalizedChain}_${target.address || selected.id}`,
      name: selected.name,
      // Use chain native symbol only for native assets; otherwise use the token's own symbol
      symbol: isNative ? nativeSymbol : (selected.symbol?.toUpperCase() || nativeSymbol),
      amount: 0,
      isFungible: true,
      chain: normalizedChain,
      address: isNative ? null : (target.address || null),
      type: isNative ? 'native' : (target.typeOnChain === 'ERC-20' ? 'ERC-20' : (target.typeOnChain === 'SPL' ? 'SPL' : 'native')),
      coingeckoId: selected.id,
      rpcUrl: getChainById(normalizedChain)?.rpc || null,
      icon: ((isNative ? nativeSymbol : (selected.symbol?.toUpperCase() || nativeSymbol)) || '?').charAt(0)?.toUpperCase(),
      logoUrl,
      iconUrl: logoUrl,
      color: '#7b5cff',
      decimals: undefined
    };
    try {
      // Save to localStorage customAssets
      const key = 'customAssets';
      const prev = JSON.parse(localStorage.getItem(key) || '[]');
      const exists = prev.find(a => (a.coinId === asset.coinId) || (a.symbol === asset.symbol && a.chain === asset.chain && (a.address || '') === (asset.address || '')));
      const next = exists ? prev : [...prev, asset];
      localStorage.setItem(key, JSON.stringify(next));
      if (onAssetAdded) onAssetAdded(asset);
      if (onBack) onBack();
    } catch (e) {
      console.error('Failed to save asset:', e);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col">
      <div className="absolute inset-0 bg-gradient-to-b from-[#1B1438] via-[#1A1234] to-[#120A24]" />
      {/* Header */}
      <div className="relative flex items-center justify-between px-5 py-4">
        <button onClick={onBack} className="p-2 hover:bg-white/10 rounded-xl transition-colors text-white" aria-label="Back">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7"/>
          </svg>
        </button>
        <div className="text-sm font-semibold text-white/80 tracking-wide">Select Coin</div>
        <div className="w-9" />
      </div>

      {/* Search */}
      <div className="relative px-5 max-w-md mx-auto">
        <div className="relative">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or contract address"
            className="w-full pl-10 pr-12 py-3.5 bg-white/5 border border-white/10 rounded-2xl text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
          />
          <svg className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M10 18a8 8 0 100-16 8 8 0 000 16z"/>
          </svg>
          {query && (
            <button type="button" onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200">✕</button>
          )}
        </div>
      </div>

      {/* Flow Step 1: Search results (scrollable). Hidden once an asset is selected */}
      {!selected && (
        <div className="relative px-5 pt-4 pb-28 max-w-md mx-auto flex-1 overflow-y-auto">
        {loading && <div className="text-center py-8 text-gray-400">Searching…</div>}
        {error && <div className="text-center py-8 text-red-400">{error}</div>}
        {!loading && !error && results.length === 0 && query && (
          <div className="text-center py-8 text-gray-400">No results</div>
        )}
          <div className="space-y-2">
            {results.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  setSelected(c);
                  if (c.platformKey && c.address) {
                    const meta = resolvePlatformKey(c.platformKey);
                    if (meta) {
                      const typeOnChain = meta.type === 'EVM' ? 'ERC-20' : (meta.type === 'SPL' ? 'SPL' : 'native');
                      setSelectedTarget({ ...meta, typeOnChain, address: c.address });
                    } else {
                      setSelectedTarget(null);
                    }
                  } else {
                    setSelectedTarget(null);
                  }
                }}
                className={`w-full flex items-center justify-between p-3 rounded-2xl border bg-white/5 border-white/10 hover:bg-white/10 text-left`}
              >
                <div className="flex items-center gap-3">
                  <img src={c.thumb} alt="" className="w-8 h-8 rounded-full" />
                  <div>
                    <div className="text-white font-semibold">{c.name}</div>
                    <div className="text-white/60 text-xs">{c.symbol?.toUpperCase()}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {c.chainName && (
                    <span className="px-2 py-1 rounded-lg bg-white/10 border border-white/20 text-xs text-white/80">{c.chainName}</span>
                  )}
                  <svg className="w-5 h-5 text-white/50" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7"/></svg>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Flow Step 2: Choose chain/network and Add */}
      {selected && (
        <div className="relative px-5 pt-4 pb-28 max-w-md mx-auto flex-1 overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <button onClick={() => setSelected(null)} className="p-2 hover:bg-white/10 rounded-xl text-white">Back</button>
            <div className="text-sm font-semibold text-white/80">Select Network</div>
            <div className="w-9" />
          </div>
          <div className="flex items-center gap-3 mb-4">
            <img src={selected.thumb} alt="" className="w-10 h-10 rounded-full" />
            <div>
              <div className="text-white font-semibold">{selected.name}</div>
              <div className="text-white/60 text-xs">{selected.symbol?.toUpperCase()}</div>
            </div>
          </div>
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
            <div className="text-white/80 text-sm mb-2">Available Networks</div>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {derivedTargets.length === 0 && fallbackTargets.length === 0 && (
                <div className="text-white/60 text-sm">No supported networks found yet.</div>
              )}
              {(derivedTargets.length > 0 ? derivedTargets : fallbackTargets).map((t, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/10">
                  <div>
                    <div className="text-white font-semibold">{t.name} {t.typeOnChain === 'native' ? '(Native)' : t.typeOnChain}</div>
                    {t.address && <div className="text-white/60 text-xs break-all">{t.address}</div>}
                  </div>
                  <button
                    onClick={() => handleAdd(t)}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-sm hover:bg-indigo-500 disabled:opacity-60"
                    disabled={!details && t.typeOnChain !== 'native'}
                  >
                    {(!details && t.typeOnChain !== 'native') ? 'Rate limited' : 'Add'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
