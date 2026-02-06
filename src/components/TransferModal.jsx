// TransferModal.jsx - Modal for asset selection and transfer

import React, { useState, useMemo, useEffect } from 'react';
import CryptoCard from './CryptoCard';
import { resolvePlatformKey, resolveNativeByCoinId, getChainById, getRegistry } from '../config/chainRegistry';

// CoinGecko headers (Pro)
const COINGECKO_API_KEY = 'CG-HtiA3StSo1i6HaNzoo2XxZmc';
const cgHeaders = { 'x-cg-api-key': COINGECKO_API_KEY, 'x-cg-pro-api-key': COINGECKO_API_KEY, Accept: 'application/json' };

// Platform mapping is provided by chainRegistry now

export default function TransferModal({ 
  isOpen, 
  onClose, 
  assets = [], 
  onSelectAsset,
  isLoading = false,
  activeAddress = null,
  defaultAsset = null
}) {
  // Steps: select -> address -> amount
  const [step, setStep] = useState('select');
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [recipientAddress, setRecipientAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const handleAssetSelect = (asset) => {
    setSelectedAsset(asset);
    setStep('address');
  };

  // Preselect default asset when modal opens
  useEffect(() => {
    if (isOpen && defaultAsset) {
      setSelectedAsset(defaultAsset);
      setStep('address');
    }
    if (!isOpen) {
      // Reset state when closing
      setSelectedAsset(null);
      setStep('select');
    }
  }, [isOpen, defaultAsset]);

  const handleBackToSelection = () => {
    if (step === 'amount') {
      setStep('address');
      return;
    }
    setStep('select');
    setSelectedAsset(null);
    setRecipientAddress('');
    setAmount('');
  };

  const handleTransfer = async () => {
    if (!selectedAsset || !recipientAddress || !amount) return;
    
    setIsTransferring(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const result = await onSelectAsset(selectedAsset, {
        recipient: recipientAddress,
        amount: parseFloat(amount)
      });
      // Keep modal open; show success and let user close manually
      const txId = result && (result.hash || result.txId || result.transactionHash);
      setSuccessMessage(txId ? `Transaction submitted: ${txId}` : 'Transaction submitted successfully.');
      // Auto-close the modal after a successful transfer to return to dashboard
      handleClose();
    } catch (error) {
      console.error('Transfer failed:', error);
      const msg = (error && (error.message || error.error || error.toString())) || 'Transaction failed. Please try again.';
      setErrorMessage(msg);
    } finally {
      setIsTransferring(false);
    }
  };

  const handleClose = () => {
    setStep('select');
    setSelectedAsset(null);
    setRecipientAddress('');
    setAmount('');
    setIsTransferring(false);
    setErrorMessage('');
    onClose();
  };

  const getMaxAmount = () => {
    if (!selectedAsset) return 0;
    return typeof selectedAsset.amount === 'number' ? selectedAsset.amount : 0;
  };

  const setMaxAmount = () => {
    const max = getMaxAmount();
    setAmount(max.toString());
  };

  const filteredAssets = useMemo(() => {
    if (!assets || assets.length === 0) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter(a => {
      const name = (a.name || '').toLowerCase();
      const symbol = (a.symbol || '').toLowerCase();
      return name.includes(q) || symbol.includes(q);
    });
  }, [assets, searchQuery]);

  // Remote CoinGecko search when query is at least 2 chars
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) { setRemoteResults([]); return; }
    let cancelled = false;
    const handle = setTimeout(async () => {
      try {
        setRemoteLoading(true); setRemoteError(null);
        const isHexAddr = /^0x[a-fA-F0-9]{40}$/.test(q);
        const isBase58Addr = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);

        if (isHexAddr || isBase58Addr) {
          // Try contract address lookup across supported platforms
          const reg = getRegistry();
          const platforms = [];
          Object.values(reg).forEach((c) => {
            if (isHexAddr && c.type === 'EVM') (c.cgPlatformKeys || []).forEach(k => platforms.push(k));
            if (isBase58Addr && c.type === 'SPL') (c.cgPlatformKeys || []).forEach(k => platforms.push(k));
          });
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
                const chainMeta = resolvePlatformKey(pk);
                perChainResults.push({
                  id: d.id,
                  name: d.name,
                  symbol: d.symbol,
                  thumb: d.image?.thumb || d.image?.small || null,
                  large: d.image?.large || null,
                  platformKey: pk,
                  chainName: chainMeta?.name || pk,
                  address: q
                });
              }
            }
          });

          if (!cancelled) setRemoteResults(perChainResults);
        } else {
          // Fallback to standard name search
          const res = await fetch(`/cg/api/v3/search?query=${encodeURIComponent(q)}`, { headers: cgHeaders });
          if (!res.ok) throw new Error(`Search error: ${res.status}`);
          const data = await res.json();
          if (!cancelled) setRemoteResults(Array.isArray(data.coins) ? data.coins.slice(0, 10) : []);
        }
      } catch (e) {
        if (!cancelled) setRemoteError(e.message);
      } finally { if (!cancelled) setRemoteLoading(false); }
    }, 250);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [searchQuery]);

  // Build a transferable asset from a CoinGecko coin id by fetching details
  const addRemoteAssetAndSelect = async (coinId, fallbackName, fallbackSymbol, fallbackImage, platformKey = null, address = null) => {
    try {
      const url = `/cg/api/v3/coins/${coinId}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`;
      const res = await fetch(url, { headers: cgHeaders });
      if (!res.ok) throw new Error(`Details error: ${res.status}`);
      const details = await res.json();
      const plat = details.platforms || {};
      const platformKeys = Object.keys(plat);
      let target = null;
      let normalizedChainKey = null;

      if (platformKey) {
        const m = resolvePlatformKey(platformKey);
        if (m) {
          const addr = address || plat[platformKey] || '';
          const typeOnChain = m.type === 'EVM' ? 'ERC-20' : (m.type === 'SPL' ? 'SPL' : 'native');
          target = { ...m, typeOnChain, address: addr };
          normalizedChainKey = platformKey;
        }
      }

      // 1) Prefer token mappings with explicit addresses (ERC-20/SPL) if not provided by platformKey
      if (!target) {
        for (const k of platformKeys) {
          const m = resolvePlatformKey(k);
          if (!m) continue;
          const addr = plat[k] || '';
          if (m.type === 'EVM' && addr) { target = { ...m, typeOnChain: 'ERC-20', address: addr }; normalizedChainKey = k; break; }
          if (m.type === 'SPL' && addr) { target = { ...m, typeOnChain: 'SPL', address: addr }; normalizedChainKey = k; break; }
        }
      }

      // 2) If no token mapping found, fall back to native coin for well-known chains
      if (!target) {
        const native = resolveNativeByCoinId(details.id);
        if (native) { target = { ...native, typeOnChain: 'native' }; normalizedChainKey = native.id; }
      }

      if (!target) {
        // Provide a clearer hint for native coins and unsupported networks
        throw new Error('Unsupported network for quick add. Native coins do not need to be added; switch to the chain to send its native asset.');
      }
      const normalizedChain = (resolvePlatformKey(normalizedChainKey)?.id) || (resolveNativeByCoinId(details.id)?.id) || 'eth';
      const logoUrl = (details?.image?.large) || fallbackImage || null;
      const newAsset = {
        coinId: `${normalizedChain}_${target.address || details.id}`,
        name: details.name || fallbackName,
        symbol: (details.symbol || fallbackSymbol || '').toUpperCase(),
        amount: 0,
        isFungible: true,
        chain: normalizedChain,
        address: target.typeOnChain === 'native' ? null : (target.address || null),
        type: target.typeOnChain === 'ERC-20' ? 'ERC-20' : (target.typeOnChain === 'SPL' ? 'SPL' : 'native'),
        coingeckoId: details.id,
        rpcUrl: getChainById(normalizedChain)?.rpc || null,
        icon: (details.symbol || fallbackSymbol || '?').charAt(0).toUpperCase(),
        logoUrl,
        iconUrl: logoUrl,
        color: '#7b5cff',
        decimals: undefined
      };
      // Select immediately for transfer
      handleAssetSelect(newAsset);
    } catch (e) {
      setRemoteError(e.message || String(e));
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50">
      {/* Full page gradient background */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#1B1438] via-[#1A1234] to-[#120A24]" />

      {/* Header */}
      <div className="relative flex items-center justify-between px-5 py-4">
        <button
          onClick={step === 'select' ? handleClose : handleBackToSelection}
          className="p-2 hover:bg-white/10 rounded-xl transition-colors text-white"
          aria-label={step === 'select' ? 'Close' : 'Back'}
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            {step === 'select' ? (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/>
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7"/>
            )}
          </svg>
        </button>
        <div className="text-sm font-semibold text-white/80 tracking-wide">
          {step === 'select' ? 'Select Coin' : (step === 'address' ? (selectedAsset?.symbol || 'Asset') : 'Enter Amount')}
        </div>
        <div className="w-9" />
      </div>

      {/* Content area */}
      <div className="relative px-5 pb-28 pt-2 max-w-md mx-auto">
        {step === 'select' && (
          <div className="space-y-4">
            {/* Search field */}
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name or contract address"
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

            {/* Asset list */}
            <div className="space-y-3">
              {isLoading && (
                <div className="text-center py-8 text-gray-400">Loading assets...</div>
              )}
              {!isLoading && filteredAssets.length === 0 && (
                <div className="text-center py-3 text-gray-400">No matching local assets</div>
              )}
              {!isLoading && filteredAssets.map((asset, index) => {
                const amountValue = typeof asset.amount === 'string' ? parseFloat(asset.amount) : asset.amount;
                const balanceValue = typeof asset.balance === 'string' ? parseFloat(asset.balance) : asset.balance;
                const canSend = asset.isFungible !== false && 
                  ((typeof amountValue === 'number' && !isNaN(amountValue) && amountValue > 0) || 
                   (typeof balanceValue === 'number' && !isNaN(balanceValue) && balanceValue > 0));
                if (!canSend) return null;
                return (
                  <CryptoCard
                    key={asset.coinId || asset.address || index}
                    asset={asset}
                    address={activeAddress}
                    onClick={() => handleAssetSelect(asset)}
                    showSendButton={false}
                  />
                );
              })}

              {/* Remote search results */}
              {searchQuery.trim().length >= 2 && (
                <div className="mt-4">
                  <div className="text-white/60 text-xs mb-2">Search CoinGecko</div>
                  {remoteLoading && <div className="text-center py-4 text-gray-400">Searching…</div>}
                  {remoteError && <div className="text-center py-2 text-red-400 text-xs">{remoteError}</div>}
                  {!remoteLoading && remoteResults.map((c) => (
                    <div key={c.id} className="flex items-center justify-between bg-white/5 border border-white/10 rounded-xl px-3 py-2 mb-2">
                      <div className="flex items-center gap-3">
                        {c.thumb && (<img src={c.thumb} alt={c.name} className="w-6 h-6 rounded" />)}
                        <div className="flex flex-col">
                          <span className="text-white text-sm font-medium">{c.name}</span>
                          <span className="text-white/60 text-xs">{c.symbol?.toUpperCase()}</span>
                        </div>
                      </div>
                      {c.chainName && (
                        <span className="px-2 py-1 rounded-lg bg-white/10 border border-white/20 text-xs text-white/80 mr-2">{c.chainName}</span>
                      )}
                      <button
                        type="button"
                        className="px-3 py-1 rounded-lg bg-white/10 text-white text-xs"
                        onClick={() => addRemoteAssetAndSelect(c.id, c.name, c.symbol, c.large || c.thumb, c.platformKey, c.address)}
                      >
                        Add & Send
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {step === 'address' && selectedAsset && (
          <div className="space-y-6">
            {/* Selected asset summary */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
              <CryptoCard asset={selectedAsset} address={activeAddress} showSendButton={false} onClick={null} />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-white/80">To: username or address</label>
              <input
                type="text"
                value={recipientAddress}
                onChange={(e) => setRecipientAddress(e.target.value)}
                placeholder={`Enter ${selectedAsset.symbol} address`}
                disabled={isTransferring}
                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-2xl text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent disabled:opacity-60"
              />
            </div>
            {/* Recently used placeholder */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-3 text-white/60 text-sm">
              Recently used
            </div>
          </div>
        )}

        {step === 'amount' && selectedAsset && (
          <div className="flex flex-col items-center justify-center pt-12">
            {/* Large amount input */}
            <div className="mb-3 w-full flex items-center justify-center">
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                max={getMaxAmount()}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={`0.00 ${selectedAsset.symbol}`}
                className="text-center bg-transparent outline-none border-none text-5xl sm:text-6xl font-extrabold text-white w-[90%]"
              />
            </div>
            {/* USD estimate */}
            <div className="text-white/60 text-lg">~${(Number(amount || 0) * (selectedAsset.usdPrice || 0)).toFixed(2)}</div>
            {/* Available to Send */}
            <div className="w-full max-w-md mt-20 px-2">
              <div className="flex items-center justify-between text-white/60 text-xs border-t border-white/10 pt-3">
                <span>Available to Send</span>
                <div className="flex items-center gap-2">
                  <span>{getMaxAmount().toFixed(6)} {selectedAsset.symbol}</span>
                  <button
                    type="button"
                    onClick={() => setAmount(getMaxAmount().toString())}
                    disabled={isTransferring}
                    className="px-2 py-1 rounded bg-white/10 text-white text-xs"
                  >
                    Max
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom action bar */}
      <div className="fixed bottom-0 left-0 right-0 px-5 pb-6 pt-3">
        <div className="max-w-md mx-auto">
          {step === 'select' && (
            <button
              onClick={handleClose}
              className="w-full py-4 bg-white/10 text-white rounded-2xl"
            >
              Close
            </button>
          )}
          {step === 'address' && (
            <button
              onClick={() => setStep('amount')}
              disabled={!recipientAddress}
              className="w-full py-4 text-white font-semibold rounded-2xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ backgroundColor: selectedAsset?.color || '#7b5cff' }}
            >
              Next
            </button>
          )}
          {step === 'amount' && (
            <button
              onClick={handleTransfer}
              disabled={!recipientAddress || !amount || isTransferring || parseFloat(amount) <= 0 || parseFloat(amount) > getMaxAmount()}
              className="w-full py-4 text-white font-semibold rounded-2xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_10px_25px_-10px_rgba(123,92,255,0.6)]"
              style={{ backgroundColor: selectedAsset?.color || '#7b5cff' }}
            >
              {isTransferring ? 'Sending…' : 'Send'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}