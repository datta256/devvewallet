// CryptoCard.jsx - Reusable crypto asset card component

import React, { useState, useEffect } from 'react';
import BalanceService from '../api/balanceService';

// CoinGecko API key header (shared with AssetInformation)
const COINGECKO_API_KEY = 'CG-HtiA3StSo1i6HaNzoo2XxZmc';
const cgHeaders = {
  'x-cg-api-key': COINGECKO_API_KEY,
  'x-cg-pro-api-key': COINGECKO_API_KEY,
  Accept: 'application/json'
};

export default function CryptoCard({ 
  asset, 
  isLoading = false, 
  onSend = null, 
  onClick = null,
  showSendButton = true,
  showGainLoss = false,
  address = null
}) {
  const [logoUrl, setLogoUrl] = useState(null);
  const [logoError, setLogoError] = useState(false);
  const inFlightRef = React.useRef(null);
  const [fetchedAmount, setFetchedAmount] = useState(null);
  const [balanceLoading, setBalanceLoading] = useState(false);

  // Compute current and previous USD price at component scope
  const priceNow = (asset?.price ?? asset?.usdPrice ?? 0) || 0;
  let pricePrev = (asset?.previousPrice ?? asset?.price24hAgo ?? priceNow) || priceNow;
  if (pricePrev === priceNow && typeof asset?.price24hChange === 'number') {
    const changePct = asset.price24hChange; // e.g., +2.5 means current is 2.5% above previous
    const factor = 1 + (changePct / 100);
    if (factor !== 0) {
      pricePrev = priceNow / factor;
    }
  }

  // Prefer provided asset.logoUrl, else fetch from CoinGecko API
  useEffect(() => {
    const fetchLogo = async () => {
      try {
        // If the asset already carries a logoUrl (from Search add), use it
        if (asset?.logoUrl) {
          setLogoUrl(asset.logoUrl);
          return;
        }
        // Global cache to avoid repeated CoinGecko requests after login
        window.__logoCache = window.__logoCache || {};
        const cacheKey = `logo_${asset.symbol?.toUpperCase()}`;
        const cached = window.__logoCache[cacheKey];
        if (cached) {
          if (cached.error) {
            setLogoError(true);
            return;
          }
          setLogoUrl(cached.url);
          return;
        }
        if (inFlightRef.current === cacheKey) {
          // Another component already fetching this logo; skip
          return;
        }
        // Map asset symbols to CoinGecko IDs
        const coinGeckoMap = {
          'BTC': 'bitcoin',
          'ETH': 'ethereum',
          'SOL': 'solana',
          'MATIC': 'matic-network',
          'BNB': 'binancecoin',
          'AVAX': 'avalanche-2',
          'ARB': 'arbitrum',
          'OP': 'optimism',
        };

        const symbol = asset.symbol?.toUpperCase();
        const coinId = coinGeckoMap[symbol];

        if (!coinId) {
          // Skip fetching for unknown/unsupported symbols (e.g., DVT)
          setLogoError(true);
          return;
        }

        // Use vite dev proxy to avoid CORS
        // Small delay to reduce burst calls when many cards mount after login
        await new Promise(r => setTimeout(r, 100));
        inFlightRef.current = cacheKey;
        const response = await fetch(`/cg/api/v3/coins/${coinId}?localization=false`, { headers: cgHeaders });
        
        if (response.ok) {
          const data = await response.json();
          if (data.image?.large) {
            window.__logoCache[cacheKey] = { url: data.image.large };
            setLogoUrl(data.image.large);
          } else {
            window.__logoCache[cacheKey] = { error: true };
            setLogoError(true);
          }
        } else {
          window.__logoCache[cacheKey] = { error: true };
          setLogoError(true);
        }
      } catch (error) {
        console.log(`Failed to fetch logo for ${asset.symbol}:`, error);
        const cacheKey = `logo_${asset.symbol?.toUpperCase()}`;
        window.__logoCache[cacheKey] = { error: true };
        setLogoError(true);
      }
      inFlightRef.current = null;
    };

    if (asset && !logoError) {
      fetchLogo();
    }
  }, [asset?.symbol, logoError]);
  
  // Derive chain key from asset metadata
  const getChainKey = () => {
    const coinId = String(asset?.coinId || '').toLowerCase();
    if (coinId.startsWith('btc')) return 'btc';
    if (coinId.startsWith('eth')) return 'eth';
    if (coinId.startsWith('sol')) return 'sol';
    if (coinId.startsWith('polygon')) return 'polygon';
    if (coinId.startsWith('bsc') || coinId.startsWith('bnb')) return 'bsc';
    if (coinId.startsWith('base')) return 'base';
    if (coinId.startsWith('arbitrum')) return 'arbitrum';
    if (coinId.startsWith('optimism') || coinId.startsWith('op')) return 'optimism';
    if (coinId.startsWith('avalanche') || coinId.startsWith('avax')) return 'avalanche';
    // Fallback to asset.chain name if present
    const ch = String(asset?.chain || '').toLowerCase();
    if (['bitcoin','btc'].includes(ch)) return 'btc';
    if (['ethereum','eth'].includes(ch)) return 'eth';
    if (['solana','sol'].includes(ch)) return 'sol';
    if (['polygon','matic'].includes(ch)) return 'polygon';
    if (['binance','bsc','bnb smart chain','bnb'].includes(ch)) return 'bsc';
    if (['base'].includes(ch)) return 'base';
    if (['arbitrum','arb'].includes(ch)) return 'arbitrum';
    if (['optimism','op','optimistic-ethereum'].includes(ch)) return 'optimism';
    if (['avalanche','avax'].includes(ch)) return 'avalanche';
    return null;
  };

  // Prefer token name for units if symbol looks like native or is missing
  const displayUnit = (() => {
    const t = String(asset?.type || '').toUpperCase();
    const sym = String(asset?.symbol || '').toUpperCase();
    const name = String(asset?.name || '').toUpperCase();
    if (t === 'ERC-20' || t === 'SPL') {
      // If symbol is missing or looks like generic native (e.g., ETH for Base), use name
      if (!sym || ['ETH','SOL','BTC','BNB','MATIC','AVAX'].includes(sym)) {
        return name || sym || '';
      }
      return sym;
    }
    return sym || name || '';
  })();

  // Fetch live balance when an address is provided
  useEffect(() => {
    let cancelled = false;
    const doFetch = async () => {
      try {
        if (!address) {
          setFetchedAmount(null);
          return;
        }
        const chainKey = getChainKey();
        if (!chainKey) {
          setFetchedAmount(null);
          return;
        }
        setBalanceLoading(true);
        let amt = 0;
        // ERC-20 on EVM chains
        if ((asset?.type || '').toUpperCase() === 'ERC-20' && asset?.address) {
          amt = await BalanceService.getERC20TokenBalance(chainKey, asset.address, address);
        } else if ((asset?.type || '').toUpperCase() === 'SPL' && asset?.address && chainKey === 'sol') {
          // SPL on Solana
          amt = await BalanceService.getSPLTokenBalance(address, asset.address);
        } else {
          // Native coin balance
          amt = await BalanceService.getNativeBalance(chainKey, address);
        }
        try { console.debug('CryptoCard balance fetch', { symbol: asset?.symbol, type: asset?.type, chainKey, owner: address, amount: amt }); } catch (_) {}
        if (!cancelled) setFetchedAmount(Number(amt) || 0);
      } catch (e) {
        if (!cancelled) setFetchedAmount(null);
      } finally {
        if (!cancelled) setBalanceLoading(false);
      }
    };
    doFetch();
    return () => { cancelled = true; };
  // Recompute when address or asset identity changes
  }, [address, asset?.coinId, asset?.type, asset?.address, asset?.chain]);
  // Format the amount display
  const effectiveAmount = (() => {
    if (!asset?.isFungible) return 1;
    if (address != null) {
      if (balanceLoading || isLoading) return null;
      if (typeof fetchedAmount === 'number') return fetchedAmount;
    }
    return (typeof asset?.amount === 'number' ? asset.amount : 0) || 0;
  })();

  const formatAmount = () => {
    if (balanceLoading || isLoading) return 'Loading...';
    const amount = Number(effectiveAmount || 0);
    if (!asset.isFungible) return '1';
    if (amount === 0) return '0.000';
    if (amount < 0.000001) return amount.toExponential(2);
    if (amount < 1) return amount.toFixed(6);
    return amount.toFixed(4);
  };

  // Compute USD value of current balance (price × amount)
  const holdingsValue = (() => {
    const amount = Number(effectiveAmount || 0);
    const price = Number(priceNow || 0);
    return amount * price;
  })();

  const formatUsdValue = (value) => {
    if (balanceLoading || isLoading) return 'Loading...';
    const v = Number(value || 0);
    if (!isFinite(v)) return '$0.00';
    if (v >= 1000000) return `$${(v / 1000000).toFixed(2)}M`;
    if (v >= 1000) return `$${(v / 1000).toFixed(2)}K`;
    return `$${v.toFixed(2)}`;
  };

  // Get the icon to display
  const getIcon = () => {
    // If we have a logo URL (provided or fetched) and it's valid, use it
    if (logoUrl && !logoError) {
      return (
        <img
          src={logoUrl}
          alt={`${asset.name} Icon`}
          className="w-8 h-8 rounded-full"
          onError={() => setLogoError(true)}
        />
      );
    }

    // If there's a legacy custom icon URL from asset, try it
    if (asset.iconUrl && !logoError) {
      return (
        <img
          src={asset.iconUrl}
          alt={`${asset.name} Icon`}
          className="w-8 h-8 rounded-full"
          onError={() => setLogoError(true)}
        />
      );
    }
    
    // Otherwise use text icon
    return asset.icon || asset.symbol?.charAt(0) || '?';
  };

  // Calculate gain/loss display with proper USD values and percentage
  const getGainLossDisplay = () => {
    if (!showGainLoss) return null;
    
    const currentPrice = priceNow;
    const previousPrice = pricePrev;
    const amount = Number(effectiveAmount || 0);
    
    // Calculate current USD value
    const currentValue = amount * currentPrice;
    const previousValue = amount * previousPrice;
    
    // Calculate gain/loss
    const gainLossAmount = currentValue - previousValue;
    const gainLossPercentage = previousValue > 0 ? ((gainLossAmount / previousValue) * 100) : 0;
    
    const isPositive = gainLossAmount >= 0;
    
    // Format the display values
    const formatUsdValue = (value) => {
      if (value >= 1000000) {
        return `$${(value / 1000000).toFixed(2)}M`;
      } else if (value >= 1000) {
        return `$${(value / 1000).toFixed(2)}K`;
      } else {
        return `$${value.toFixed(2)}`;
      }
    };
    
    const formatGainLoss = (value) => {
      if (Math.abs(value) >= 1000) {
        return `${isPositive ? '+' : ''}$${(value / 1000).toFixed(2)}K`;
      } else {
        return `${isPositive ? '+' : ''}$${Math.abs(value).toFixed(2)}`;
      }
    };
    
    return (
      <div className="flex flex-col items-end text-right">
        {/* USD Value */}
        <span className="font-semibold text-white text-lg">
          {formatUsdValue(currentValue)}
        </span>
        
        {/* Gain/Loss Amount and Percentage */}
        <div className="flex items-center gap-1">
          <span className={`font-medium text-sm ${isPositive ? 'text-green-400' : 'text-red-400'}`}>
            {formatGainLoss(gainLossAmount)}
          </span>
          <span className={`px-2 py-1 rounded text-xs font-bold ${
            isPositive 
              ? 'bg-green-400/20 text-green-400' 
              : 'bg-red-400/20 text-red-400'
          }`}>
            {isPositive ? '+' : ''}{gainLossPercentage.toFixed(2)}%
          </span>
        </div>
      </div>
    );
  };

  const handleCardClick = () => {
    if (onClick) {
      onClick(asset);
    }
  };

  const handleSendClick = (e) => {
    e.stopPropagation();
    if (onSend) {
      onSend(asset);
    }
  };

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      className={`flex items-center justify-between w-full bg-slate-800/50 px-5 py-4 rounded-2xl shadow-md transition-all duration-200 hover:shadow-lg ${onClick ? 'cursor-pointer' : ''}`}
      onClick={handleCardClick}
      onKeyDown={(e) => {
        if (!onClick) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleCardClick();
        }
      }}
      style={{ pointerEvents: 'auto' }}
    >
      {/* Left section - Icon and details */}
      <div className="flex items-center gap-4 flex-1">
        <div 
          className="w-14 h-14 rounded-lg flex items-center justify-center flex-shrink-0 shadow-md"
          style={{ backgroundColor: '#0B0625' }}
        >
          {typeof getIcon() === 'string' ? (
            <span className="text-white font-bold text-xl">{getIcon()}</span>
          ) : (
            getIcon()
          )}
        </div>
        <div className="flex flex-col leading-tight flex-1">
          <span className="font-semibold text-white text-lg">{asset.name}</span>
          <span className="text-sm text-purple-300/70">
            {formatAmount()} {displayUnit}
          </span>
          {asset.address && asset.type === 'ERC-20' && (
            <span className="text-xs text-purple-300/60 mt-1">
              {asset.address.substring(0, 6)}...{asset.address.slice(-4)}
            </span>
          )}
        </div>
      </div>

      {/* Right side - USD holdings value, price, and % change */}
      <div className="flex flex-col items-end gap-1 ml-4">
        {/* Current USD holdings value (price × balance) */}
        <span className="text-white font-semibold text-xl">
          {formatUsdValue(holdingsValue)}
        </span>
        {/* Current USD price */}
        <span className="text-white/90 font-medium text-sm">
          ${ priceNow.toFixed(2) } {displayUnit ? `per ${displayUnit}` : ''}
        </span>
        {/* Gain/Loss percentage (color by percent sign, not holdings) */}
        {(() => {
          const pct = pricePrev > 0 ? (((priceNow - pricePrev) / pricePrev) * 100) : 0;
          const isPctPositive = pct >= 0;
          return (
            <div className="flex items-center gap-2">
              <span className={`${isPctPositive ? 'text-green-500' : 'text-red-500'} font-medium text-sm`}>
                {isPctPositive ? '+' : ''}{pct.toFixed(2)}%
              </span>
            </div>
          );
        })()}
        {asset.type === 'ERC-20' && (
          <span className="text-xs text-yellow-600 bg-yellow-400/20 px-2 py-1 rounded whitespace-nowrap">
            TOKEN
          </span>
        )}
        {!asset.isFungible && (
          <span className="text-xs text-purple-600 bg-purple-400/20 px-2 py-1 rounded whitespace-nowrap">
            NFT
          </span>
        )}
      </div>
    </div>
  );
}