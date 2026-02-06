import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { WalletService } from '../utils/walletService';
import { getWalletPfp, getWalletDisplayName } from '../utils/profileImages';

// CoinGecko Pro headers for search
const COINGECKO_API_KEY = 'CG-HtiA3StSo1i6HaNzoo2XxZmc';
const cgHeaders = { 'x-cg-api-key': COINGECKO_API_KEY, 'x-cg-pro-api-key': COINGECKO_API_KEY, Accept: 'application/json' };

function ChainIcon({ chain }) {
  const [logoUrl, setLogoUrl] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Fallback emoji map
  const iconMap = {
    btc: '₿',
    eth: '◇',
    sol: '◎',
    polygon: '⬢',
    bsc: '◉',
    avalanche: '🗻',
    arbitrum: '🌀',
    optimism: '⬤',
    devve: '🧬'
  };

  // Direct logo URLs from reliable free sources
  const logoUrls = {
    btc: 'https://cryptologos.cc/logos/bitcoin-btc-logo.png',
    eth: 'https://cryptologos.cc/logos/ethereum-eth-logo.png',
    sol: 'https://cryptologos.cc/logos/solana-sol-logo.png',
    polygon: 'https://cryptologos.cc/logos/polygon-matic-logo.png',
    bsc: 'https://cryptologos.cc/logos/bnb-bnb-logo.png',
    avalanche: 'https://cryptologos.cc/logos/avalanche-avax-logo.png',
    arbitrum: 'https://cryptologos.cc/logos/arbitrum-arb-logo.png',
    optimism: 'https://cryptologos.cc/logos/optimism-op-logo.png',
    devve: null
  };

  useEffect(() => {
    const fetchLogo = async () => {
      try {
        const chainLower = chain?.toLowerCase();
        const url = logoUrls[chainLower];
        
        if (!url) {
          setIsLoading(false);
          return;
        }

        // Check if logo exists with a simple fetch
        const response = await fetch(url, { 
          method: 'GET',
          mode: 'cors'
        });
        
        if (response.ok) {
          setLogoUrl(url);
        } else {
          console.log('Logo not found for:', chainLower);
        }
      } catch (error) {
        console.log('Logo fetch failed, using emoji fallback for:', chain);
      } finally {
        setIsLoading(false);
      }
    };

    fetchLogo();
  }, [chain]);

  return (
    <div className="w-8 h-8 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center text-white text-sm overflow-hidden">
      {logoUrl ? (
        <img 
          src={logoUrl} 
          alt={chain} 
          className="w-full h-full object-contain bg-white/5"
          onError={() => setLogoUrl(null)}
        />
      ) : (
        <span>{iconMap[chain?.toLowerCase()] || '⧉'}</span>
      )}
    </div>
  );
}

export default function Receive({ onBack, accessToken, walletAddress }) {
  const [wallets, setWallets] = useState({});
  const [copiedKey, setCopiedKey] = useState(null);
  const [qrFor, setQrFor] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState(null);

  useEffect(() => {
    const data = WalletService.loadWalletsFromStorage();
    setWallets(data?.wallets || {});
  }, []);

  const addressList = useMemo(() => {
    const entries = Object.entries(wallets || {});
    const base = entries
      .filter(([key, val]) => !!val?.address)
      .map(([key, val], index) => {
        const v = val || {};
        const isCustom = String(key).toLowerCase().startsWith('custom_');
        const shortKey = isCustom ? (v.nickname || v.chainName || v.symbol || 'Custom') : String(key).toUpperCase();
        
        // Get wallet display name and PFP image
        const displayName = getWalletDisplayName(v, key, index);
        const profilePfp = getWalletPfp(v, key);
        
        // Determine chain for display
        const chainId = v.chainId || key.split('_')[0] || key;
        
        return { 
          key, 
          address: v.address, 
          name: displayName,
          chain: chainId,
          profilePfp,
          symbol: v.symbol || shortKey
        };
      });
    // If DevvE is logged in, ensure its address is shown
    const hasDevve = base.some((w) => w.key === 'devve');
    if (walletAddress && accessToken && !hasDevve) {
      base.push({ 
        key: 'devve', 
        address: walletAddress, 
        name: 'DevvE Wallet',
        chain: 'devve',
        profilePfp: getWalletPfp({ address: walletAddress }, 'devve'),
        symbol: 'DEVVE'
      });
    }
    return base;
  }, [wallets, accessToken, walletAddress]);

  // Debounced remote search
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) { setRemoteResults([]); setRemoteError(null); return; }
    let cancelled = false;
    const handle = setTimeout(async () => {
      try {
        setRemoteLoading(true); setRemoteError(null);
        const res = await fetch(`/cg/api/v3/search?query=${encodeURIComponent(q)}`, { headers: cgHeaders });
        if (!res.ok) throw new Error(`Search error: ${res.status}`);
        const data = await res.json();
        if (!cancelled) setRemoteResults(Array.isArray(data.coins) ? data.coins.slice(0, 10) : []);
      } catch (e) {
        if (!cancelled) setRemoteError(e.message);
      } finally { if (!cancelled) setRemoteLoading(false); }
    }, 250);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [searchQuery]);

  const openQrForAsset = async (coinId, fallbackName, fallbackSymbol, fallbackImage) => {
    try {
      const url = `/cg/api/v3/coins/${coinId}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`;
      const res = await fetch(url, { headers: cgHeaders });
      if (!res.ok) throw new Error(`Details error: ${res.status}`);
      const details = await res.json();
      const plat = details.platforms || {};
      const platformKeys = Object.keys(plat);
      // Decide which local wallet to show QR for
      let targetChainKey = null;
      if (platformKeys.length === 0) {
        // Native chains: try id directly
        const id = details.id;
        if (['bitcoin','ethereum','solana'].includes(id)) targetChainKey = id === 'bitcoin' ? 'btc' : (id === 'ethereum' ? 'eth' : 'sol');
      } else {
        // Prefer EVM first, else SPL
        if (platformKeys.includes('ethereum')) targetChainKey = 'eth';
        else if (platformKeys.includes('polygon-pos')) targetChainKey = 'polygon';
        else if (platformKeys.includes('binance-smart-chain')) targetChainKey = 'bsc';
        else if (platformKeys.includes('solana')) targetChainKey = 'sol';
      }
      // For EVM chains, use existing ETH address for QR, but label with the chain
      let targetWallet = null;
      if (targetChainKey === 'polygon' || targetChainKey === 'bsc' || targetChainKey === 'eth' || targetChainKey === 'arbitrum' || targetChainKey === 'optimism' ) {
        targetWallet = wallets['eth'] || wallets[targetChainKey];
      } else {
        targetWallet = targetChainKey ? wallets[targetChainKey] : null;
      }
      if (!targetWallet || !targetWallet.address) {
        setRemoteError('No local wallet for this asset/network.');
        return;
      }
      setQrFor({ key: targetChainKey, address: targetWallet.address, name: details.name || fallbackName, symbol: (details.symbol || fallbackSymbol || '').toUpperCase(), logo: (details?.image?.large) || fallbackImage || null });
    } catch (e) {
      setRemoteError(e.message || String(e));
    }
  };

  const copyAddress = async (address, key) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const closeQr = () => setQrFor(null);

  return (
    <div className="min-h-screen pb-40" style={{ backgroundColor: '#0A0022' }}>
      {/* Header */}
      <div className="px-6 pt-6 pb-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 border border-white/10"
            title="Back"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h1 className="text-lg font-semibold text-white">Receive</h1>
        </div>
      </div>

      {/* Content */}
      <div className="px-6 space-y-3">
        {/* Search bar */}
        <div className="relative mb-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search assets to receive"
            className="w-full pl-10 pr-12 py-3.5 bg-white/5 border border-white/10 rounded-2xl text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
          />
          <svg className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M10 18a8 8 0 100-16 8 8 0 000 16z"/>
          </svg>
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200"
            >
              ✕
            </button>
          )}
        </div>

        {addressList.length > 0 ? (
          addressList.map(({ key, address, name, chain, profilePfp, symbol }) => (
            <div key={key} className="bg-white/5 border border-white/10 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-3">
                  {/* Wallet PFP */}
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-white/10 border border-white/10 shadow-lg">
                    {profilePfp?.src ? (
                      <img src={profilePfp.src} alt={name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-white/70">⧉</div>
                    )}
                  </div>
                  <div className="flex flex-col">
                    <span className="text-white text-base font-semibold">{name}</span>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="px-2 py-0.5 rounded-md text-[10px] bg-white/10 border border-white/15 text-white/80">{symbol}</span>
                      <span className="text-white/50 text-xs font-mono">{address.substring(0, 6)}...{address.slice(-4)}</span>
                    </div>
                  </div>
                </div>
              </div>
              
              {/* Action buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  className="px-3 py-2 bg-white/10 border border-white/20 text-white rounded-lg text-xs font-medium hover:bg-white/15 transition-colors flex items-center justify-center gap-1"
                  onClick={() => copyAddress(address, key)}
                >
                  {copiedKey === key ? (
                    <>
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"/>
                      </svg>
                      Copied!
                    </>
                  ) : (
                    <>
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/>
                      </svg>
                      Copy
                    </>
                  )}
                </button>
                <button
                  className="px-3 py-2 bg-white/10 border border-white/20 text-white rounded-lg text-xs font-medium hover:bg-white/15 transition-colors flex items-center justify-center gap-1"
                  onClick={() => setQrFor({ key, address, name, symbol, pfp: profilePfp })}
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"/>
                  </svg>
                  QR Code
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="text-center py-12">
            <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto mb-4">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" className="text-white/30" strokeWidth="1.5">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/>
              </svg>
            </div>
            <p className="text-white/60 text-sm">No wallets found</p>
          </div>
        )}

        {/* Remote search results */}
        {searchQuery.trim().length >= 2 && (
          <div className="mt-2">
            <div className="text-white/60 text-xs mb-2">Search CoinGecko</div>
            {remoteLoading && <div className="text-center py-4 text-gray-400">Searching…</div>}
            {remoteError && <div className="text-center py-2 text-red-400 text-xs">{remoteError}</div>}
            {!remoteLoading && remoteResults.map((c) => (
              <div key={c.id} className="flex items-center justify-between bg-white/5 border border-white/10 rounded-xl px-3 py-2 mb-2">
                <div className="flex items-center gap-3">
                  {c.thumb && (<img src={c.thumb} alt={c.name} className="w-6 h-6 rounded" />)}
                  <div className="flex flex-col">
                    <span className="text.white text-sm font-medium">{c.name}</span>
                    <span className="text-white/60 text-xs">{c.symbol?.toUpperCase()}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="px-3 py-1 rounded-lg bg-white/10 text-white text-xs"
                  onClick={() => openQrForAsset(c.id, c.name, c.symbol, c.large || c.thumb)}
                >
                  Show QR
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* QR Modal - Modern Design */}
      {qrFor && (
        <div 
          className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-[9995]" 
          onClick={closeQr}
        >
          <div 
            className="bg-[#0A0022] border border-white/10 rounded-2xl p-6 w-full max-w-sm shadow-xl" 
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
              <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                {qrFor.pfp?.src ? (
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-white/10 border border-white/10 shadow-lg">
                    <img src={qrFor.pfp.src} alt={qrFor.name || qrFor.key} className="w-full h-full object-cover" />
                  </div>
                ) : qrFor.logo ? (
                  <img src={qrFor.logo} alt={qrFor.name || qrFor.key} className="w-12 h-12 rounded-xl" />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center">
                    <ChainIcon chain={qrFor.key} />
                  </div>
                )}
                <div>
                  <h2 className="text-white font-bold text-base">{(qrFor.name || qrFor.key || '').toString().replace(/^custom_\d+_\d+$/i, 'Custom')}</h2>
                  <p className="text-white/50 text-xs">{qrFor.symbol || 'Receive Address'}</p>
                </div>
              </div>
              <button 
                className="p-2 rounded-full bg.white/10 border border.white/20 hover:bg.white/20 transition-all duration-200" 
                onClick={closeQr}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" className="text-white" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            </div>

            {/* QR Code */}
            <div className="bg-white rounded-2xl p-4 mb-6 flex items-center justify-center">
              <QRCodeCanvas value={qrFor.address} size={224} level="M" includeMargin={false} />
            </div>

            {/* Address Display */}
            <div className="bg-black/30 rounded-xl p-4 mb-6 border border-white/10">
              <p className="text-xs text-white/50 mb-2 font-medium">Address</p>
              <p className="text-xs font-mono break-all text-white/80 leading-relaxed">
                {qrFor.address}
              </p>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => {
                  copyAddress(qrFor.address, qrFor.key);
                }}
                className="py-3 px-4 rounded-lg font-medium text-sm bg-white/10 border border-white/20 text-white hover:bg-white/15 transition-colors"
              >
                Copy Address
              </button>
              <button
                className="py-3 px-4 rounded-lg font-medium text-sm bg-white/10 border border-white/20 text-white hover:bg-white/15 transition-colors"
              >
                Share
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
